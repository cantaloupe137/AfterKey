import base64
import json

import pytest
from conftest import MEMBER, OWNER, STRANGER, call, jwt_event, sample_input

from afterkey import service


def create(sub=OWNER, **overrides):
    return call(jwt_event("POST", "/vaults", sub=sub, name="林小安", body=sample_input(**overrides)))


def list_for(sub):
    return call(jwt_event("GET", "/vaults", sub=sub))


def get_for(sub, vault_id):
    return call(jwt_event("GET", f"/vaults/{vault_id}", sub=sub))


# ---- POST /vaults ----


def test_create_draft_returns_full_vault(dynamodb):
    status, vault = create()

    assert status == 201
    assert set(vault) == {
        "vaultId", "ownerId", "title", "description", "status", "rules", "createdAt",
        "unlockedAt", "lastCheckInAt", "members", "files", "events", "checkInMembers",
    }
    assert vault["ownerId"] == OWNER
    assert vault["status"] == "DRAFT"
    assert vault["title"] == "畢業紀念"
    assert vault["rules"]["conditions"][1] == {"type": "APPROVAL", "required": 1}
    assert vault["unlockedAt"] is None
    assert vault["lastCheckInAt"] == vault["createdAt"]
    assert vault["files"] == []
    # 建立者自動成為第一位成員
    assert [m["userId"] for m in vault["members"]] == [OWNER, MEMBER]
    assert vault["members"][0]["name"] == "林小安"
    assert vault["members"][1] == {
        "userId": MEMBER, "name": MEMBER, "canApprove": True, "isRecipient": True,
        "approved": False, "approvedAt": None,
    }
    assert [e["eventType"] for e in vault["events"]] == ["CREATED", "MEMBERS_INVITED"]
    assert vault["events"][0]["description"] == "建立草稿"


def test_create_sealed_is_locked(dynamodb):
    status, vault = create(seal=True)

    assert status == 201
    assert vault["status"] == "LOCKED"
    assert [e["eventType"] for e in vault["events"]] == ["CREATED", "MEMBERS_INVITED", "SEALED"]


def test_create_writes_all_tables(dynamodb):
    _, vault = create()
    vid = {":v": {"S": vault["vaultId"]}}

    assert dynamodb.get_item(TableName="AfterKey-Vaults", Key={"vaultId": {"S": vault["vaultId"]}})["Item"]
    for table in ("AfterKey-Members", "AfterKey-Events"):
        items = dynamodb.query(TableName=table, KeyConditionExpression="vaultId = :v", ExpressionAttributeValues=vid)
        assert items["Count"] == 2


def test_owner_flags_taken_from_input_when_owner_listed(dynamodb):
    _, vault = create(members=[
        {"userId": OWNER, "canApprove": True, "isRecipient": False},
        {"userId": MEMBER, "canApprove": False, "isRecipient": True},
    ])

    owner = vault["members"][0]
    assert owner["userId"] == OWNER and owner["canApprove"] is True
    assert len(vault["members"]) == 2
    assert vault["events"][1]["description"] == "邀請 1 位成員"


def test_owner_id_comes_from_token_not_body(dynamodb):
    _, vault = create(ownerId="someone-else", vaultId="fake", status="UNLOCKED")

    assert vault["ownerId"] == OWNER
    assert vault["vaultId"] != "fake"
    assert vault["status"] == "DRAFT"


def test_base64_body_is_accepted(dynamodb):
    event = jwt_event("POST", "/vaults", sub=OWNER)
    event["body"] = base64.b64encode(json.dumps(sample_input()).encode()).decode()
    event["isBase64Encoded"] = True

    status, _ = call(event)
    assert status == 201


@pytest.mark.parametrize(
    "overrides, message",
    [
        ({"title": "  "}, "請輸入保管箱名稱"),
        ({"files": [{"fileName": "a.txt", "fileSize": 3}]}, "files 必須是空陣列"),
        ({"seal": "yes"}, "seal"),
        ({"rules": {"operator": "XOR", "conditions": []}}, "operator"),
        ({"rules": {"operator": "AND", "conditions": [{"type": "DATE", "value": "明天"}]}}, "ISO 8601"),
        ({"rules": {"operator": "AND", "conditions": [{"type": "DATE", "value": "2028-06-15T00:00:00"}]}}, "時區"),
        ({"rules": {"operator": "AND", "conditions": [{"type": "APPROVAL", "required": 0}]}}, "required"),
        ({"rules": {"operator": "AND", "conditions": [{"type": "APPROVAL", "required": True}]}}, "required"),
        ({"rules": {"operator": "AND", "conditions": [{"type": "INACTIVITY", "days": 1.5}]}}, "days"),
        ({"members": [{"userId": MEMBER}, {"userId": MEMBER}]}, "重複"),
        ({"members": [{"userId": MEMBER, "canApprove": "true"}]}, "canApprove"),
        ({"members": "u002"}, "members"),
    ],
)
def test_create_rejects_bad_input(dynamodb, overrides, message):
    status, body = create(**overrides)

    assert status == 400
    assert message in body["message"]


@pytest.mark.parametrize(
    "overrides, message",
    [
        ({"members": [{"userId": MEMBER, "canApprove": True, "isRecipient": False}]}, "接收者"),
        ({"members": [{"userId": MEMBER, "canApprove": False, "isRecipient": True}]}, "同意權"),
        ({"rules": {"operator": "AND", "conditions": []}}, "不可為空"),
    ],
)
def test_seal_requires_satisfiable_rules(dynamodb, overrides, message):
    status, body = create(seal=True, **overrides)

    assert status == 400
    assert message in body["message"]


def test_draft_may_have_incomplete_rules(dynamodb):
    status, vault = create(members=[], rules={"operator": "AND", "conditions": []})

    assert status == 201
    assert [m["userId"] for m in vault["members"]] == [OWNER]
    assert [e["eventType"] for e in vault["events"]] == ["CREATED"]


def test_invalid_json_is_400(dynamodb):
    status, body = call(jwt_event("POST", "/vaults", sub=OWNER, body="{not json"))

    assert status == 400
    assert body == {"message": "請求內容不是有效的 JSON"}


def test_missing_body_is_400(dynamodb):
    status, _ = call(jwt_event("POST", "/vaults", sub=OWNER))
    assert status == 400


# ---- 驗收情境：建立者、受邀者、第三人 ----


def test_creator_can_read_same_vault_again(dynamodb):
    _, created = create()

    status, fetched = get_for(OWNER, created["vaultId"])
    assert status == 200
    assert fetched == created

    status, vaults = list_for(OWNER)
    assert status == 200
    assert [v["vaultId"] for v in vaults] == [created["vaultId"]]


def test_invited_member_can_list_and_read(dynamodb):
    _, created = create()

    status, vaults = list_for(MEMBER)
    assert status == 200
    assert [v["vaultId"] for v in vaults] == [created["vaultId"]]

    status, fetched = get_for(MEMBER, created["vaultId"])
    assert status == 200
    assert fetched["title"] == "畢業紀念"


def test_stranger_cannot_list_or_read(dynamodb):
    _, created = create()

    status, vaults = list_for(STRANGER)
    assert status == 200
    assert vaults == []

    status, body = get_for(STRANGER, created["vaultId"])
    assert status == 403
    assert set(body) == {"message"}


# ---- GET /vaults ----


def test_list_newest_first_and_only_visible(dynamodb, monkeypatch):
    times = iter(["2026-12-01T00:00:00.000Z", "2026-12-02T00:00:00.000Z", "2026-12-03T00:00:00.000Z"])
    monkeypatch.setattr(service, "now_iso", lambda: next(times))

    _, first = create(title="第一個")
    _, other = create(sub=STRANGER, title="別人的", members=[])
    _, third = create(title="第三個")

    _, vaults = list_for(OWNER)
    assert [v["vaultId"] for v in vaults] == [third["vaultId"], first["vaultId"]]
    assert other["vaultId"] not in [v["vaultId"] for v in list_for(MEMBER)[1]]


def test_list_empty_for_new_user(dynamodb):
    assert list_for("new-user") == (200, [])


def test_list_paginates_member_scan(dynamodb):
    # 超過一頁 scan（moto 預設 1MB 一頁不易觸發，所以多建一些並確認全數取回）
    ids = {create(title=f"箱子 {i}")[1]["vaultId"] for i in range(30)}
    _, vaults = list_for(MEMBER)
    assert {v["vaultId"] for v in vaults} == ids


# ---- GET /vaults/{id} ----


def test_get_unknown_vault_is_404(dynamodb):
    status, body = get_for(OWNER, "does-not-exist")
    assert status == 404
    assert body == {"message": "找不到這個保管箱"}


def test_get_with_route_key_and_path_parameters(dynamodb):
    _, created = create()
    event = jwt_event(
        "GET", f"/vaults/{created['vaultId']}", sub=OWNER,
        route_key="GET /vaults/{id}", path_params={"id": created["vaultId"]},
    )
    status, fetched = call(event)
    assert status == 200 and fetched["vaultId"] == created["vaultId"]


# ---- 身分驗證 ----


@pytest.mark.parametrize("method, path", [("POST", "/vaults"), ("GET", "/vaults"), ("GET", "/vaults/abc")])
def test_requires_login(dynamodb, method, path):
    body = sample_input() if method == "POST" else None
    status, res = call(jwt_event(method, path, body=body))
    assert status == 401
    assert res == {"message": "未登入"}


def test_mock_header_ignored_unless_enabled(dynamodb):
    event = jwt_event("GET", "/vaults", headers={"X-Mock-User-Id": OWNER})
    assert call(event)[0] == 401


def test_mock_header_works_when_enabled(dynamodb, monkeypatch):
    monkeypatch.setenv("AFTERKEY_ALLOW_MOCK_AUTH", "true")
    event = jwt_event("POST", "/vaults", body=sample_input(), headers={"x-mock-user-id": "local-user", "x-mock-user-name": "本機"})
    status, vault = call(event)
    assert status == 201
    assert vault["ownerId"] == "local-user"
    assert vault["members"][0]["name"] == "本機"


def test_jwt_wins_over_mock_header(dynamodb, monkeypatch):
    monkeypatch.setenv("AFTERKEY_ALLOW_MOCK_AUTH", "true")
    event = jwt_event("POST", "/vaults", sub=OWNER, body=sample_input(), headers={"x-mock-user-id": "attacker"})
    assert call(event)[1]["ownerId"] == OWNER


# ---- 其他 ----


def test_unknown_route_is_404(dynamodb):
    status, body = call(jwt_event("DELETE", "/vaults", sub=OWNER))
    assert status == 404
    assert "message" in body


def test_internal_error_is_500_without_details(dynamodb, monkeypatch):
    from afterkey import handler

    def boom(*_args, **_kwargs):
        raise RuntimeError("secret detail")

    monkeypatch.setattr(handler.get_service().repo, "vault_ids_for_user", boom)
    status, body = list_for(OWNER)
    assert status == 500
    assert "secret" not in body["message"]
