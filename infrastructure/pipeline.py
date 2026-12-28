"""DigitalWill delivery workers. Bundle with backend/src/afterkey (Python 3.12)."""
import json
import logging
import os
from datetime import datetime, timezone

import boto3
from afterkey.repository import VaultRepository, deserialize, serialize


log = logging.getLogger()
log.setLevel(logging.INFO)


try:
    from evaluator import eligible, reminders
except ImportError:
    from rule_engine.evaluator import eligible, reminders
from afterkey.storage import topic_name
from afterkey.lifecycle import cleanup, transition
from afterkey.auth import Caller
from afterkey.delivery import failover, alert, expiry, iso


def notify(uid, message):
    arn = os.environ['TOPIC_ARN'].rsplit(':',1)[0]+':'+topic_name(uid)
    sns = boto3.client('sns')
    try:
        subscribers = sns.list_subscriptions_by_topic(TopicArn=arn)['Subscriptions']
    except sns.exceptions.NotFoundException:
        return
    if any(x['SubscriptionArn'].startswith('arn:') for x in subscribers):
        sns.publish(TopicArn=arn,Message=message+' https://ztpxxvqhe8.execute-api.us-east-1.amazonaws.com/')


def scan(event, context):
    repo = VaultRepository()
    sqs = boto3.client('sqs')
    sent = invalid = 0
    expired = []
    now = datetime.now(timezone.utc)
    for page in repo.client.get_paginator('scan').paginate(TableName=repo.vaults_table):
        for item in page['Items']:
            v = deserialize(item)
            vid = v['vaultId']
            if v['status'] == 'PURGING' or (v['status'] == 'TRASHED' and v['purgeAt'] <= now.isoformat(timespec='milliseconds').replace('+00:00','Z')):
                expired.append(v)
                continue
            try:
                if expiry(v) and expiry(v)<=iso(now):
                    transition(repo, Caller(v['ownerId'],'system'), vid, 'trash', {}, expired=v)
                    continue
                if v['status']=='LOCKED' and v.get('handoff'):
                    uid = alert(repo,v,now)
                    if uid:
                        prefix = '【展示】' if v['handoff'].get('demo') else ''
                        try:
                            notify(uid,prefix+'DigitalWill 擁有者逾期未確認，請登入查看並協助聯繫。')
                        except Exception:
                            log.exception('Contact email failed; in-app alert recorded')
                    if v['handoff'].get('backup') and failover(repo,v,repo.list_members(vid),now):
                        notify(v['handoff']['backup'],'DigitalWill 備援接收權已啟用，請登入簽到。')
                        continue
                pending = v.get('status') == 'UNLOCKED' and v.get('deliveryStatus') == 'PENDING'
                if not pending and v.get('status') != 'LOCKED':
                    continue
                if not pending and not eligible(v, repo.list_members(vid), now):
                    for marker,stage in reminders(v,now):
                        try:
                            notify(v['ownerId'],f'DigitalWill 未簽到提醒（第 {stage} 次），目前處於緩衝期，請登入簽到。')
                            repo.client.update_item(TableName=repo.vaults_table,
                                Key=serialize({'vaultId':vid}), UpdateExpression='ADD reminded :m',
                                ConditionExpression='lastCheckInAt=:last',
                                ExpressionAttributeValues=serialize({':last':v['lastCheckInAt'],':m':{marker}}))
                        except Exception:
                            log.exception('Reminder failed %s', vid)
                    continue
            except (ValueError, KeyError, TypeError, OverflowError) as exc:
                log.warning('Invalid vault %s: %s', vid, type(exc).__name__)
                invalid += 1
                continue
            except Exception:
                log.exception('Vault transition failed; retry on next scan %s',vid)
                continue
            sqs.send_message(QueueUrl=os.environ['QUEUE_URL'], MessageBody=json.dumps({'vaultId': vid}))
            sent += 1
    for v in expired:
        try:
            cleanup(repo, v, now.isoformat(timespec='milliseconds').replace('+00:00','Z'))
        except Exception:
            log.exception('Vault cleanup will retry %s', v['vaultId'])
    log.info('queued=%d invalid=%d', sent, invalid)
    return {'queued': sent, 'invalid': invalid}


def deliver(repo, vid):
    client = repo.client
    key = serialize({'vaultId': vid})
    v = repo.get_vault(vid)
    if not v:
        return
    now = datetime.now(timezone.utc)
    ts = now.isoformat(timespec='milliseconds').replace('+00:00','Z')
    if expiry(v) and expiry(v)<=ts:
        return
    if v['status'] == 'LOCKED':
        if not eligible(v, repo.list_members(vid), now):
            return
        audit = dict(vaultId=vid, eventId=ts+'#UNLOCKED', eventType='UNLOCKED',
                     userId='system', timestamp=ts, description='解鎖條件成立')
        guard = 'revision=:rev' if 'revision' in v else 'attribute_not_exists(revision)'
        revision = {':rev':v['revision']} if 'revision' in v else {}
        client.transact_write_items(TransactItems=[
            {'Update':dict(TableName=repo.vaults_table, Key=key,
                ConditionExpression='#s=:locked AND lastCheckInAt=:last AND #r=:rules AND '+guard,
                UpdateExpression='SET #s=:open, unlockedAt=:ts, updatedAt=:ts, deliveryStatus=:pending',
                ExpressionAttributeNames={'#s':'status','#r':'rules'},
                ExpressionAttributeValues=serialize({':locked':'LOCKED',':last':v['lastCheckInAt'],
                    ':rules':v['rules'],':open':'UNLOCKED',':ts':ts,':pending':'PENDING',**revision}))},
            {'Put':dict(TableName=repo.events_table, Item=serialize(audit))}
        ])
        log.info('Unlocked %s',vid)
    elif v['status'] != 'UNLOCKED' or v.get('deliveryStatus') != 'PENDING':
        return
    # Lease prevents concurrent publishes. A crash after SNS accepts can still duplicate a notice.
    try:
        client.update_item(TableName=repo.vaults_table, Key=key,
            ConditionExpression='#s=:open AND deliveryStatus=:pending AND (attribute_not_exists(notifyUntil) OR notifyUntil<:now)',
            ExpressionAttributeNames={'#s':'status'},
            UpdateExpression='SET notifyUntil=:until',
            ExpressionAttributeValues=serialize({':open':'UNLOCKED',':pending':'PENDING',':now':int(now.timestamp()),':until':int(now.timestamp())+60}))
    except client.exceptions.ConditionalCheckFailedException:
        return
    # Demo topic only. Never put customer data, vault IDs or download links in a broadcast.
    for member in repo.list_members(vid):
        if member.get('isRecipient'):
            notify(member['userId'], 'DigitalWill 有一個保管箱已解鎖，請登入收件匣查看。')
    result = boto3.client('sns').publish(TopicArn=os.environ['TOPIC_ARN'],
        Message='DigitalWill 展示環境已完成一筆解鎖，請登入查看自己的保管箱。')
    client.update_item(TableName=repo.vaults_table, Key=key,
        ConditionExpression='#s=:open AND deliveryStatus=:pending',
        ExpressionAttributeNames={'#s':'status'},
        UpdateExpression='SET deliveryStatus=:done, snsMessageId=:mid REMOVE notifyUntil',
        ExpressionAttributeValues=serialize({':open':'UNLOCKED',':pending':'PENDING',':done':'PUBLISHED',':mid':result['MessageId']}))
    log.info('Published %s',vid)


def worker(event, context):
    repo = VaultRepository()
    failed = []
    for record in event['Records']:
        try:
            deliver(repo, json.loads(record['body'])['vaultId'])
        except Exception:
            log.exception('Delivery failed %s',record['messageId'])
            failed.append({'itemIdentifier':record['messageId']})
    return {'batchItemFailures':failed}
