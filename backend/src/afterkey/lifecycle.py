"""Owner-only transitions. The scheduled worker resumes interrupted purges."""
import os
import time
import uuid
from datetime import datetime, timedelta

import boto3

from .http import ApiError
from .repository import serialize
from .service import new_event_id, now_iso

RETENTION = timedelta(days=30)


def list_trash(repo, caller):
    rows = repo.batch_get_vaults(repo.vault_ids_for_user(caller.user_id))
    keys = ('vaultId', 'title', 'previousStatus', 'deletedAt', 'purgeAt')
    return sorted(({k: v[k] for k in keys} for v in rows
                   if v['status'] == 'TRASHED' and v['ownerId'] == caller.user_id),
                  key=lambda row: row['deletedAt'], reverse=True)


def transition(repo, caller, vid, action, body, *, expired=None):
    v = repo.get_vault(vid)
    if not v or v['status'] == 'PURGING':
        raise ApiError(404, '找不到保管箱')
    if v['ownerId'] != caller.user_id:
        raise ApiError(403, '只有建立者可操作')
    ts = now_iso()
    status = v['status']
    key = {'vaultId': vid}
    ops = []
    values = {':old': status, ':owner': caller.user_id, ':ts': ts}
    condition = '#s=:old AND ownerId=:owner'
    update = 'SET #s=:next, updatedAt=:ts'
    if expired is not None:
        if status!='UNLOCKED' or action!='trash':
            raise ApiError(409,'狀態已變更')
        condition += ' AND unlockedAt=:opened AND handoff=:cfg'
        values.update({':opened':expired['unlockedAt'],':cfg':expired['handoff']})
    if action in ('trash', 'reopen') and status in ('DRAFT', 'LOCKED', 'UNLOCKED', 'CANCELLED'):
        # Do not race a delivery that already acquired its notification lease.
        condition += ' AND (attribute_not_exists(notifyUntil) OR notifyUntil<:now)'
        values[':now'] = int(time.time())
        if action == 'trash':
            deadline = datetime.fromisoformat(ts.replace('Z', '+00:00')) + RETENTION
            values.update({':next': 'TRASHED', ':end': deadline.isoformat(timespec='milliseconds').replace('+00:00','Z')})
            update += ', previousStatus=:old, deletedAt=:ts, purgeAt=:end REMOVE invites'
            description = '保存期限已到，自動移至回收桶' if expired else '移至回收桶'
        else:
            if status not in ('LOCKED', 'UNLOCKED'):
                raise ApiError(409, '僅封存中或已解鎖的保管箱可重新編輯')
            values.update({':next': 'DRAFT', ':revision': str(uuid.uuid4())})
            update += (', revision=:revision, lastCheckInAt=:ts REMOVE unlockedAt, reminded, '
                       'deliveryStatus, snsMessageId, notifyUntil')
            for m in repo.list_members(vid):
                ops.append({'Update': dict(TableName=repo.members_table,
                    Key=serialize(dict(key, userId=m['userId'])),
                    ConditionExpression='attribute_exists(userId)',
                    UpdateExpression='SET approved=:no REMOVE approvedAt, confirmedAt, receivedAt',
                    ExpressionAttributeValues=serialize({':no': False}))})
            description = '退回草稿，清除原有同意，重新封存後需再次同意'
    elif status == 'TRASHED' and action in ('restore', 'purge'):
        if not isinstance(body, dict) or body.get('deletedAt') != v['deletedAt']:
            raise ApiError(409, '回收桶已變更，請重新整理')
        values[':deleted'] = v['deletedAt']
        condition += ' AND deletedAt=:deleted'
        if action == 'restore':
            if ts >= v['purgeAt']:
                raise ApiError(409, '已超過還原期限')
            condition += ' AND purgeAt>:ts'
            values[':next'] = v['previousStatus']
            update += ' REMOVE previousStatus, deletedAt, purgeAt'
            if v['previousStatus']=='UNLOCKED' and v.get('handoff',{}).get('keepDays'):
                update += ', handoff.keepDays'
            description = '從回收桶還原'
        else:
            if body.get('confirm') is not True:
                raise ApiError(400, '請確認永久刪除')
            values[':next'] = 'PURGING'
            description = '已要求永久刪除'
    else:
        raise ApiError(409, '保管箱狀態已變更')
    ops.extend([
        {'Update': dict(TableName=repo.vaults_table, Key=serialize(key),
            ConditionExpression=condition, UpdateExpression=update,
            ExpressionAttributeNames={'#s':'status'}, ExpressionAttributeValues=serialize(values))},
        {'Put': dict(TableName=repo.events_table, Item=serialize(dict(key,
            eventId=new_event_id(ts, 0), eventType=action.upper(), userId=caller.user_id,
            timestamp=ts, description=description)))}
    ])
    try:
        repo.client.transact_write_items(TransactItems=ops)
    except repo.client.exceptions.TransactionCanceledException as e:
        raise ApiError(409, '狀態已變更或正在交付，請稍後重新整理') from e
    return {'status': values[':next']}


def cleanup(repo, v, now):
    """Only process claimed vaults. Never delete any object outside this UUID prefix."""
    vid = str(uuid.UUID(v['vaultId']))
    if vid != v['vaultId']:
        raise ValueError('Unexpected vault ID')
    key = serialize({'vaultId':vid})
    if v['status'] == 'TRASHED':
        if v['purgeAt'] > now:
            return
        try:
            repo.client.update_item(TableName=repo.vaults_table, Key=key,
                ConditionExpression='#s=:trash AND purgeAt<=:now AND deletedAt=:deleted',
                UpdateExpression='SET #s=:purging',
                ExpressionAttributeNames={'#s':'status'},
                ExpressionAttributeValues=serialize({':trash':'TRASHED', ':now':now,
                    ':deleted':v['deletedAt'], ':purging':'PURGING'}))
        except repo.client.exceptions.ConditionalCheckFailedException:
            return
    elif v['status'] != 'PURGING':
        return
    bucket = os.environ['FILES_BUCKET']
    s3 = boto3.client('s3')
    # Delete versions and markers too. Unversioned objects have version ID "null".
    prefix = 'vaults/' + vid + '/'
    while True:
        page = s3.list_object_versions(Bucket=bucket, Prefix=prefix)
        objects = [{'Key': obj['Key'], 'VersionId': obj['VersionId']}
                   for field in ('Versions','DeleteMarkers') for obj in page.get(field, [])]
        if not objects:
            break
        if s3.delete_objects(Bucket=bucket, Delete={'Objects':objects,'Quiet':True}).get('Errors'):
            raise RuntimeError('Could not remove all vault files')
    for table, field, read in [(repo.files_table,'fileId',repo.list_files),
                               (repo.events_table,'eventId',repo.list_events),
                               (repo.members_table,'userId',repo.list_members)]:
        rows = read(vid)
        for start in range(0,len(rows),25):
            batch = [{'DeleteRequest': {'Key':serialize({'vaultId':vid,field:r[field]})}}
                     for r in rows[start:start+25]]
            if repo.client.batch_write_item(RequestItems={table:batch}).get('UnprocessedItems'):
                raise RuntimeError('Retry incomplete vault cleanup')
    # Allow outstanding five-minute PUT links to expire, then sweep the prefix once more.
    deleted = datetime.fromisoformat(v['deletedAt'].replace('Z','+00:00'))
    if datetime.fromisoformat(now.replace('Z','+00:00')) < deleted + timedelta(minutes=6):
        repo.client.put_item(TableName=repo.vaults_table, ConditionExpression='#s=:p',
            ExpressionAttributeNames={'#s':'status'}, ExpressionAttributeValues=serialize({':p':'PURGING'}),
            Item=serialize(dict(vaultId=vid,status='PURGING',deletedAt=v['deletedAt'])))
    else:
        repo.client.delete_item(TableName=repo.vaults_table, Key=key, ConditionExpression='#s=:p',
            ExpressionAttributeNames={'#s':'status'}, ExpressionAttributeValues=serialize({':p':'PURGING'}))
