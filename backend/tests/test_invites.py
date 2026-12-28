from unittest.mock import patch
from conftest import call, jwt_event, sample_input, OWNER, MEMBER, STRANGER
from afterkey.repository import VaultRepository


def test_invitation(dynamodb):
    status, v = call(jwt_event('POST','/vaults',sub=OWNER,body=sample_input(seal=False)))
    assert status == 201
    vid = v['vaultId']
    path = '/vaults/'+vid

    def action(uid, body, op='invite'):
        event = jwt_event('POST',path+'/'+op,sub=uid,body=body,route_key='POST /vaults/{id}/'+op,path_params={'id':vid})
        event['headers']={'Authorization':'Bearer synthetic'}
        return call(event)

    def read(uid):
        return call(jwt_event('GET',path,sub=uid))[1]

    create = dict(action='create',email='test@example.com',canApprove=True)
    assert action(MEMBER,create)[0]==403
    assert action(OWNER,dict(create,email='bad'))[0]==400
    with patch('afterkey.invitations.verified_email',return_value='test@example.com') as email:
        status, result = action(OWNER,create)
        assert status==200, result
        accept = dict(action='accept',token=result['token'])
        assert 'test@example.com' not in str(read(MEMBER))
        assert result['token'] not in str(read(OWNER))
        key = read(OWNER)['invitations'][0]['id']
        assert action(OWNER,dict(action='revoke',id=key))[0]==200
        assert action(STRANGER,accept)[0]==403
        accept['token']=action(OWNER,create)[1]['token']
        email.return_value='other@example.com'
        assert action(STRANGER,accept)[0]==403
        email.return_value='test@example.com'
        assert action(STRANGER,accept)[0]==200
        assert action(STRANGER,accept)[0]==403
        assert STRANGER in read(OWNER)['checkInMembers']
        joined = next(m for m in read(OWNER)['members'] if m['userId']==STRANGER)
        assert joined['canApprove'] and joined['isRecipient'] and not joined['approved']
        assert action(OWNER,create)[0]==200
        assert action(OWNER,{},'seal')[0]==200
        assert 'invites' not in VaultRepository(dynamodb).get_vault(vid)
        assert action(STRANGER,accept)[0]==409


def test_verified_address_bound_to_caller():
    from afterkey.invitations import verified_email
    from afterkey.http import ApiError
    import pytest
    with patch('boto3.client') as client:
        event={'headers':{'authorization':'Bearer synthetic'}}
        attrs={'sub':'a','email':'test@example.com','email_verified':'false'}
        def check(uid):
            client.return_value.get_user.return_value={'UserAttributes':[dict(Name=k,Value=v) for k,v in attrs.items()]}
            return verified_email(event,uid)
        with pytest.raises(ApiError): check('a')
        attrs['email_verified']='true'
        with pytest.raises(ApiError): check('b')
        assert check('a')=='test@example.com'
