"""從 API Gateway 事件取得操作者身分。

正式環境：API Gateway 的 Cognito JWT authorizer 驗證 token 後，
把 claims 放在 requestContext.authorizer.jwt.claims，後端只信任其中的 sub。

本機測試：設定環境變數 AFTERKEY_ALLOW_MOCK_AUTH=true 時，
才接受 X-Mock-User-Id / X-Mock-User-Name 標頭作為模擬身分。部署到 AWS 時不可開啟。
"""

from __future__ import annotations

import os
from dataclasses import dataclass

from .http import ApiError

MOCK_AUTH_ENV = "AFTERKEY_ALLOW_MOCK_AUTH"


@dataclass(frozen=True)
class Caller:
    user_id: str
    name: str


def _claims(event: dict) -> dict | None:
    authorizer = (event.get("requestContext") or {}).get("authorizer") or {}
    # HTTP API（payload 2.0）的 JWT authorizer
    jwt = authorizer.get("jwt") or {}
    if isinstance(jwt.get("claims"), dict):
        return jwt["claims"]
    # REST API 的 Cognito User Pool authorizer
    if isinstance(authorizer.get("claims"), dict):
        return authorizer["claims"]
    return None


def mock_auth_enabled() -> bool:
    return os.environ.get(MOCK_AUTH_ENV, "").strip().lower() == "true"


def get_caller(event: dict) -> Caller:
    claims = _claims(event)
    if claims and claims.get("sub"):
        sub = str(claims["sub"])
        name = claims.get("name") or claims.get("email") or claims.get("cognito:username") or claims.get("username") or sub
        return Caller(user_id=sub, name=str(name))

    if mock_auth_enabled():
        headers = {str(k).lower(): v for k, v in (event.get("headers") or {}).items()}
        user_id = (headers.get("x-mock-user-id") or "").strip()
        if user_id:
            name = (headers.get("x-mock-user-name") or "").strip() or user_id
            return Caller(user_id=user_id, name=name)

    raise ApiError(401, "未登入")
