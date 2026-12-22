> 這是開發階段的模組紀錄，僅供版本對照。DigitalWill 的部署、權限設定與驗收以[根目錄 README](../README.md)為準。

# AfterKey Backend — 第一階段：保管箱 API

Python 3.12 + boto3，一支 Lambda 處理三條路由。資料寫入已建立好的四張 DynamoDB 表（第一階段尚未使用 S3）。

| 路由 | 成功回應 | 規則 |
|---|---|---|
| `POST /vaults` | `201` 完整 `Vault` | 收 `CreateVaultInput`。`seal=false` 存 `DRAFT`，`true` 存 `LOCKED`。擁有者取自 JWT 的 `sub`，自動成為成員。ID、時間、事件由後端產生。目前 `files` 只接受 `[]`。 |
| `GET /vaults` | `200` `Vault[]` | 只回本人建立或受邀的保管箱，`createdAt` 新到舊。 |
| `GET /vaults/{id}` | `200` 完整 `Vault` | 含 `members`、`files`、`events`。非擁有者也非成員回 `403`。 |

錯誤一律為 `{"message": "原因"}`：`400` 格式錯誤、`401` 未登入、`403` 無權限、`404` 找不到、`409` 狀態衝突（第二階段使用）、`500` 伺服器錯誤（不回傳內部細節）。

## 目錄

```
backend/
├─ src/afterkey/
│  ├─ handler.py      # Lambda 進入點與路由
│  ├─ service.py      # 建立 / 列出 / 查詢、組出前端 Vault 格式
│  ├─ repository.py   # DynamoDB（交易寫入、查詢、掃描成員表）
│  ├─ validation.py   # CreateVaultInput 驗證
│  ├─ auth.py         # 從 JWT claims 取得 sub；本機可開模擬身分
│  └─ http.py         # 回應格式與錯誤
├─ tests/             # pytest（用 moto 模擬 DynamoDB，不會碰到真的 AWS）
├─ samples/           # 測試請求與實際回應
└─ scripts/invoke_local.py  # 以模擬身分呼叫真實 DynamoDB
```

## 本機測試

```powershell
cd backend
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements-dev.txt
.venv\Scripts\python -m pytest -q
```

## 部署資訊（給 D）

- Runtime：Python 3.12；Handler：`afterkey.handler.lambda_handler`
- 打包：把 `backend/src/` 底下的 `afterkey/` 資料夾壓成 zip（zip 根目錄就是 `afterkey/`）。Lambda 內建 boto3，不用額外套件。
- API Gateway：HTTP API（payload 2.0），三條路由都接同一支 Lambda，並掛 Cognito JWT authorizer。`GET /vaults/{id}` 的路徑參數名稱請用 `id`。
- CORS：由 API Gateway 設定，允許來源 `https://ztpxxvqhe8.execute-api.us-east-1.amazonaws.com`、方法 `GET, POST, OPTIONS`、標頭 `Authorization, Content-Type`。
- 環境變數（皆可省略，預設即為現有表名）：`VAULTS_TABLE=AfterKey-Vaults`、`MEMBERS_TABLE=AfterKey-Members`、`FILES_TABLE=AfterKey-Files`、`EVENTS_TABLE=AfterKey-Events`。
- **不要**在 Lambda 設定 `AFTERKEY_ALLOW_MOCK_AUTH`，否則任何人都能用標頭冒充身分。
- IAM 權限（四張表的 ARN）：`dynamodb:GetItem`、`dynamodb:PutItem`、`dynamodb:Query`、`dynamodb:Scan`、`dynamodb:BatchGetItem`（交易寫入需要對應表的 `PutItem`；另需 `AWSLambdaBasicExecutionRole` 寫 CloudWatch Logs）。

## 資料表寫法

| 表 | 鍵 | 內容 |
|---|---|---|
| AfterKey-Vaults | `vaultId` | `ownerId, title, description, status, rules(Map), createdAt, updatedAt, unlockedAt, lastCheckInAt` |
| AfterKey-Members | `vaultId` + `userId` | `name, canApprove, isRecipient, approved, approvedAt, position, joinedAt`；擁有者也有一筆 |
| AfterKey-Files | `vaultId` + `fileId` | 第三階段才寫入；讀取時輸出 `fileId, fileName, fileSize, uploadedAt` |
| AfterKey-Events | `vaultId` + `eventId` | `eventType, userId, timestamp, description`；`eventId` = `時間#序號#亂數`，依時間排序 |

建立保管箱時，保管箱、成員、事件用一個 `TransactWriteItems` 寫入，不會留下半套資料。
`GET /vaults` 目前分頁掃描成員表再依 `userId` 過濾（小量展示足夠）；資料變多時在 Members 表加 `userId` GSI 改成 Query。

## 身分

- 正式：只信任 API Gateway JWT authorizer 放在 `requestContext.authorizer.jwt.claims` 的 `sub`；顯示名稱取 `name` → `email` → `cognito:username`（Access token 沒有 name/email 時會退回 sub）。請求內容裡的 `ownerId`、`vaultId`、`status` 等欄位一律忽略。
- 本機：設 `AFTERKEY_ALLOW_MOCK_AUTH=true` 後才接受 `X-Mock-User-Id` / `X-Mock-User-Name` 標頭；JWT 存在時仍以 JWT 為準。
- 受邀成員的 `name` 暫時等於 `userId`，第二階段接上 `GET /users` 後再補真正名稱。

## 測試請求及回應

請求：[samples/create_vault.request.json](samples/create_vault.request.json)（把 `member-sub` 換成第二個測試帳號的 sub）
回應：[samples/create_vault.response.json](samples/create_vault.response.json)（以 moto 實際執行取得）

| 情境 | 結果 |
|---|---|
| 建立者 `POST /vaults` | `201`，`status: DRAFT`，成員含建立者，事件 `CREATED`、`MEMBERS_INVITED` |
| 建立者重新 `GET /vaults/{id}` | `200`，與建立時回傳的內容相同 |
| 受邀者 `GET /vaults` | `200`，列表含該保管箱 |
| 第三人 `GET /vaults` | `200`，`[]` |
| 第三人 `GET /vaults/{id}` | `403`，`{"message":"你沒有權限查看這個保管箱"}` |
| 不存在的 ID | `404`，`{"message":"找不到這個保管箱"}` |
| 未帶 token | `401`，`{"message":"未登入"}` |
| `files` 非空 | `400`，`{"message":"目前尚未開放檔案上傳，files 必須是空陣列"}` |

### 用真實 DynamoDB 驗收（Cognito 接好前）

```powershell
cd backend
.venv\Scripts\python scripts\invoke_local.py --user <建立者sub> --name 林小安 create samples\create_vault.request.json
.venv\Scripts\python scripts\invoke_local.py --user <建立者sub> get <vaultId>
.venv\Scripts\python scripts\invoke_local.py --user <受邀者sub> list
.venv\Scripts\python scripts\invoke_local.py --user <第三人sub> list
.venv\Scripts\python scripts\invoke_local.py --user <第三人sub> get <vaultId>
```

## 前端串接（給 A）

- 每個請求帶 `Authorization: Bearer <Cognito token>`、`Content-Type: application/json`。
- `listVaults` / `getVault` / `createVault` 的回傳型別不變，可直接替換 `frontend/src/services/api.ts` 對應函式的內容。
- 錯誤時讀回應的 `message` 顯示給使用者。
- 草稿只檢查名稱與格式；`seal=true` 時後端另外檢查：條件不可為空、至少一位接收者、`APPROVAL.required` 不超過有同意權的成員數（與前端檢查一致）。
- 後端不做模擬時間與自動解鎖判定；`UNLOCKED` 由 D 的排程處理。
