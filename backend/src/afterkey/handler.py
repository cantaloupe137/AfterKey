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
from .invitations import invite
from .avatar import avatar
from .lifecycle import list_trash, transition
from .actions import change, directory, mark_read
from .storage import attachment, notification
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
        if template == "/vaults/{id}/invite" and method == "POST":
            response = json_response(200, invite(service.repo, get_caller(event), params["id"], parse_json_body(event), event))
            response["headers"]["Cache-Control"] = "private, no-store"
            return response
        if template == "/vaults/profile/avatar" and method in ("GET", "POST"):
            result = avatar(get_caller(event).user_id, method,
                            parse_json_body(event) if method == "POST" else None)
            response = json_response(200, result)
            response["headers"]["Cache-Control"] = "private, no-store"
            return response
        if method == "POST" and template in {
            "/vaults/{id}/trash", "/vaults/{id}/restore", "/vaults/{id}/purge", "/vaults/{id}/reopen"
        }:
            return json_response(200, transition(service.repo, get_caller(event), params["id"],
                                                 template.split("/")[-1], parse_json_body(event)))
        if method == "POST" and template == "/vaults/{id}/edit":
            return json_response(200,change(service,get_caller(event),params["id"],"edit",parse_json_body(event)))

        if method == "POST" and template == "/vaults/notifications/read":
            return json_response(200, mark_read(service.repo, get_caller(event), parse_json_body(event)))
        if template == "/vaults/notifications" and method in ("GET","POST"):
            return json_response(200, notification(get_caller(event).user_id,
                                 parse_json_body(event) if method == "POST" else None))
        if template == "/vaults/{id}/files/{fileId}" and method == "GET":
            return json_response(200, attachment(service,get_caller(event),params["id"],"get",None,params["fileId"]))
        if template in ("/vaults/{id}/upload","/vaults/{id}/files/confirm") and method == "POST":
            return json_response(200, attachment(service,get_caller(event),params["id"],
                                 template.split("/")[-1],parse_json_body(event)))

        if method == "GET" and template == "/users":
            return json_response(200, directory(get_caller(event).user_id, service.repo))
        if method == "POST" and template in {
            "/vaults/{id}/receive", "/vaults/{id}/seal", "/vaults/{id}/approve", "/vaults/{id}/check-in", "/vaults/{id}/cancel"
        }:
            return json_response(200, change(service, get_caller(event), params["id"], template.split("/")[-1],
                                             parse_json_body(event) if event.get("body") else {}))

        if template == "/vaults" and method == "POST":
            caller = get_caller(event)
            return json_response(201, service.create_vault(caller, parse_json_body(event)))
        if template == "/vaults" and method == "GET":
            caller = get_caller(event)
            if (event.get("queryStringParameters") or {}).get("trash") == "1":
                return json_response(200, list_trash(service.repo, caller))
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
