import boto3
import pytest
from conftest import call, jwt_event, OWNER, MEMBER, STRANGER, sample_input
from afterkey.repository import VaultRepository
from afterkey.lifecycle import cleanup


def post(vid, op, sub=OWNER, **body):
    return call(jwt_event('POST', f'/vaults/{vid}/{op}', sub=sub, body=body,
                          route_key='POST /vaults/{id}/'+op, path_params={'id':vid}))


def create():
    code, vault = call(jwt_event('POST','/vaults', sub=OWNER,body=sample_input(seal=True)))
    assert code == 201
    return vault['vaultId']


def trash(sub=OWNER):
    return call(dict(jwt_event('GET','/vaults',sub=sub),queryStringParameters={'trash':'1'}))[1]


def test_restore_and_reopen(dynamodb):
    vid = create()
    for op in ['trash','reopen','purge','restore']:
        assert post(vid,op,MEMBER)[0] == 403
    assert post(vid,'approve',MEMBER)[0] == 200
    assert post(vid,'trash')[0] == 200
    row, = trash()
    assert not trash(MEMBER) and not trash(STRANGER)
    for sub in (MEMBER, OWNER):
        assert not call(jwt_event('GET','/vaults',sub=sub))[1]
        assert call(jwt_event('GET','/vaults/'+vid,sub=sub))[0]==403
    assert post(vid,'restore',deletedAt='stale')[0]==409
    assert post(vid,'restore',deletedAt=row['deletedAt'])[1]['status']=='LOCKED'
    assert post(vid,'reopen')[0]==200
    code,v = post(vid,'edit',title='補件',description='測試')
    assert code==200 and not any(m['approved'] for m in v['members'])
    assert post(vid,'seal')[0]==200
    assert post(vid,'approve',MEMBER)[0]==409
    assert post(vid,'approve',MEMBER,revision=v['revision'])[0]==200


@pytest.mark.parametrize('manual',[True,False])
def test_cleanup(dynamodb,monkeypatch,manual):
    bucket='afterkey-test-files'
    monkeypatch.setenv('FILES_BUCKET',bucket)
    s3=boto3.client('s3')
    s3.create_bucket(Bucket=bucket)
    repo=VaultRepository(dynamodb)
    vid=create()
    key='vaults/'+vid+'/file'
    for name in (key, 'vaults/other/file'):
        s3.put_object(Bucket=bucket,Key=name,Body=b'test')
    assert post(vid,'trash')[0]==200
    row, = trash()
    cleanup(repo,repo.get_vault(vid),row['deletedAt'])
    assert repo.get_vault(vid)['status']=='TRASHED'
    if manual:
        assert post(vid,'purge',deletedAt=row['deletedAt'])[0]==400
        assert post(vid,'purge',deletedAt=row['deletedAt'],confirm=True)[0]==200
        cleanup(repo,repo.get_vault(vid),row['deletedAt'])
        assert not repo.list_members(vid) and not repo.list_events(vid)
        s3.put_object(Bucket=bucket,Key=key,Body=b'late upload')
    cleanup(repo,repo.get_vault(vid),row['purgeAt'])
    assert not repo.get_vault(vid)
    assert [r['Key'] for r in s3.list_objects_v2(Bucket=bucket)['Contents']]==['vaults/other/file']
