"""保管箱的商業邏輯：建立、列出、查詢。行為對應 frontend/src/services/api.ts 的模擬版。"""

from __future__ import annotations

import uuid
import time
from datetime import datetime, timezone
from typing import Any

from .auth import Caller
from .delivery import policy, expiry
from .http import ApiError
from .repository import VaultRepository
from .validation import validate_create_input

MEMBER_FIELDS = ("userId", "name", "canApprove", "isRecipient", "approved", "approvedAt")
FILE_FIELDS = ("fileId", "fileName", "fileSize", "uploadedAt")
EVENT_FIELDS = ("eventId", "eventType", "userId", "timestamp", "description")


def private_note(value):
    if not isinstance(value, str) or len(value) > 2000:
        raise ApiError(400, "私人留言限 2000 字")
    return value.strip()


def now_iso() -> str:
    """與前端 Date.toISOString() 相同格式，例如 2026-12-19T08:30:00.123Z。"""
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def new_vault_id() -> str:
    return str(uuid.uuid4())


def new_event_id(timestamp: str, seq: int) -> str:
    # 以時間開頭，讓 Events 表的 sort key 依時間排序；後綴避免同一毫秒撞號。
    return f"{timestamp}#{seq:03d}#{uuid.uuid4().hex[:8]}"


def _pick(item: dict, fields: tuple[str, ...]) -> dict:
    return {f: item.get(f) for f in fields}


def to_vault(item: dict, members: list[dict], files: list[dict], events: list[dict], viewer: str | None = None) -> dict:
    """組成前端的 Vault 型別，只輸出約定欄位。"""
    owner_id = item["ownerId"]
    members = sorted(members, key=lambda m: (m.get("userId") != owner_id, m.get("position", 0), m.get("userId", "")))
    files = sorted(files, key=lambda f: (f.get("uploadedAt") or "", f.get("fileId", "")))
    events = sorted(events, key=lambda e: (e.get("timestamp") or "", e.get("eventId", "")))
    return {
        **({"handoff":item["handoff"]} if item.get("handoff") else {}),
        **({"expiresAt":expiry(item)} if expiry(item) else {}),
        **({"checkInMembers": item["checkInMembers"]} if "checkInMembers" in item else {}),
        **({"revision": item["revision"]} if "revision" in item else {}),
        "vaultId": item["vaultId"],
        "ownerId": owner_id,
        "title": item.get("title", ""),
        "description": item.get("description", ""),
        "status": item.get("status", "DRAFT"),
        "rules": item.get("rules", {"operator": "AND", "conditions": []}),
        "createdAt": item.get("createdAt"),
        "unlockedAt": item.get("unlockedAt"),
        "lastCheckInAt": item.get("lastCheckInAt"),
        "members": [{**_pick(m, MEMBER_FIELDS), **({"receivedAt":m["receivedAt"]} if m.get("receivedAt") else {}), **({"confirmedAt": m["confirmedAt"]} if m.get("confirmedAt") else {})}
                    for m in members],
        "files": [{**_pick(f, FILE_FIELDS), **({"sha256":f["sha256"]} if f.get("sha256") else {})} for f in files],
        "events": [dict(_pick(e, EVENT_FIELDS), read=True)
                   if viewer and viewer in e.get("readBy", []) else _pick(e, EVENT_FIELDS)
                   for e in events],
    }


class VaultService:
    def __init__(self, repo: VaultRepository):
        self.repo = repo

    # POST /vaults
    def create_vault(self, caller: Caller, body: Any) -> dict:
        data = validate_create_input(body, caller.user_id)
        ts = now_iso()
        vault_id = new_vault_id()

        picked = {m.user_id: m for m in data.members}
        owner_pick = picked.get(caller.user_id)
        members = [
            {
                "vaultId": vault_id,
                "userId": caller.user_id,
                "name": caller.name,
                "canApprove": owner_pick.can_approve if owner_pick else False,
                "isRecipient": owner_pick.is_recipient if owner_pick else False,
                "approved": False,
                "approvedAt": None,
                "position": 0,
                "joinedAt": ts,
            }
        ]
        for m in data.members:
            if m.user_id == caller.user_id:
                continue
            members.append(
                {
                    "vaultId": vault_id,
                    "userId": m.user_id,
                    # 使用者名冊（GET /users）在第二階段才接上，暫以 userId 顯示。
                    "name": m.user_id,
                    "canApprove": m.can_approve,
                    "isRecipient": m.is_recipient,
                    "approved": False,
                    "approvedAt": None,
                    "position": len(members),
                    "joinedAt": ts,
                }
            )

        vault = {
            "privateNote": private_note(body.get("privateNote", "")),
            "checkInMembers": [m["userId"] for m in members if m["userId"] != caller.user_id
                               and (m["canApprove"] or m["isRecipient"])],
            "vaultId": vault_id,
            "ownerId": caller.user_id,
            "title": data.title,
            "description": data.description,
            "status": "LOCKED" if data.seal else "DRAFT",
            "rules": data.rules,
            "createdAt": ts,
            "updatedAt": ts,
            "unlockedAt": None,
            "lastCheckInAt": ts,
        }

        settings = policy(body.get("handoff",{}),members,caller.user_id,data.rules)
        if settings:
            vault["handoff"] = settings
            if data.seal:
                vault["sealedAt"] = ts
        planned = [("CREATED", "建立保管箱" if data.seal else "建立草稿")]
        if len(members) > 1:
            planned.append(("MEMBERS_INVITED", f"邀請 {len(members) - 1} 位成員"))
        if data.seal:
            planned.append(("SEALED", "保管箱封存"))
        events = [
            {
                "vaultId": vault_id,
                "eventId": new_event_id(ts, i),
                "eventType": event_type,
                "userId": caller.user_id,
                "timestamp": ts,
                "description": description,
            }
            for i, (event_type, description) in enumerate(planned)
        ]

        self.repo.create_vault(vault, members, events)
        return to_vault(vault, members, [], events)

    # GET /vaults
    def list_vaults(self, caller: Caller) -> list[dict]:
        ids = self.repo.vault_ids_for_user(caller.user_id)
        vaults = []
        for item in self.repo.batch_get_vaults(ids):
            members = self.repo.list_members(item["vaultId"])
            if not self._can_view(caller, item, members):
                continue
            vaults.append(
                to_vault(item, members, self.repo.list_files(item["vaultId"]), self.repo.list_events(item["vaultId"]), caller.user_id)
            )
        vaults.sort(key=lambda v: (v["createdAt"] or "", v["vaultId"]), reverse=True)
        return vaults

    # GET /vaults/{id}
    def get_vault(self, caller: Caller, vault_id: str) -> dict:
        if not vault_id:
            raise ApiError(400, "缺少保管箱 ID")
        item = self.repo.get_vault(vault_id)
        if item is None:
            raise ApiError(404, "找不到這個保管箱")
        members = self.repo.list_members(vault_id)
        if not self._can_view(caller, item, members):
            raise ApiError(403, "你沒有權限查看這個保管箱")
        result = to_vault(item, members, self.repo.list_files(vault_id), self.repo.list_events(vault_id), caller.user_id)
        if item.get("invites") and item["ownerId"] == caller.user_id and item["status"] == "DRAFT":
            result["invitations"] = [dict(info, id=key) for key,info in item["invites"].items()
                                     if info["until"] > time.time()]
        # Never return note text in lists, notifications or audit events.
        recipient = any(m["userId"] == caller.user_id and m.get("isRecipient") is True for m in members)
        if item.get("privateNote") and not (expiry(item) and expiry(item)<=now_iso()) and (item["ownerId"] == caller.user_id or (recipient and item["status"] == "UNLOCKED")):
            result["privateNote"] = item["privateNote"]
        return result

    @staticmethod
    def _can_view(caller: Caller, item: dict, members: list[dict]) -> bool:
        if item.get("status") in ("TRASHED", "PURGING"):
            return False
        return item.get("ownerId") == caller.user_id or any(m.get("userId") == caller.user_id for m in members)
