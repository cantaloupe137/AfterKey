from conftest import call, jwt_event, OWNER, MEMBER, STRANGER, sample_input


def mark(sub, items):
    path = '/vaults/notifications/read'
    return call(jwt_event('POST',path,sub=sub,route_key='POST '+path,body={'items':items}))[0]


def test_private_reads(dynamodb):
    _, vault = call(jwt_event('POST','/vaults',sub=OWNER,body=sample_input(seal=True)))
    vid = vault['vaultId']
    def events(sub):
        return call(jwt_event('GET','/vaults',sub=sub))[1][0]['events']
    items = [dict(vaultId=vid,eventId=e['eventId']) for e in vault['events']]
    assert mark(None,items)==401
    assert mark(STRANGER,items)==409
    assert mark(MEMBER,[])==400
    assert mark(MEMBER,items*41)==400
    assert mark(MEMBER,[dict(vaultId=vid,eventId='missing')])==409
    assert len(events(MEMBER))==len(items)
    assert mark(MEMBER,items[:1])==200
    assert mark(MEMBER,items[:1])==200
    assert sum(bool(e.get('read')) for e in events(MEMBER))==1
    assert mark(MEMBER,items)==200
    assert all(e['read'] for e in events(MEMBER))
    assert all('read' not in e and 'readBy' not in e for e in events(OWNER))
