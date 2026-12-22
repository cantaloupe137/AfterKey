# DigitalWill｜數位遺產與資料生命週期管理系統

雲端運算期末專題。建立者將測試檔案放進保管箱，設定日期、同意人數或未簽到天數。條件成立後，系統在雲端再次確認權限與狀態，讓建立者與指定接收者下載。未簽到只是交付條件，不能證明死亡或繼承資格。

[課堂網站](https://ztpxxvqhe8.execute-api.us-east-1.amazonaws.com/) · [架構圖](docs/architecture.svg) · [操作與回收桶](docs/vault-lifecycle.md) · [來源與版本演進](docs/references.md) · [期末簡報提綱](docs/presentation-outline.md)

網站使用 DigitalWill，Git 儲存庫、Python 套件、AWS 資源與瀏覽器儲存鍵保留原名 AfterKey。以下以 **Bash（WSL 或 Linux）** 為例。本機從解壓後含本檔的根目錄執行，切換至 EC2 後在部署目錄執行。展示只用合成檔案，系統沒有端對端加密。

![DigitalWill 雲端架構](docs/architecture.svg)

## 1. 環境與專案目錄

| 路徑 | 工作 |
|---|---|
| `frontend/` | React、TypeScript、Vite、Tailwind CSS，登入、保管箱、收件匣與通知 |
| `backend/src/afterkey/` | Lambda HTTP API、授權、資料存取、短效網址與回收桶 |
| `rule_engine/evaluator.py` | 交付條件判定與未簽到提醒 |
| `infrastructure/` | 部署、排程、佇列交付、整合測試及本機基準測試 |
| `backend/tests/` | pytest 與 Moto 的模擬 AWS 測試 |

本機準備 Python 3.12、可建立 venv 的 Python、Node.js 22.12 以上與 npm。部署端另需 AWS CLI v2、可使用的 AWS 身分、`us-east-1` 區域和 `LabRole`。本組在 Amazon Linux EC2 上以執行個體角色取得臨時權限。EC2 只執行部署和測試，網站及背景作業由 Lambda 執行。

## 2. 本機建置及離線驗證

```bash
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r backend/requirements-dev.txt
python -m pytest -q backend/tests infrastructure
python infrastructure/benchmark.py
npm --prefix frontend ci
npm --prefix frontend run build
test -s frontend/dist/index.html
```

目前版本預期 51 項測試通過。`benchmark.py` 只量測 Python 判定，不含 AWS 或網路。根目錄 `requirements.txt` 是早期環境清單，本機測試請用上述包含 Moto 的檔案。
`npm --prefix frontend run dev` 可檢視本機介面。正式 API 和 S3 的 CORS 只允許已部署的網站，完整流程請用部署後的 HTTPS 網址測試。

## 3. 選擇部署環境

- **原本 Learner Lab 更新**　啟動 Lab。使用已有專案資源的帳號，執行第 3、4 節的檢查，再到第 5 節更新。若只改前端，建置後只執行前端部署指令。
- **從空白環境建立**　需獲授權使用目標帳號。第 4 節先建立四張表和私有儲存桶，第 5 節再完成網址與 Cognito 設定。腳本內的帳號檢查、區域、角色及網址不會自動切換。請使用獨立副本修改設定，勿覆蓋他組資源。

若本機具備 AWS 權限，可在同一個已啟用的 venv 完成後續流程。若使用 EC2，可從 **WSL 專案根目錄** 將建置結果與程式傳至獨立暫存目錄，不需上傳整個環境。請將主機位址換成 EC2 目前的公開 IPv4，並核對 SSH 主機指紋。安全群組的 TCP 22 僅限管理者來源 IP。

```bash
HOST=ec2-user@YOUR_EC2_PUBLIC_IPV4
KEY="$HOME/.ssh/labsuser.pem"
chmod 400 "$KEY"
STAGE="digitalwill-$(date +%Y%m%d-%H%M%S)"
tar -cf - frontend/dist rule_engine/evaluator.py backend/src/afterkey/*.py infrastructure/*.py \
  | ssh -i "$KEY" "$HOST" "mkdir '$STAGE' && cd '$STAGE' && tar -xf -"
echo "$STAGE"
ssh -i "$KEY" "$HOST"
```

登入 EC2 後，進入上一步印出的目錄。若有既有部署用 venv，可直接啟用。只有部署腳本需要 boto3，EC2 不必重建前端。

```bash
cd ~/digitalwill-YYYYMMDD-HHMMSS
python3 -m venv .venv
source .venv/bin/activate
python -m pip install boto3
```

在部署端確認下列輸出。若出現 NoCredentials 或 InvalidClientTokenId，先確認 Lab 狀態、EC2 執行個體角色或臨時憑證。不要將 AWS 金鑰、SSH 私鑰、密碼或 Token 寫進程式碼。

```bash
export AWS_DEFAULT_REGION=us-east-1
export AWS_PAGER=""
aws sts get-caller-identity
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
BUCKET="afterkey-files-$ACCOUNT"
```

確認 `ACCOUNT` 與 `infrastructure/deploy_d.py` 的帳號檢查相同。若是新的 Lab，僅在確認帳號後將檢查值改為該帳號，保留防誤部署檢查。部署身分需能管理專案 Lambda、API Gateway、Cognito、EventBridge、SQS、SNS、S3、DynamoDB，並可將 LabRole 傳給 Lambda。Lambda 角色需具備對應資料、佇列、通知和日誌權限。

## 4. 資料表與儲存桶

`deploy_d.py` 不會建立這些資源。**已有資料表和桶請略過建立命令**。以下僅在全新帳號執行，若部分資源已存在，只建立缺少的部分。所有主鍵均為字串。

```bash
aws dynamodb create-table --table-name AfterKey-Vaults --billing-mode PAY_PER_REQUEST \
  --attribute-definitions AttributeName=vaultId,AttributeType=S \
  --key-schema AttributeName=vaultId,KeyType=HASH
for pair in Members:userId Files:fileId Events:eventId; do
  table="AfterKey-${pair%:*}"
  sk="${pair#*:}"
  aws dynamodb create-table --table-name "$table" --billing-mode PAY_PER_REQUEST \
    --attribute-definitions AttributeName=vaultId,AttributeType=S "AttributeName=$sk,AttributeType=S" \
    --key-schema AttributeName=vaultId,KeyType=HASH "AttributeName=$sk,KeyType=RANGE"
done
aws s3api create-bucket --bucket "$BUCKET" --region us-east-1
aws s3api put-public-access-block --bucket "$BUCKET" \
  --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
```

新舊環境都要確認表已就緒，主鍵依序為 `vaultId`、`vaultId + userId`、`vaultId + fileId`、`vaultId + eventId`。S3 的四項公開存取封鎖應均為 true。

```bash
for table in AfterKey-Vaults AfterKey-Members AfterKey-Files AfterKey-Events; do
  aws dynamodb wait table-exists --table-name "$table"
  aws dynamodb describe-table --table-name "$table" --query 'Table.[TableStatus,KeySchema]'
done
aws s3api head-bucket --bucket "$BUCKET"
aws s3api get-public-access-block --bucket "$BUCKET"
```

## 5. 部署前端、API 與背景作業

### 5.1 原本的課堂環境

確認前端已建置、檔案已同步、目標帳號和網址相符。下列指令會更新同名 Lambda 且啟用每分鐘排程，可能處理既有保管箱。

```bash
python infrastructure/deploy_d.py
python infrastructure/deploy_frontend.py
```

第一支腳本部署 API、Cognito、S3 CORS、兩支背景 Lambda、EventBridge、SQS、死信佇列及 SNS。第二支打包 `frontend/dist`，由另一組 API Gateway 和 Lambda 提供網頁。預期看到 `Schedule ready`、`API ready` 和網站網址。

單獨更新後端使用 `python infrastructure/deploy_d.py api`，單獨更新背景作業使用 `python infrastructure/deploy_d.py workers`。單獨更新前端只需重新建置、同步並執行 `python infrastructure/deploy_frontend.py`。

### 5.2 全新 Lab 的首次部署順序

1. 先在獨立原始碼副本把 `frontend/src/services/api.ts` 的 `base`、`client` 改為暫時不可用的值（例如 `https://example.invalid`、`pending`），重新建置並同步。執行 `python infrastructure/deploy_frontend.py` 取得新網站網址。這時不要登入。
2. 將新網站網址（不含尾端斜線）寫入 `infrastructure/deploy_d.py` 的 `origin`，以及 `infrastructure/pipeline.py` 的 `notify` 寄信連結。核對帳號後同步修改，再執行 `python infrastructure/deploy_d.py`。記下輸出的 Pool、Client 與後端 API 網址。
3. 根據下表修改本機原始碼。再次執行 `npm --prefix frontend run build`，同步更新的前端、腳本與測試程式，執行 `python infrastructure/deploy_frontend.py`。開啟該網站驗證。若已存在同名 API，請另行確認 API Gateway 的 CORS 來源與新網站完全相同，腳本只在新建 API 時設定其 CORS。

| 檔案 | 必須對應的設定 |
|---|---|
| `frontend/src/services/api.ts` | `base` 為後端 HTTPS 根網址，`client` 為 Cognito 公開 App Client ID |
| `infrastructure/verify_d.py` | `url` 為後端根網址加 `/vaults`，`pool`、`app` 對應輸出的 Pool ID、Client ID |
| `infrastructure/team_setup.py` | 如需建立四個課堂帳號，先修改 `pool` |
| `infrastructure/deploy_d.py` | 帳號檢查、`origin`、LabRole 與 S3 桶名稱須與實際環境一致 |
| `infrastructure/pipeline.py` | 個人通知內的網站連結 |

本指南維持 `us-east-1`。若部署端與本機不同，請以同一份已修改的來源同步，避免下一次部署復原成舊設定。

## 6. 登入及驗收

Cognito 使用管理員建帳模式。既有帳號可直接登入。新部署可在 Cognito 的 `AfterKey-Users` 使用者集區建立測試帳號，或執行以下命令。腳本只建立缺少的 `afterkey-a` 至 `afterkey-d`，不會重設既有密碼。輸出含臨時密碼，請在儲存庫外的受保護位置保管，首次登入時更換，勿提交或放進簡報。

```bash
umask 077
CREDENTIALS=$(mktemp "$HOME/digitalwill-users.XXXXXX")
python infrastructure/team_setup.py > "$CREDENTIALS"
echo "$CREDENTIALS"
```

以下確認排程為 ENABLED、SQS 觸發器為 Enabled，若只有排程啟用但觸發器停用，任務會累積而無法交付。確認是本組觸發器且可處理待交付資料後，才在 Lambda 主控台重新啟用。

```bash
aws events describe-rule --name AfterKey-CheckSchedule --query '[State,ScheduleExpression]'
aws lambda list-event-source-mappings --function-name AfterKey-DeliverVault \
  --query 'EventSourceMappings[].[EventSourceArn,State,LastProcessingResult]'
aws logs tail /aws/lambda/AfterKey-CheckConditions --since 10m
aws logs tail /aws/lambda/AfterKey-DeliverVault --since 10m
```

**雲端整合測試**會寫入真實 AWS 資源。僅在專用展示環境、共用主題 `AfterKey-Notifications` 沒有訂閱者時執行。測試會建立三個臨時使用者、合成附件及測試保管箱，驗證未登入 401、非成員 403、排程交付、下載內容、帳號已讀隔離、重播、回收桶與清除。完成後清理測試帳號及內容，短期刪除標記由排程收尾。中途停止請核對是否有殘留測試資源。

```bash
python -u infrastructure/verify_d.py
```

**人工驗收**可用四個獨立瀏覽器設定檔。A 建立保管箱，B 僅有同意權，C 僅為接收者，D 不加入。將條件設為日期已到且至少一人同意。B 同意後等待雲端完成，C 可下載、B 仍不能下載、D 不可查看。A 與 C 的通知已讀狀態互相獨立。為測試信箱啟用 SNS 通知時，須先在信箱確認訂閱。

## 7. 限制與排查

- 條件達成與解鎖時間不同。EventBridge 每分鐘檢查，頁面一般每 30 秒更新，等待解鎖的詳細頁約每 5 秒再查。若延遲過久，依序查排程、檢查函式日誌、SQS、觸發器、交付函式和 `AfterKey-DeliveryDLQ`。
- API 拒絕存取時先檢查 Cognito Client ID、JWT、成員角色與保管箱狀態。部署環境不可開啟 `AFTERKEY_ALLOW_MOCK_AUTH`。附件傳輸失敗時核對 S3 CORS、網址時效和檔案大小。每檔最多 25 MiB，上傳連結 5 分鐘、下載 90 秒，請勿轉傳。
- 退回草稿會重置同意。移至回收桶後可還原 30 天，到期或永久刪除由排程清理。已下載的副本不能收回，已簽發的連結可能在到期前仍可用。排程停用期間清理會延後。
- 本版定期掃描資料表，適用小量課堂展示。事件重播會再次檢查狀態，但通知發送成功後若寫回失敗，仍可能收到重複 Email。S3 已上傳而尚未登記的物件也可能殘留。
- [AWS CLI 建表](https://docs.aws.amazon.com/cli/latest/reference/dynamodb/create-table.html) · [建立儲存桶](https://docs.aws.amazon.com/cli/latest/reference/s3api/create-bucket.html) · [封鎖公開存取](https://docs.aws.amazon.com/cli/latest/reference/s3api/put-public-access-block.html) · [檢查觸發器](https://docs.aws.amazon.com/cli/latest/reference/lambda/list-event-source-mappings.html) · [建立使用者](https://docs.aws.amazon.com/cli/latest/reference/cognito-idp/admin-create-user.html)
