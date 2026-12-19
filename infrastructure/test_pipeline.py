import sys as _sys
from pathlib import Path as _Path
_sys.path.insert(0,str(_Path(__file__).resolve().parents[1]))
from datetime import datetime, timezone
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'backend/src'))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pipeline import eligible, deliver
from unittest.mock import Mock

now = datetime(2030,1,1,tzinfo=timezone.utc)
member = dict(userId='a', canApprove=True, approved=True, isRecipient=True)
vault = dict(status='LOCKED',lastCheckInAt='2029-12-01T00:00:00Z',
             rules=dict(operator='AND',conditions=[
                dict(type='DATE',value='2030-01-01T08:00:00+08:00'),
                dict(type='INACTIVITY',days=30),
                dict(type='APPROVAL',required=1)]))


def test_boundary():
    assert eligible(vault,[member],now)
    assert not eligible(vault,[member],now.replace(year=2029))
    assert not eligible(dict(vault,lastCheckInAt=now.isoformat()),[member],now)


def test_votes():
    assert not eligible(vault,[dict(member,canApprove=False)],now)
    two = dict(vault,rules=dict(type='APPROVAL',required=2))
    assert not eligible(two,[member,member],now)
    assert eligible(two,[member,dict(member,userId='b')],now)


def test_or():
    nested = dict(operator='OR',conditions=[vault['rules'],dict(type='INACTIVITY',days=1)])
    assert eligible(dict(vault,rules=nested),[dict(member,approved=False)],now)


def test_skip():
    repo=Mock()
    for item in (None,dict(status='CANCELLED'),dict(status='DRAFT'),
                 dict(status='UNLOCKED',deliveryStatus='PUBLISHED')):
        repo.get_vault.return_value=item
        deliver(repo,'v')
    repo.client.transact_write_items.assert_not_called()
    repo.client.update_item.assert_not_called()

def test_grace():
    from rule_engine.evaluator import reminders
    from datetime import timedelta
    a = now - timedelta(hours=23)
    assert not eligible(vault,[member],a)
    first = reminders(vault,a)
    assert first[0][1]==1
    assert not reminders(dict(vault,reminded={first[0][0]}),a)
    assert reminders(vault,now-timedelta(hours=5))[0][1]==2
    assert not reminders(dict(vault,lastCheckInAt=now.isoformat()),now)
    assert not reminders(vault,now)
