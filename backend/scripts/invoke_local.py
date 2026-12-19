"""在本機直接呼叫 Lambda handler，連到真正的 DynamoDB 表，以模擬身分測試。

Cognito 登入尚未接好前，用來驗收「建立者 / 受邀者 / 第三人」三個情境。
需要本機已有 AWS 憑證（aws configure 或環境變數），區域 us-east-1。

用法（在 backend/ 底下執行）：
    python scripts/invoke_local.py --user owner-sub create samples/create_vault.request.json
    python scripts/invoke_local.py --user owner-sub list
    python scripts/invoke_local.py --user member-sub get <vaultId>
    python scripts/invoke_local.py --user stranger-sub get <vaultId>
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
os.environ.setdefault("AWS_DEFAULT_REGION", "us-east-1")
# 只在這支本機腳本裡開啟模擬身分；部署到 Lambda 的環境變數不可設定這個值。
os.environ["AFTERKEY_ALLOW_MOCK_AUTH"] = "true"

from afterkey.handler import lambda_handler  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--user", required=True, help="模擬的使用者 ID（測試帳號的 sub）")
    parser.add_argument("--name", help="模擬的顯示名稱")
    sub = parser.add_subparsers(dest="cmd", required=True)
    p_create = sub.add_parser("create")
    p_create.add_argument("body", help="CreateVaultInput JSON 檔")
    sub.add_parser("list")
    p_get = sub.add_parser("get")
    p_get.add_argument("vault_id")
    args = parser.parse_args()

    headers = {"x-mock-user-id": args.user}
    if args.name:
        headers["x-mock-user-name"] = args.name

    if args.cmd == "create":
        method, path = "POST", "/vaults"
        body = Path(args.body).read_text(encoding="utf-8")
    elif args.cmd == "list":
        method, path, body = "GET", "/vaults", None
    else:
        method, path, body = "GET", f"/vaults/{args.vault_id}", None

    event = {
        "version": "2.0",
        "routeKey": "$default",
        "rawPath": path,
        "headers": headers,
        "requestContext": {"http": {"method": method, "path": path}, "stage": "$default"},
        "body": body,
        "isBase64Encoded": False,
    }
    res = lambda_handler(event, None)
    print(res["statusCode"])
    print(json.dumps(json.loads(res["body"]), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
