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
        if {owner,member,outsider_id} <= {u['userId'] for u in directory}:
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
    object_key = None
    try:
        assert item['status']=='DRAFT' and item['ownerId']==owner
        assert request(token,'/'+vid+'/edit',{'title':'Edited test'})['title']=='Edited test'
        data = b'AfterKey integration test'
        info = dict(fileName='測試文件.txt',fileSize=len(data))
        prefix = '/'+vid+'/'
        request(invited,prefix+'upload',info,expected=403)
        upload = request(token,prefix+'upload',info)
        info['fileId'] = upload['fileId']
        object_key = 'vaults/'+vid+'/'+info['fileId']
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
        queue = sqs.get_queue_url(QueueName='AfterKey-DeliveryQueue')['QueueUrl']
        sqs.send_message(QueueUrl=queue, MessageBody=json.dumps(key))
        time.sleep(6)
        assert sum(e['eventType']=='UNLOCKED' for e in rows(events,vid))==1
        print('EventBridge -> SQS -> Lambda -> SNS accepted; one unlock after replay')
    finally:
        if object_key:
            session.client('s3').delete_object(Bucket='afterkey-files-'+acct,Key=object_key)
        for name, sk in [('Events','eventId'),('Members','userId'),('Files','fileId')]:
            table = db.Table('AfterKey-'+name)
            for row in rows(table,vid):
                table.delete_item(Key={**key,sk:row[sk]})
        vaults.delete_item(Key=key,ConditionExpression='ownerId=:o',ExpressionAttributeValues={':o':owner})
        print('Test vault removed')


if __name__=='__main__':
    try:
        verify()
    finally:
        for args in users:
            cog.admin_delete_user(**args)
        print('Temporary users removed')
