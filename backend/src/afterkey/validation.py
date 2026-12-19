"""CreateVaultInput 驗證（對應 frontend/src/types/index.ts）。

驗證失敗一律丟 ApiError(400)。回傳的資料只保留已知欄位，避免把多餘內容寫進資料庫。
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Any

from .http import ApiError

MAX_TITLE = 100
MAX_DESCRIPTION = 1000
MAX_MEMBERS = 50  # DynamoDB 交易上限 100 筆：1 保管箱 + 成員 + 最多 3 筆事件
MAX_USER_ID = 128
MAX_RULE_DEPTH = 5
MAX_CONDITIONS = 20
MAX_INACTIVITY_DAYS = 3650


@dataclass(frozen=True)
class MemberInput:
    user_id: str
    can_approve: bool
    is_recipient: bool


@dataclass(frozen=True)
class CreateVaultData:
    title: str
    description: str
    rules: dict
    members: list[MemberInput]
    seal: bool


def _is_int(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _bool_field(obj: dict, key: str, where: str) -> bool:
    value = obj.get(key, False)
    if not isinstance(value, bool):
        raise ApiError(400, f"{where}.{key} 必須是 true 或 false")
    return value


def validate_rule(rule: Any, path: str = "rules", depth: int = 1) -> dict:
    if depth > MAX_RULE_DEPTH:
        raise ApiError(400, f"{path} 巢狀層數不可超過 {MAX_RULE_DEPTH} 層")
    if not isinstance(rule, dict):
        raise ApiError(400, f"{path} 必須是物件")

    if "operator" in rule:
        operator = rule.get("operator")
        if operator not in ("AND", "OR"):
            raise ApiError(400, f"{path}.operator 只能是 AND 或 OR")
        conditions = rule.get("conditions")
        if not isinstance(conditions, list):
            raise ApiError(400, f"{path}.conditions 必須是陣列")
        if len(conditions) > MAX_CONDITIONS:
            raise ApiError(400, f"{path}.conditions 最多 {MAX_CONDITIONS} 個")
        return {
            "operator": operator,
            "conditions": [validate_rule(c, f"{path}.conditions[{i}]", depth + 1) for i, c in enumerate(conditions)],
        }

    kind = rule.get("type")
    if kind == "DATE":
        value = rule.get("value")
        if not isinstance(value, str):
            raise ApiError(400, f"{path}.value 必須是 ISO 8601 日期字串")
        try:
            parsed = datetime.fromisoformat(value)
        except ValueError as exc:
            raise ApiError(400, f"{path}.value 不是有效的 ISO 8601 日期") from exc
        if parsed.tzinfo is None:
            raise ApiError(400, f"{path}.value 必須包含時區，例如 +08:00")
        return {"type": "DATE", "value": value}
    if kind == "APPROVAL":
        required = rule.get("required")
        if not _is_int(required) or required < 1 or required > MAX_MEMBERS:
            raise ApiError(400, f"{path}.required 必須是 1 到 {MAX_MEMBERS} 的整數")
        return {"type": "APPROVAL", "required": required}
    if kind == "INACTIVITY":
        days = rule.get("days")
        if not _is_int(days) or days < 1 or days > MAX_INACTIVITY_DAYS:
            raise ApiError(400, f"{path}.days 必須是 1 到 {MAX_INACTIVITY_DAYS} 的整數")
        return {"type": "INACTIVITY", "days": days}
    raise ApiError(400, f"{path} 必須是條件群組（operator）或 DATE / APPROVAL / INACTIVITY 條件")


def _leaves(rule: dict):
    if "operator" in rule:
        for c in rule["conditions"]:
            yield from _leaves(c)
    else:
        yield rule


def _has_empty_group(rule: dict) -> bool:
    if "operator" not in rule:
        return False
    return not rule["conditions"] or any(_has_empty_group(c) for c in rule["conditions"])


def validate_create_input(body: Any, owner_id: str) -> CreateVaultData:
    if not isinstance(body, dict):
        raise ApiError(400, "請求內容必須是 JSON 物件")

    title = body.get("title")
    if not isinstance(title, str) or not title.strip():
        raise ApiError(400, "請輸入保管箱名稱")
    title = title.strip()
    if len(title) > MAX_TITLE:
        raise ApiError(400, f"保管箱名稱不可超過 {MAX_TITLE} 字")

    description = body.get("description", "")
    if description is None:
        description = ""
    if not isinstance(description, str):
        raise ApiError(400, "description 必須是字串")
    description = description.strip()
    if len(description) > MAX_DESCRIPTION:
        raise ApiError(400, f"描述不可超過 {MAX_DESCRIPTION} 字")

    seal = body.get("seal")
    if not isinstance(seal, bool):
        raise ApiError(400, "seal 必須是 true 或 false")

    if "rules" not in body:
        raise ApiError(400, "缺少 rules")
    rules = validate_rule(body["rules"])
    if "operator" not in rules:
        # 前端一律送條件群組；單一條件也包成群組，讓 rule_engine 只需處理一種根節點。
        rules = {"operator": "AND", "conditions": [rules]}

    files = body.get("files", [])
    if not isinstance(files, list):
        raise ApiError(400, "files 必須是陣列")
    if files:
        raise ApiError(400, "目前尚未開放檔案上傳，files 必須是空陣列")

    raw_members = body.get("members", [])
    if not isinstance(raw_members, list):
        raise ApiError(400, "members 必須是陣列")
    members: list[MemberInput] = []
    seen: set[str] = set()
    for i, m in enumerate(raw_members):
        where = f"members[{i}]"
        if not isinstance(m, dict):
            raise ApiError(400, f"{where} 必須是物件")
        user_id = m.get("userId")
        if not isinstance(user_id, str) or not user_id.strip():
            raise ApiError(400, f"{where}.userId 必須是非空字串")
        user_id = user_id.strip()
        if len(user_id) > MAX_USER_ID:
            raise ApiError(400, f"{where}.userId 過長")
        if user_id in seen:
            raise ApiError(400, f"成員 {user_id} 重複")
        seen.add(user_id)
        members.append(
            MemberInput(
                user_id=user_id,
                can_approve=_bool_field(m, "canApprove", where),
                is_recipient=_bool_field(m, "isRecipient", where),
            )
        )
    total_members = len(members) + (0 if owner_id in seen else 1)
    if total_members > MAX_MEMBERS:
        raise ApiError(400, f"成員（含擁有者）最多 {MAX_MEMBERS} 位")

    if seal:
        # 封存後條件就不能再改，所以只在封存時檢查規則是否「可能成立」；草稿可以先存半成品。
        if _has_empty_group(rules):
            raise ApiError(400, "解鎖條件不可為空")
        if not any(m.is_recipient for m in members):
            raise ApiError(400, "請至少指定一位接收者")
        approvers = sum(1 for m in members if m.can_approve)
        for leaf in _leaves(rules):
            if leaf["type"] == "APPROVAL" and leaf["required"] > approvers:
                raise ApiError(400, f"需要 {leaf['required']} 位同意，但只有 {approvers} 位成員有同意權")

    return CreateVaultData(title=title, description=description, rules=rules, members=members, seal=seal)
