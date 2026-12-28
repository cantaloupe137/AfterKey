from datetime import datetime, timezone, timedelta
import sys
from pathlib import Path

from conftest import call, jwt_event, sample_input, OWNER, MEMBER, STRANGER
from afterkey.repository import VaultRepository, serialize
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from rule_engine.evaluator import eligible


def test_member_check_and_private_note(dynamodb):
    data = sample_input(seal=True, privateNote="only-recipient", members=[
        dict(userId=MEMBER, canApprove=True, isRecipient=False),
        dict(userId="receiver", canApprove=False, isRecipient=True)])
    data["rules"]["operator"] = "OR"
    code, vault = call(jwt_event("POST", "/vaults", sub=OWNER, body=data))
    assert code == 201
    vid = vault["vaultId"]
    path = "/vaults/" + vid

    def read(uid):
        return call(jwt_event("GET", path, sub=uid))[1]

    def post(uid, action, body=None):
        return call(jwt_event("POST", path + "/" + action, sub=uid, body=body or {},
                              route_key="POST /vaults/{id}/" + action, path_params={"id":vid}))

    assert read(OWNER)["privateNote"] == "only-recipient"
    assert "privateNote" not in read("receiver")
    assert post(STRANGER, "check-in")[0] == 403
    assert post(MEMBER, "approve")[0] == 200
    repo = VaultRepository(dynamodb)
    def ready(now):
        return eligible(repo.get_vault(vid), repo.list_members(vid), now)
    assert not ready(datetime.now(timezone.utc))
    assert post(MEMBER, "check-in")[0] == 200
    assert not ready(datetime.now(timezone.utc))
    assert post("receiver", "check-in")[0] == 200
    now = datetime.now(timezone.utc)
    assert ready(now)
    assert not ready(now + timedelta(days=30))
    assert read(OWNER)["lastCheckInAt"] == vault["lastCheckInAt"]
    dynamodb.update_item(TableName=repo.vaults_table, Key=serialize({"vaultId":vid}),
        UpdateExpression="SET #s=:open, unlockedAt=:at", ExpressionAttributeNames={"#s":"status"},
        ExpressionAttributeValues=serialize({":open":"UNLOCKED", ":at":now.isoformat()}))
    assert read("receiver")["privateNote"] == "only-recipient"
    assert "only-recipient" not in str(read(MEMBER))
    assert "only-recipient" not in str(call(jwt_event("GET", "/vaults", sub="receiver")))
    assert post(OWNER, "reopen")[0] == 200
    assert "privateNote" not in read("receiver")
    assert not any(m.get("confirmedAt") for m in read(OWNER)["members"])
    assert post(OWNER, "edit", {"title":"updated","description":"","privateNote":"new"})[0] == 200
    assert read(OWNER)["privateNote"] == "new"
    assert post(OWNER,"seal")[0] == 200
    assert post(MEMBER,"check-in")[0] == 409
    assert post(MEMBER,"check-in",{"revision":read(MEMBER)["revision"]})[0] == 200


def test_legacy_gate_and_exact_expiry():
    now = datetime.now(timezone.utc)
    vault = dict(status="LOCKED",ownerId=OWNER,rules={"type":"APPROVAL","required":1})
    member = dict(userId=MEMBER, canApprove=True, approved=True, isRecipient=True)
    assert eligible(vault,[member],now)
    vault["checkInMembers"] = [MEMBER]
    assert not eligible(vault,[member],now)
    member["confirmedAt"] = (now-timedelta(days=30)).isoformat()
    assert not eligible(vault,[member],now)
    assert eligible(vault,[member],now-timedelta(seconds=1))
    member["confirmedAt"] = "invalid"
    assert not eligible(vault,[member],now)
