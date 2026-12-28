"""Draft invitations require both a single-use link and a verified Cognito address."""
import hashlib
import re
import secrets
import time

import boto3
from botocore.exceptions import ClientError

from .http import ApiError
from .invite_mail import send_invite
from .repository import serialize
from .service import new_event_id, now_iso
from .validation import MAX_MEMBERS


def verified_email(event, uid):
    headers = {k.lower(): v for k,v in event.get("headers", {}).items()}
    scheme, _, token = headers.get("authorization", "").partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise ApiError(401, "請重新登入")
    try:
        user = boto3.client("cognito-idp").get_user(AccessToken=token)
    except ClientError as exc:
        raise ApiError(403, "請重新登入並確認信箱") from exc
    attrs = {a["Name"]: a["Value"] for a in user["UserAttributes"]}
    if attrs.get("sub") != uid or attrs.get("email_verified") != "true" or not attrs.get("email"):
        raise ApiError(403, "請使用已驗證受邀信箱的帳號登入")
    return attrs["email"].strip().lower()


def invite(repo, caller, vid, body, event):
    if not isinstance(body, dict):
        raise ApiError(400, "邀請格式錯誤")
    op = body.get("action")
    v = repo.get_vault(vid)
    uid = caller.user_id
    if not v or v["status"] != "DRAFT" or "checkInMembers" not in v:
        raise ApiError(409, "此邀請已失效，僅新制草稿可邀請成員")
    owner = uid == v["ownerId"]
    if op not in ("create", "revoke", "accept") or owner != (op != "accept"):
        raise ApiError(403, "無權進行這項邀請操作")
    now = int(time.time())
    pending = {k:r for k,r in v.get("invites", {}).items() if r["until"] > now}
    ts = now_iso()
    key = {"vaultId":vid}
    condition = "#s=:draft AND ownerId=:owner"
    values = {":draft":"DRAFT", ":owner":v["ownerId"], ":ts":ts}
    if "invites" in v:
        condition += " AND invites=:old"
        values[":old"] = v["invites"]
    else:
        condition += " AND attribute_not_exists(invites)"
    ops = []
    result = {}
    update = "SET invites=:new, updatedAt=:ts"
    if op == "create":
        email = body.get("email")
        if not isinstance(email,str) or len(email)>254 or not re.fullmatch(r"[a-zA-Z0-9._+%-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}",email):
            raise ApiError(400, "請輸入有效的受邀信箱")
        if len(pending) + len(repo.list_members(vid)) >= MAX_MEMBERS:
            raise ApiError(400, "成員及邀請已達上限")
        if any(i["email"] == email.lower() for i in pending.values()):
            raise ApiError(409, "此信箱已有邀請，請先撤銷再重寄")
        if body.get("sendEmail") is True:
            recent = [t for t in v.get("inviteAttempts",[]) if t>now-3600]
            if len(recent)>=10:
                raise ApiError(429,"每個保管箱每小時最多寄送 10 次邀請，請稍後再試")
            update += ", inviteAttempts=:attempts"
            values[":attempts"] = recent+[now]
        token = secrets.token_urlsafe(32)
        digest = hashlib.sha256(token.encode()).hexdigest()
        pending[digest] = dict(email=email.lower(), until=now+7*86400, canApprove=body.get("canApprove") is True)
        result["token"] = token
        kind, desc = "INVITED", "建立接收者邀請"
    elif op == "revoke":
        digest = body.get("id")
        if not isinstance(digest,str) or digest not in pending:
            raise ApiError(409, "邀請已失效")
        del pending[digest]
        kind, desc = "REVOKED", "撤銷接收者邀請"
    else:
        token = body.get("token")
        if not isinstance(token,str) or len(token)!=43:
            raise ApiError(403, "邀請無效")
        digest = hashlib.sha256(token.encode()).hexdigest()
        item = pending.pop(digest, None)
        if not item or verified_email(event, uid) != item["email"]:
            raise ApiError(403, "邀請已失效，或登入帳號與受邀信箱不符")
        members = repo.list_members(vid)
        if len(members)>=MAX_MEMBERS or any(m["userId"]==uid for m in members):
            raise ApiError(409, "你已是成員或人數已滿")
        condition += " AND checkInMembers=:before"
        values[":before"] = v["checkInMembers"]
        values[":after"] = v["checkInMembers"] + [uid]
        update += ", checkInMembers=:after"
        member = dict(key,userId=uid,name=caller.name,canApprove=item["canApprove"],isRecipient=True,
                      approved=False,approvedAt=None,position=len(members),joinedAt=ts)
        ops.append({"Put":dict(TableName=repo.members_table, Item=serialize(member),
                               ConditionExpression="attribute_not_exists(userId)")})
        kind, desc = "JOINED", "接受邀請，加入保管箱"
    values[":new"] = pending
    ops.extend([{"Update":dict(TableName=repo.vaults_table,Key=serialize(key),UpdateExpression=update,
                               ConditionExpression=condition,ExpressionAttributeNames={"#s":"status"},
                               ExpressionAttributeValues=serialize(values))},
                {"Put":dict(TableName=repo.events_table,Item=serialize(dict(key,eventId=new_event_id(ts,0),
                            timestamp=ts,userId=uid,eventType=kind,description=desc)))}])
    try:
        repo.client.transact_write_items(TransactItems=ops)
    except repo.client.exceptions.TransactionCanceledException as exc:
        raise ApiError(409, "邀請狀態已變更，請重新整理") from exc
    if op=="create" and body.get("sendEmail") is True:
        result["delivery"] = send_invite(email.lower(),vid,token)
        if result["delivery"] == "sns":
            result.pop("token")
    return result
