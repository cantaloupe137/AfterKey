"""Live classroom smoke test. Uses temporary synthetic users; no credentials are printed."""
import datetime
import json
import secrets
import time
import urllib.request
import urllib.error
from deploy_d import session, cog, sqs, sns, acct, origin

url = 'https://p3j73gemqg.execute-api.us-east-1.amazonaws.com/vaults'
pool = 'us-east-1_K9m17DZZW'
app = 'uc8aksio5b99hd6gt3vt5t54n'
users = []
db = session.resource('dynamodb')
vaults = db.Table('AfterKey-Vaults')
events = db.Table('AfterKey-Events')


def login():
    name = 'demo-'+secrets.token_hex(9)
    password = 'Aa9!'+secrets.token_urlsafe(28)
    args = dict(UserPoolId=pool,Username=name)
    user = cog.admin_create_user(**args,MessageAction='SUPPRESS',TemporaryPassword=password)['User']
    users.append(args)
    sub = next(x['Value'] for x in user['Attributes'] if x['Name']=='sub')
    cog.admin_set_user_password(**args,Password=password,Permanent=True)
    token = cog.initiate_auth(ClientId=app,AuthFlow='USER_PASSWORD_AUTH',
        AuthParameters={'USERNAME':name,'PASSWORD':password})['AuthenticationResult']['AccessToken']
    return sub, token


def request(token='', path='', body=None, expected=200):
    headers = {'Origin':origin, 'Content-Type':'application/json'}
    if token:
        headers['Authorization'] = 'Bearer '+token
    target = url.removesuffix('/vaults') + '/users' if path == '/users' else url+path
    req = urllib.request.Request(target,headers=headers,data=json.dumps(body).encode() if body is not None else None)
    try:
        with urllib.request.urlopen(req,timeout=15) as r:
            assert r.status==expected
            assert r.headers['Access-Control-Allow-Origin']==origin
            return json.load(r)
    except urllib.error.HTTPError as exc:
        if exc.code != expected:
            print(exc.code, exc.read()[:200])
            raise


def rows(table, vid):
    return table.query(KeyConditionExpression='vaultId = :v',
        ExpressionAttributeValues={':v':vid},ConsistentRead=True)['Items']


def verify():
    topic = f'arn:aws:sns:us-east-1:{acct}:AfterKey-Notifications'
    assert not sns.list_subscriptions_by_topic(TopicArn=topic)['Subscriptions']
    request(expected=401)
    print('401 OK')
    owner, token = login()
    member, invited = login()
    outsider_id, outsider = login()
    for _ in range(12):
        directory = request(token,'/users')
        if {owner} == {u['userId'] for u in directory}:
            break
        time.sleep(2)
    else:
        raise RuntimeError('Directory incomplete')
    print('Directory OK',len(directory))
    try:
        assert request(invited, '/notifications')['state']=='off'
        print('Notification settings accessible')
    finally:
        sns.delete_topic(TopicArn=f'arn:aws:sns:us-east-1:{acct}:AfterKey-User-{member}')
    due = datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(seconds=5)
    item = request(token,body=dict(title='D synthetic integration test',description='',files=[],seal=False,
        members=[dict(userId=member,canApprove=True,isRecipient=True)],
        rules={'operator':'AND','conditions':[{'type':'DATE','value':due.isoformat()},{'type':'APPROVAL','required':1}]}),expected=201)
    vid = item['vaultId']
    key = {'vaultId':vid}
    object_keys = []
    try:
        assert item['status']=='DRAFT' and item['ownerId']==owner
        assert request(token,'/'+vid+'/edit',{'title':'Edited test'})['title']=='Edited test'
        data = b'AfterKey integration test'
        info = dict(fileName='測試文件.txt',fileSize=len(data))
        prefix = '/'+vid+'/'
        request(invited,prefix+'upload',info,expected=403)
        upload = request(token,prefix+'upload',info)
        info['fileId'] = upload['fileId']
        object_keys.append('vaults/'+vid+'/'+info['fileId'])
        put = urllib.request.Request(upload['uploadUrl'],method='PUT',data=data,
              headers={'Origin':origin,'If-None-Match':'*','Content-Type':'application/octet-stream'})
        with urllib.request.urlopen(put) as res:
            assert res.headers['Access-Control-Allow-Origin']==origin
        request(token,prefix+'files/confirm',info)
        file_path = prefix+'files/'+info['fileId']
        request(invited,file_path,expected=403)
        print('S3 upload OK')
        assert request(token,'/'+vid+'/seal',{})['status']=='LOCKED'
        request(invited,'/'+vid+'/cancel',{},expected=403)
        request(token,'/'+vid+'/check-in',{})
        request(invited,'/'+vid+'/check-in',{})
        request(invited,'/'+vid+'/approve',{})
        request(invited,'/'+vid+'/approve',{},expected=409)
        assert sum(m['approved'] for m in request(token,'/'+vid)['members'])==1
        assert request(invited,'/'+vid)['vaultId']==vid
        assert any(v['vaultId']==vid for v in request(token))
        request(outsider,'/'+vid,expected=403)
        assert not request(outsider)
        print('Owner, member, outsider and CORS OK. Waiting for EventBridge.')
        for _ in range(38):
            current = vaults.get_item(Key=key,ConsistentRead=True)['Item']
            if current.get('deliveryStatus')=='PUBLISHED':
                break
            time.sleep(3)
        assert current.get('snsMessageId') and current['status']=='UNLOCKED',current.get('status')
        delay = datetime.datetime.fromisoformat(current['unlockedAt'].replace('Z','+00:00')) - due
        assert delay.total_seconds() >= 0
        print('Seconds after due',round(delay.total_seconds(),2))
        assert request(invited,'/'+vid)['status']=='UNLOCKED'
        request(outsider,file_path,expected=403)
        download = urllib.request.Request(request(invited,file_path)['downloadUrl'], headers={'Origin':origin})
        with urllib.request.urlopen(download) as res:
            assert res.headers['Access-Control-Allow-Origin']==origin
            assert res.headers['Content-Disposition'].startswith('attachment;')
            assert res.read()==data
        print('S3 download verified')
        events_for = lambda user: request(user,'/'+vid)['events']
        selected = [{'vaultId':vid,'eventId':e['eventId']} for e in events_for(token)
                    if e['eventType'] in ('APPROVED','UNLOCKED')]
        assert len(selected)==2
        request(outsider,'/notifications/read',{'items':selected},expected=409)
        request(token,'/notifications/read',{'items':selected})
        assert sum(bool(e.get('read')) for e in events_for(token))==2
        assert not any(e.get('read') or 'readBy' in e for e in events_for(invited))
        print('Private notification read state verified')
        queue = sqs.get_queue_url(QueueName='AfterKey-DeliveryQueue')['QueueUrl']
        sqs.send_message(QueueUrl=queue, MessageBody=json.dumps(key))
        time.sleep(6)
        assert sum(e['eventType']=='UNLOCKED' for e in rows(events,vid))==1
        print('EventBridge -> SQS -> Lambda -> SNS accepted; one unlock after replay')
        request(invited,prefix+'trash',{},expected=403)
        request(token,prefix+'trash',{})
        request(invited,file_path,expected=403)
        assert not request(invited,'?trash=1')
        row, = request(token,'?trash=1')
        assert row['vaultId']==vid and row['previousStatus']=='UNLOCKED'
        assert request(token,prefix+'restore',row)['status']=='UNLOCKED'
        request(token,prefix+'reopen',{})
        request(invited,file_path,expected=403)
        draft = request(token,prefix+'edit',dict(title='Updated',description='Reopened draft'))
        assert draft['status']=='DRAFT' and not any(m['approved'] for m in draft['members'])
        for name in ('補件1.txt','補件2.txt'):
            extra = dict(fileName=name,fileSize=len(data))
            target=request(token,prefix+'upload',extra)
            extra['fileId']=target['fileId']
            object_keys.append('vaults/'+vid+'/'+extra['fileId'])
            with urllib.request.urlopen(urllib.request.Request(target['uploadUrl'],method='PUT',data=data,
                    headers={'If-None-Match':'*','Content-Type':'application/octet-stream'})) as res:
                assert res.status==200
            request(token,prefix+'files/confirm',extra)
        assert len(request(token,prefix+'seal',{})['files'])==3
        request(invited,prefix+'approve',{},expected=409)
        request(token,prefix+'trash',{})
        row, = request(token,'?trash=1')
        assert row['vaultId']==vid
        request(token,prefix+'purge',dict(deletedAt=row['deletedAt'],confirm=True))
        print('Restore, reopen, supplementary files and reseal OK. Waiting for purge.')
        for _ in range(36):
            current=vaults.get_item(Key=key,ConsistentRead=True).get('Item',{})
            if 'ownerId' not in current:
                break
            time.sleep(3)
        assert 'ownerId' not in current
        assert not session.client('s3').list_objects_v2(Bucket='afterkey-files-'+acct,Prefix='vaults/'+vid+'/')['KeyCount']
        assert not any(rows(db.Table('AfterKey-'+name),vid) for name in ['Members','Events','Files'])
        print('Purge of synthetic attachments and metadata verified')
    finally:
        for object_key in object_keys:
            session.client('s3').delete_object(Bucket='afterkey-files-'+acct,Key=object_key)
        for name, sk in [('Events','eventId'),('Members','userId'),('Files','fileId')]:
            table = db.Table('AfterKey-'+name)
            for row in rows(table,vid):
                table.delete_item(Key={**key,sk:row[sk]})
        current = vaults.get_item(Key=key,ConsistentRead=True).get('Item')
        if current and current.get('ownerId')==owner:
            vaults.delete_item(Key=key,ConditionExpression='ownerId=:o',ExpressionAttributeValues={':o':owner})
        print('Test vault removed')


if __name__=='__main__':
    try:
        verify()
    finally:
        for args in users:
            cog.admin_delete_user(**args)
        print('Temporary users removed')
