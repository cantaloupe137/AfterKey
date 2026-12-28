import hashlib
from datetime import datetime,timezone,timedelta
from uuid import uuid4
import boto3
from conftest import call,jwt_event,sample_input,OWNER,MEMBER,STRANGER
from afterkey.repository import VaultRepository,serialize
from afterkey.delivery import instant,iso,alert,expiry,failover
from afterkey.auth import Caller
from afterkey.lifecycle import transition
from rule_engine.evaluator import eligible

def create(**kw):
    data=sample_input(seal=True,members=[
        dict(userId=MEMBER,isRecipient=True,canApprove=False),
        dict(userId=STRANGER,isRecipient=False,canApprove=False)],
        rules=dict(operator='AND',conditions=[dict(type='INACTIVITY',days=1)]))
    data.update(kw)
    return call(jwt_event('POST','/vaults',sub=OWNER,body=data))

def post(vid,uid,op,body):
    return call(jwt_event('POST','/vaults/'+vid+'/'+op,sub=uid,body=body,
        route_key='POST /vaults/{id}/'+op,path_params={'id':vid}))

def test_demo_and_alert(dynamodb):
    code,v=create(handoff=dict(contact=STRANGER,demo=True))
    assert code==201
    vid=v['vaultId']
    repo=VaultRepository(dynamodb)
    t=instant(v['lastCheckInAt'])
    assert post(vid,MEMBER,'check-in',{})[0]==200
    members=repo.list_members(vid)
    assert not alert(repo,v,t)
    assert alert(repo,v,t+timedelta(minutes=1))==STRANGER
    assert not alert(repo,repo.get_vault(vid),t+timedelta(minutes=1))
    assert not eligible(v,members,t+timedelta(seconds=119))
    assert eligible(v,members,t+timedelta(minutes=2))
    assert not eligible(dict(v,handoff={}),members,t+timedelta(minutes=2))

def test_switch(dynamodb):
    assert create(handoff=dict(primary=MEMBER,backup=OWNER))[0]==400
    _,created=create(handoff=dict(primary=MEMBER,backup=STRANGER))
    repo=VaultRepository(dynamodb)
    vid=created['vaultId']
    v=repo.get_vault(vid)
    t=instant(v['sealedAt'])
    assert not failover(repo,v,repo.list_members(vid),t+timedelta(days=90))
    assert failover(repo,v,repo.list_members(vid),t+timedelta(days=91))
    updated=repo.get_vault(vid)
    assert updated['checkInMembers']==[STRANGER]
    assert [m['userId'] for m in repo.list_members(vid) if m['isRecipient']]==[STRANGER]
    assert not eligible(updated,repo.list_members(vid),t+timedelta(days=92))
    assert post(vid,MEMBER,'check-in',{})[0]==403
    assert post(vid,STRANGER,'check-in',{})[0]==200

def test_receipt_expiry_restore(dynamodb):
    assert create(handoff=dict(keepDays=-1))[0]==400
    _,v=create(handoff=dict(keepDays=7))
    vid=v['vaultId']
    repo=VaultRepository(dynamodb)
    ts=iso(datetime.now(timezone.utc))
    def opened(at):
        dynamodb.update_item(TableName=repo.vaults_table, Key=serialize({"vaultId":vid}),
            UpdateExpression="SET #s=:open, unlockedAt=:at", ExpressionAttributeNames={"#s":"status"},
            ExpressionAttributeValues=serialize({":open":"UNLOCKED", ":at":at}))
    opened(ts)
    assert post(vid,OWNER,'receive',dict(unlockedAt=ts))[0]==403
    assert post(vid,MEMBER,'receive',dict(unlockedAt='old'))[0]==409
    assert post(vid,MEMBER,'receive',dict(unlockedAt=ts))[0]==200
    assert post(vid,MEMBER,'receive',dict(unlockedAt=ts))[0]==409
    opened(iso(instant(ts)-timedelta(days=8)))
    item=repo.get_vault(vid)
    assert expiry(item)<ts
    owner=Caller(OWNER,'owner')
    transition(repo,owner,vid,'trash',{},expired=item)
    trashed=repo.get_vault(vid)
    assert trashed['status']=='TRASHED'
    transition(repo,owner,vid,'restore',trashed)
    assert not expiry(repo.get_vault(vid))

def test_digest(dynamodb,monkeypatch):
    _,v=create(seal=False)
    monkeypatch.setenv('FILES_BUCKET','test-digest')
    s3=boto3.client('s3')
    s3.create_bucket(Bucket='test-digest')
    vid=v['vaultId']
    fid=str(uuid4())
    s3.put_object(Bucket='test-digest',Key=f'vaults/{vid}/{fid}',Body=b'abc')
    info=dict(fileId=fid,fileName='abc.txt',fileSize=3,sha256='0'*64)
    assert post(vid,OWNER,'files/confirm',info)[0]==409
    info['sha256']=hashlib.sha256(b'abc').hexdigest()
    assert post(vid,OWNER,'files/confirm',info)[0]==200
    assert VaultRepository(dynamodb).list_files(vid)[0]['sha256']==info['sha256']
