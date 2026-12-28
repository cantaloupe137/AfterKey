"""Opt-in handoff settings and time-based operations."""
from datetime import datetime, timedelta
from .http import ApiError
from .repository import serialize


def delays(rule):
    if "operator" in rule:
        for child in rule["conditions"]:
            yield from delays(child)
    elif rule["type"] == "INACTIVITY":
        yield rule["days"]


def policy(raw, members, owner, rules):
    if not isinstance(raw, dict):
        raise ApiError(400, "交付設定格式錯誤")
    result = {}
    others = {m["userId"]:m for m in members if m["userId"] != owner}
    days = raw.get("keepDays", 0)
    if type(days) != int or days not in (0,7,30,90):
        raise ApiError(400, "不支援的保存期限")
    if days:
        result["keepDays"] = days
    if raw.get("demo") is True:
        result["demo"] = True
    contact = raw.get("contact")
    if contact:
        if not isinstance(contact,str) or contact not in others:
            raise ApiError(400, "請指定其他成員為緊急聯絡人")
        result["contact"] = contact
    if (contact or result.get("demo")) and not list(delays(rules)):
        raise ApiError(400, "緊急聯絡或展示模式需要加入擁有者未確認條件")
    primary, backup = raw.get("primary"), raw.get("backup")
    if primary or backup:
        if not all(isinstance(x,str) and x in others for x in (primary,backup)):
            raise ApiError(400, "請指定原接收者和備援成員")
        a,b = others[primary],others[backup]
        if not a["isRecipient"] or a["canApprove"] or b["isRecipient"] or b["canApprove"]:
            raise ApiError(400, "原接收者須僅有接收權，備援者須為未授權成員")
        result.update(primary=primary,backup=backup)
    return result


def instant(s):
    return datetime.fromisoformat(s.replace("Z","+00:00"))


def iso(dt):
    return dt.isoformat(timespec="milliseconds").replace("+00:00","Z")


def expiry(v):
    days = v.get("handoff",{}).get("keepDays")
    if v["status"] == "UNLOCKED" and days in (7,30,90):
        return iso(instant(v["unlockedAt"])+timedelta(days=days))


def audit(repo, vid, ts, kind, text):
    return {"Put":dict(TableName=repo.events_table, Item=serialize(dict(vaultId=vid,
        eventId=ts+"#"+kind, eventType=kind, userId="system", timestamp=ts, description=text)))}


def failover(repo, v, members, now):
    cfg = v.get("handoff",{})
    if v["status"]!="LOCKED" or not cfg.get("backup"):
        return False
    a,b = cfg["primary"],cfg["backup"]
    original = next(m for m in members if m["userId"]==a)
    last = original.get("confirmedAt") or v["sealedAt"]
    if now < instant(last)+timedelta(days=91):
        return False
    vid,ts = v["vaultId"],iso(now)
    key = {"vaultId":vid}
    # A concurrent check-in, re-seal, or roster change must cancel the transfer.
    match = "confirmedAt=:prev" if original.get("confirmedAt") else "attribute_not_exists(confirmedAt)"
    prev = {":prev":last} if original.get("confirmedAt") else {}
    ops = [{"Update":dict(TableName=repo.vaults_table,Key=serialize(key),
        ConditionExpression="#s=:locked AND sealedAt=:sealed AND handoff=:cfg AND checkInMembers=:old",
        ExpressionAttributeNames={"#s":"status","#p":"primary","#b":"backup"},
        UpdateExpression="SET checkInMembers=:ids, updatedAt=:ts REMOVE handoff.#p, handoff.#b",
        ExpressionAttributeValues=serialize({":locked":"LOCKED",":sealed":v["sealedAt"],":cfg":cfg,
            ":old":v["checkInMembers"],":ids":[b if i==a else i for i in v["checkInMembers"]],":ts":ts}))}]
    for uid,old in [(a,True),(b,False)]:
        ops.append({"Update":dict(TableName=repo.members_table,Key=serialize(dict(key,userId=uid)),
            ConditionExpression="isRecipient=:old AND canApprove=:no" + (" AND "+match if old else ""),
            UpdateExpression="SET isRecipient=:next REMOVE confirmedAt",
            ExpressionAttributeValues=serialize({":old":old,":no":False,":next":not old,**(prev if old else {})}))})
    ops.append(audit(repo,vid,ts,"BACKUP_ACTIVE","原接收者逾期未簽到，已改由備援接收者接收，須重新簽到"))
    repo.client.transact_write_items(TransactItems=ops)
    return True


def alert(repo, v, now):
    cfg = v.get("handoff",{})
    if not cfg.get("contact") or v["status"]!="LOCKED" or v.get("alertedFor")==v["lastCheckInAt"]:
        return
    unit = timedelta(minutes=1) if cfg.get("demo") else timedelta(days=1)
    if now < instant(v["lastCheckInAt"])+min(delays(v["rules"]))*unit:
        return
    vid = v["vaultId"]
    repo.client.transact_write_items(TransactItems=[
        {"Update":dict(TableName=repo.vaults_table, Key=serialize({"vaultId":vid}),
            ConditionExpression="#s=:locked AND lastCheckInAt=:last AND handoff=:cfg AND (attribute_not_exists(alertedFor) OR alertedFor<>:last)",
            UpdateExpression="SET alertedFor=:last",ExpressionAttributeNames={"#s":"status"},
            ExpressionAttributeValues=serialize({":locked":"LOCKED",":last":v["lastCheckInAt"],":cfg":cfg}))},
        audit(repo,vid,iso(now),"EMERGENCY",("【展示】" if cfg.get("demo") else "")+"擁有者逾期未確認，請緊急聯絡人協助聯繫")])
    return cfg["contact"]
