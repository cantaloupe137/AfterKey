"""Member directory and atomic vault actions for the classroom pool."""
import os

import boto3

from .http import ApiError
from .repository import serialize
from .service import new_event_id, now_iso
from .validation import validate_create_input


def directory():
    client = boto3.client("cognito-idp")
    pages = client.get_paginator("list_users").paginate(UserPoolId=os.environ["DIRECTORY_POOL"])
    return sorted([
        {"userId": next(a["Value"] for a in u["Attributes"] if a["Name"] == "sub"),
         "name": u["Username"], "email": ""}
        for page in pages for u in page["Users"] if u["Enabled"]
    ], key=lambda u: u["name"])


def change(service, caller, vid, action, body=None):
    v = service.get_vault(caller, vid)
    repo = service.repo
    uid = caller.user_id
    ts = now_iso()
    key = {"vaultId": vid}
    status = v["status"]
    operations = []
    names = {"#s": "status"}
    values = {":old": status, ":ts": ts}
    update = "SET updatedAt=:ts"
    condition = "#s=:old"
    if action == "approve":
        if v.get("revision") != (body.get("revision") if isinstance(body, dict) else None):
            raise ApiError(409, "保管箱已重新編輯，請重新確認內容")
        if v.get("revision"):
            condition += " AND revision=:rev"
            values[":rev"] = v["revision"]
        else:
            condition += " AND attribute_not_exists(revision)"
        m = next((m for m in v["members"] if m["userId"] == uid), None)
        if not m or not m["canApprove"]:
            raise ApiError(403, "沒有同意權")
        if status != "LOCKED" or m["approved"]:
            raise ApiError(409, "已同意或保管箱狀態已變更")
        operations.append({"Update": dict(
            TableName=repo.members_table, Key=serialize(dict(key, userId=uid)),
            UpdateExpression="SET approved=:yes, approvedAt=:ts",
            ConditionExpression="canApprove=:yes AND approved=:no",
            ExpressionAttributeValues=serialize({":yes": True, ":no": False, ":ts": ts}))})
        kind, description = "APPROVED", caller.name + " 同意解鎖"
    else:
        if v["ownerId"] != uid:
            raise ApiError(403, "只有建立者可操作")
        if action == "edit" and status == "DRAFT" and isinstance(body,dict):
            fields = dict(v, seal=True, files=[], title=body.get('title'),
                          description=body.get('description'), rules=body.get('rules', v['rules']))
            data = validate_create_input(fields,uid)
            update += ", #t=:title, #d=:desc, #r=:rules"
            names.update({'#t':'title','#d':'description','#r':'rules'})
            values.update({':title':data.title,':desc':data.description,':rules':data.rules})
            kind, description = "EDITED", "更新草稿"
        elif action == "seal" and status == "DRAFT":
            validate_create_input(dict(v, seal=True, files=[]), uid)
            update += ", #s=:next, lastCheckInAt=:ts"
            values[":next"] = "LOCKED"
            kind, description = "SEALED", "保管箱已封存"
        elif action == "cancel" and status in ("DRAFT", "LOCKED"):
            update += ", #s=:next"
            values[":next"] = "CANCELLED"
            kind, description = "CANCELLED", "保管箱已取消"
        elif action == "check-in" and status == "LOCKED":
            update += ", lastCheckInAt=:ts REMOVE reminded"
            kind, description = "CHECK_IN", "建立者完成簽到"
        else:
            raise ApiError(409, "保管箱狀態已變更")
    operations.extend([
        {"Update": dict(TableName=repo.vaults_table, Key=serialize(key),
                        ConditionExpression=condition, UpdateExpression=update,
                        ExpressionAttributeNames=names, ExpressionAttributeValues=serialize(values))},
        {"Put": dict(TableName=repo.events_table, Item=serialize(dict(key, eventId=new_event_id(ts, 0),
                     eventType=kind, userId=uid, timestamp=ts, description=description)))}
    ])
    try:
        repo.client.transact_write_items(TransactItems=operations)
    except repo.client.exceptions.TransactionCanceledException as exc:
        raise ApiError(409, "更新衝突，請重新整理") from exc
    return service.get_vault(caller, vid)


def mark_read(repo, caller, body):
    # Only mark events actually displayed. Never move a global timestamp past unseen events.
    items = body.get("items") if isinstance(body, dict) else None
    if not isinstance(items, list) or not 1 <= len(items) <= 40:
        raise ApiError(400, "每次請指定 1 至 40 則通知")
    keys = set()
    for item in items:
        if not isinstance(item, dict) or not all(
            isinstance(item.get(field), str) and 0 < len(item[field]) <= 150
            for field in ("vaultId", "eventId")
        ):
            raise ApiError(400, "通知格式錯誤")
        keys.add((item["vaultId"], item["eventId"]))

    operations = []
    for vid in sorted({vid for vid, _ in keys}):
        operations.append({"ConditionCheck": dict(
            TableName=repo.members_table, Key=serialize(dict(vaultId=vid, userId=caller.user_id)),
            ConditionExpression="attribute_exists(userId)")})
    for vid, eid in sorted(keys):
        operations.append({"Update": dict(
            TableName=repo.events_table, Key=serialize(dict(vaultId=vid, eventId=eid)),
            ConditionExpression="attribute_exists(eventId)",
            UpdateExpression="ADD #read :reader",
            ExpressionAttributeNames={"#read": "readBy"},
            ExpressionAttributeValues=serialize({":reader": {caller.user_id}}))})
    try:
        repo.client.transact_write_items(TransactItems=operations)
    except repo.client.exceptions.TransactionCanceledException as exc:
        raise ApiError(409, "通知已變更或無存取權限，請重新整理") from exc
    return {"count": len(keys)}
