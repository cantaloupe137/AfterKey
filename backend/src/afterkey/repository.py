"""DynamoDB 存取。

資料表（已由 D 建立）：
- AfterKey-Vaults   PK vaultId
- AfterKey-Members  PK vaultId, SK userId
- AfterKey-Files    PK vaultId, SK fileId
- AfterKey-Events   PK vaultId, SK eventId

表名可用環境變數 VAULTS_TABLE / MEMBERS_TABLE / FILES_TABLE / EVENTS_TABLE 覆寫。
"""

from __future__ import annotations

import os
import time
from decimal import Decimal
from typing import Any, Iterable

import boto3
from boto3.dynamodb.types import TypeDeserializer, TypeSerializer

_serializer = TypeSerializer()
_deserializer = TypeDeserializer()

BATCH_GET_LIMIT = 100


def _plain(value: Any) -> Any:
    """把 DynamoDB 的 Decimal 轉回 int / float，讓 json.dumps 可以輸出。"""
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    if isinstance(value, list):
        return [_plain(v) for v in value]
    if isinstance(value, dict):
        return {k: _plain(v) for k, v in value.items()}
    if isinstance(value, set):
        return [_plain(v) for v in value]
    return value


def serialize(item: dict) -> dict:
    return {k: _serializer.serialize(v) for k, v in item.items()}


def deserialize(item: dict) -> dict:
    return _plain({k: _deserializer.deserialize(v) for k, v in item.items()})


class VaultRepository:
    def __init__(self, client=None, *, vaults_table=None, members_table=None, files_table=None, events_table=None):
        self.client = client or boto3.client("dynamodb")
        self.vaults_table = vaults_table or os.environ.get("VAULTS_TABLE", "AfterKey-Vaults")
        self.members_table = members_table or os.environ.get("MEMBERS_TABLE", "AfterKey-Members")
        self.files_table = files_table or os.environ.get("FILES_TABLE", "AfterKey-Files")
        self.events_table = events_table or os.environ.get("EVENTS_TABLE", "AfterKey-Events")

    # ---- 寫入 ----

    def create_vault(self, vault: dict, members: list[dict], events: list[dict]) -> None:
        """以單一交易寫入保管箱、成員與事件；任何一筆失敗就全部不寫。"""
        items = [
            {
                "Put": {
                    "TableName": self.vaults_table,
                    "Item": serialize(vault),
                    "ConditionExpression": "attribute_not_exists(vaultId)",
                }
            }
        ]
        items += [{"Put": {"TableName": self.members_table, "Item": serialize(m)}} for m in members]
        items += [{"Put": {"TableName": self.events_table, "Item": serialize(e)}} for e in events]
        self.client.transact_write_items(TransactItems=items)

    # ---- 讀取 ----

    def get_vault(self, vault_id: str) -> dict | None:
        res = self.client.get_item(
            TableName=self.vaults_table,
            Key={"vaultId": {"S": vault_id}},
            ConsistentRead=True,
        )
        item = res.get("Item")
        return deserialize(item) if item else None

    def batch_get_vaults(self, vault_ids: Iterable[str]) -> list[dict]:
        ids = list(dict.fromkeys(vault_ids))
        found: list[dict] = []
        for start in range(0, len(ids), BATCH_GET_LIMIT):
            request = {
                self.vaults_table: {
                    "Keys": [{"vaultId": {"S": vid}} for vid in ids[start : start + BATCH_GET_LIMIT]],
                    "ConsistentRead": True,
                }
            }
            attempt = 0
            while request:
                res = self.client.batch_get_item(RequestItems=request)
                found += [deserialize(i) for i in res.get("Responses", {}).get(self.vaults_table, [])]
                request = res.get("UnprocessedKeys") or None
                if request:
                    attempt += 1
                    if attempt >= 6:
                        raise RuntimeError("DynamoDB read retries exhausted")
                    time.sleep(min(0.05 * 2**attempt, 1.0))
        return found

    def _query_by_vault(self, table: str, vault_id: str) -> list[dict]:
        items: list[dict] = []
        kwargs = {
            "TableName": table,
            "KeyConditionExpression": "vaultId = :v",
            "ExpressionAttributeValues": {":v": {"S": vault_id}},
            "ConsistentRead": True,
        }
        while True:
            res = self.client.query(**kwargs)
            items += [deserialize(i) for i in res.get("Items", [])]
            if "LastEvaluatedKey" not in res:
                return items
            kwargs["ExclusiveStartKey"] = res["LastEvaluatedKey"]

    def list_members(self, vault_id: str) -> list[dict]:
        return self._query_by_vault(self.members_table, vault_id)

    def list_files(self, vault_id: str) -> list[dict]:
        return self._query_by_vault(self.files_table, vault_id)

    def list_events(self, vault_id: str) -> list[dict]:
        return self._query_by_vault(self.events_table, vault_id)

    def vault_ids_for_user(self, user_id: str) -> list[str]:
        """找出使用者參與（含擁有）的保管箱。

        小量展示版：分頁掃描成員表再依 userId 過濾。
        資料量變大後應在 AfterKey-Members 加上 userId 的 GSI 改用 Query。
        """
        ids: list[str] = []
        kwargs = {
            "TableName": self.members_table,
            "FilterExpression": "userId = :u",
            "ExpressionAttributeValues": {":u": {"S": user_id}},
            "ProjectionExpression": "vaultId",
        }
        while True:
            res = self.client.scan(**kwargs)
            ids += [i["vaultId"]["S"] for i in res.get("Items", [])]
            if "LastEvaluatedKey" not in res:
                return ids
            kwargs["ExclusiveStartKey"] = res["LastEvaluatedKey"]
