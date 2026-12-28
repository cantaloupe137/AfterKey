import os
import hashlib
import re
import uuid
from urllib.parse import quote

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError
from .repository import serialize, deserialize
from .service import new_event_id, now_iso
from .http import ApiError


def topic_name(uid):
    return 'AfterKey-User-' + str(uuid.UUID(uid))


def notification(uid, body):
    sns = boto3.client('sns')
    arn = sns.create_topic(Name=topic_name(uid))['TopicArn']
    subs = sns.list_subscriptions_by_topic(TopicArn=arn)['Subscriptions']
    email_sub = next((s for s in subs if s.get('Protocol') == 'email'), None)
    if email_sub:
        confirmed = email_sub['SubscriptionArn'].startswith('arn:')
        return {'state': 'active' if confirmed else 'pending', 'email': email_sub['Endpoint']}
    if body is None:
        return {'state': 'off'}
    email = body.get('email') if isinstance(body, dict) else None
    if not isinstance(email, str) or len(email)>254 or not re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+',email):
        raise ApiError(400, '請輸入有效的信箱')
    sns.subscribe(TopicArn=arn, Protocol='email', Endpoint=email)
    return {'state':'pending', 'email':email}


def attachment(service, caller, vid, op, body, fid=None):
    repo = service.repo
    v = service.get_vault(caller, vid)
    owner = caller.user_id == v['ownerId']
    bucket = os.environ['FILES_BUCKET']
    s3 = boto3.client('s3',config=Config(signature_version='s3v4'))
    if op == 'get':
        recipient = any(m['userId']==caller.user_id and m['isRecipient'] for m in v['members'])
        if v['status'] != 'UNLOCKED' or not (owner or recipient):
            raise ApiError(403, '尚未解鎖或無下載權限')
        item = repo.client.get_item(TableName=repo.files_table,ConsistentRead=True,
            Key=serialize(dict(vaultId=vid,fileId=fid))).get('Item')
        if not item:
            raise ApiError(404, '找不到附件')
        f = deserialize(item)
        params = dict(Bucket=bucket, Key=f['s3Key'], ResponseContentType='application/octet-stream',
            ResponseContentDisposition="attachment; filename*=UTF-8''"+quote(f['fileName'],safe=''))
        ttl = 90
        if v.get('expiresAt'):
            from .delivery import instant
            ttl = min(ttl,int((instant(v['expiresAt'])-instant(now_iso())).total_seconds()))
            if ttl<1:
                raise ApiError(403,'保存期限已到')
        url = s3.generate_presigned_url('get_object', Params=params, ExpiresIn=ttl)
        ts = now_iso()
        # A signed URL is not proof that the client saved the file.
        event = dict(vaultId=vid, eventId=new_event_id(ts, 0), eventType='DOWNLOAD_LINK',
                     userId=caller.user_id, timestamp=ts, description='取得下載連結：' + f['fileName'])
        try:
            repo.client.transact_write_items(TransactItems=[
                {'ConditionCheck': dict(TableName=repo.vaults_table, Key=serialize({'vaultId':vid}),
                    ConditionExpression='#s=:open AND unlockedAt=:at',
                    ExpressionAttributeNames={'#s':'status'},
                    ExpressionAttributeValues=serialize({':open':'UNLOCKED', ':at':v['unlockedAt']}))},
                {'Put': dict(TableName=repo.events_table, Item=serialize(event))}
            ])
        except repo.client.exceptions.TransactionCanceledException as exc:
            raise ApiError(409, '保管箱狀態已變更，請重新整理') from exc
        return dict(fileName=f['fileName'], downloadUrl=url)
    if not owner or v['status']!='DRAFT':
        raise ApiError(403, '僅建立者可以在草稿上傳')
    if not isinstance(body,dict):
        raise ApiError(400, '附件參數錯誤')
    name, size = body.get('fileName'),body.get('fileSize')
    if not isinstance(name,str) or not name.strip() or len(name)>150 or re.search(r'[\\/\x00-\x1f]',name):
        raise ApiError(400, '檔名無效')
    if type(size)!=int or not 0<size<=25*1024*1024:
        raise ApiError(400, '每個檔案需大於 0 且不超過 25 MiB')
    fid = str(uuid.uuid4()) if op=='upload' else body.get('fileId')
    if not isinstance(fid,str) or not re.fullmatch('[a-f0-9-]{36}',fid):
        raise ApiError(400, '檔案 ID 無效')
    key = f'vaults/{vid}/{fid}'
    if op=='upload':
        params = dict(Bucket=bucket,Key=key,ContentLength=size,IfNoneMatch='*')
        return dict(fileId=fid,uploadUrl=s3.generate_presigned_url('put_object',Params=params,ExpiresIn=300))
    try:
        head = s3.head_object(Bucket=bucket, Key=key)
    except ClientError as e:
        raise ApiError(409, '尚未完成上傳') from e
    if head['ContentLength']!=size:
        raise ApiError(409, '檔案大小不符')
    digest = hashlib.sha256()
    stream = s3.get_object(Bucket=bucket,Key=key)['Body']
    try:
        for chunk in stream.iter_chunks(chunk_size=1024*1024):
            digest.update(chunk)
    finally:
        stream.close()
    if body.get('sha256',digest.hexdigest()) != digest.hexdigest():
        raise ApiError(409,'SHA-256 不符，請重新上傳')
    ts = now_iso()
    row = dict(vaultId=vid,fileId=fid,fileName=name,fileSize=size,uploadedAt=ts,s3Key=key,sha256=digest.hexdigest())
    event = dict(vaultId=vid,eventId=new_event_id(ts,0),eventType='FILE_UPLOADED',
                 userId=caller.user_id,timestamp=ts,description='已上傳 '+name)
    try:
        repo.client.transact_write_items(TransactItems=[
            {'ConditionCheck':dict(TableName=repo.vaults_table,Key=serialize({'vaultId':vid}),
             ConditionExpression='#s=:draft AND ownerId=:owner',ExpressionAttributeNames={'#s':'status'},
             ExpressionAttributeValues=serialize({':draft':'DRAFT',':owner':caller.user_id}))},
            {'Put':dict(TableName=repo.files_table,Item=serialize(row),ConditionExpression='attribute_not_exists(fileId)')},
            {'Put':dict(TableName=repo.events_table,Item=serialize(event))}])
    except repo.client.exceptions.TransactionCanceledException as e:
        raise ApiError(409,'檔案已登記或保管箱已封存') from e
    return {'fileId':fid}
