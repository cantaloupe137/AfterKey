"""Lambda 進入點：一支 Lambda 處理所有保管箱路由（API Gateway HTTP API，payload 2.0）。

Handler：afterkey.handler.lambda_handler

| 路由               | 回應                  |
|--------------------|-----------------------|
| POST /vaults       | 201 Vault             |
| GET /vaults        | 200 Vault[]           |
| GET /vaults/{id}   | 200 Vault             |
"""

from __future__ import annotations

import logging
import re

from .auth import get_caller
from .http import ApiError, error_response, json_response, parse_json_body
from .repository import VaultRepository
from .service import VaultService

logger = logging.getLogger()
logger.setLevel(logging.INFO)

_service: VaultService | None = None


def get_service() -> VaultService:
    global _service
    if _service is None:
        _service = VaultService(VaultRepository())
    return _service


def set_service(service: VaultService | None) -> None:
    """測試用：換掉或清除快取的服務。"""
    global _service
    _service = service


_VAULT_PATH = re.compile(r"^/vaults/([^/]+)/?$")


def _route(event: dict) -> tuple[str, str, dict]:
    """回傳 (method, 路由樣板, 路徑參數)。同時支援 routeKey 與未設定 routeKey 的情況（例如 $default 或本機測試）。"""
    http = (event.get("requestContext") or {}).get("http") or {}
    method = (http.get("method") or event.get("httpMethod") or "").upper()
    params = dict(event.get("pathParameters") or {})
    route_key = event.get("routeKey") or ""
    if route_key and route_key != "$default":
        method, _, template = route_key.partition(" ")
        return method.upper(), template, params

    path = event.get("rawPath") or event.get("path") or ""
    # 若 API 掛在 stage 底下（例如 /prod/vaults），去掉前綴。
    stage = (event.get("requestContext") or {}).get("stage")
    if stage and stage != "$default" and path.startswith(f"/{stage}/"):
        path = path[len(stage) + 1 :]
    if path.rstrip("/") == "/vaults":
        return method, "/vaults", params
    match = _VAULT_PATH.match(path)
    if match:
        params.setdefault("id", match.group(1))
        return method, "/vaults/{id}", params
    return method, path, params


def lambda_handler(event, context=None):
    try:
        method, template, params = _route(event or {})
        service = get_service()

        if template == "/vaults" and method == "POST":
            caller = get_caller(event)
            return json_response(201, service.create_vault(caller, parse_json_body(event)))
        if template == "/vaults" and method == "GET":
            caller = get_caller(event)
            return json_response(200, service.list_vaults(caller))
        if template == "/vaults/{id}" and method == "GET":
            caller = get_caller(event)
            return json_response(200, service.get_vault(caller, params.get("id", "")))

        raise ApiError(404, "找不到這個 API")
    except ApiError as err:
        return error_response(err.status, err.message)
    except Exception:  # noqa: BLE001 - 不把內部錯誤細節回給前端
        logger.exception("Unhandled error")
        return error_response(500, "伺服器發生錯誤，請稍後再試")
