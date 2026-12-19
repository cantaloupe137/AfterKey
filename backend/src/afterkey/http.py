"""HTTP 回應、錯誤格式與請求內容解析。"""

from __future__ import annotations

import base64
import json
from typing import Any


class ApiError(Exception):
    """會被轉成 {"message": "..."} 回應的錯誤。

    400 格式錯誤、401 未登入、403 無權限、404 找不到、409 狀態衝突。
    """

    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def json_response(status: int, body: Any) -> dict:
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json; charset=utf-8"},
        "body": json.dumps(body, ensure_ascii=False),
    }


def error_response(status: int, message: str) -> dict:
    return json_response(status, {"message": message})


def parse_json_body(event: dict) -> Any:
    raw = event.get("body")
    if raw is None or raw == "":
        raise ApiError(400, "缺少請求內容")
    if event.get("isBase64Encoded"):
        try:
            raw = base64.b64decode(raw).decode("utf-8")
        except (ValueError, UnicodeDecodeError) as exc:
            raise ApiError(400, "請求內容無法解碼") from exc
    try:
        return json.loads(raw)
    except (TypeError, ValueError) as exc:
        raise ApiError(400, "請求內容不是有效的 JSON") from exc
