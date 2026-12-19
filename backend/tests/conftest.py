import json
import os
import sys
from pathlib import Path

import boto3
import pytest
from moto import mock_aws

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from afterkey import handler  # noqa: E402
from afterkey.repository import VaultRepository  # noqa: E402
from afterkey.service import VaultService  # noqa: E402

TABLES = {
    "AfterKey-Vaults": [("vaultId", "HASH")],
    "AfterKey-Members": [("vaultId", "HASH"), ("userId", "RANGE")],
    "AfterKey-Files": [("vaultId", "HASH"), ("fileId", "RANGE")],
    "AfterKey-Events": [("vaultId", "HASH"), ("eventId", "RANGE")],
}

OWNER = "owner-sub"
MEMBER = "member-sub"
STRANGER = "stranger-sub"


@pytest.fixture(autouse=True)
def aws_env(monkeypatch):
    # 假憑證，避免測試碰到真的 AWS。
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "testing")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "testing")
    monkeypatch.setenv("AWS_SESSION_TOKEN", "testing")
    monkeypatch.setenv("AWS_DEFAULT_REGION", "us-east-1")
    monkeypatch.delenv("AFTERKEY_ALLOW_MOCK_AUTH", raising=False)
    monkeypatch.delenv("AWS_PROFILE", raising=False)


@pytest.fixture
def dynamodb(aws_env):
    with mock_aws():
        client = boto3.client("dynamodb", region_name="us-east-1")
        for name, keys in TABLES.items():
            client.create_table(
                TableName=name,
                KeySchema=[{"AttributeName": k, "KeyType": t} for k, t in keys],
                AttributeDefinitions=[{"AttributeName": k, "AttributeType": "S"} for k, _ in keys],
                BillingMode="PAY_PER_REQUEST",
            )
        handler.set_service(VaultService(VaultRepository(client)))
        yield client
        handler.set_service(None)


def jwt_event(method, path, sub=None, body=None, name=None, route_key=None, path_params=None, headers=None):
    """組一個 API Gateway HTTP API（payload 2.0）事件；sub 代表 Cognito JWT authorizer 驗證後的身分。"""
    request_context = {"http": {"method": method, "path": path}, "stage": "$default"}
    if sub is not None:
        claims = {"sub": sub}
        if name:
            claims["name"] = name
        request_context["authorizer"] = {"jwt": {"claims": claims, "scopes": None}}
    event = {
        "version": "2.0",
        "routeKey": route_key or "$default",
        "rawPath": path,
        "headers": headers or {},
        "requestContext": request_context,
        "isBase64Encoded": False,
    }
    if path_params:
        event["pathParameters"] = path_params
    if body is not None:
        event["body"] = body if isinstance(body, str) else json.dumps(body, ensure_ascii=False)
    return event


def call(event):
    res = handler.lambda_handler(event, None)
    return res["statusCode"], json.loads(res["body"])


def sample_input(**overrides):
    data = {
        "title": "畢業紀念",
        "description": "四人專題測試",
        "members": [{"userId": MEMBER, "canApprove": True, "isRecipient": True}],
        "rules": {
            "operator": "AND",
            "conditions": [
                {"type": "DATE", "value": "2028-06-15T00:00:00+08:00"},
                {"type": "APPROVAL", "required": 1},
            ],
        },
        "files": [],
        "seal": False,
    }
    data.update(overrides)
    return data
