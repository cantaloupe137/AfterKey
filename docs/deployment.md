[返回 DigitalWill 首頁](../README.md)

# AWS 部署詳解

請先完成 [README](../README.md) 的本機建置。下列指令使用 Bash，在專案根目錄或 EC2 暫存目錄執行。

## 1. 選擇部署主機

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

若使用 EC2，每次修改本機設定或重新建置後，請重新同步至新目錄，並在新目錄啟用部署環境。

## 2. 確認帳號與權限

在部署端確認下列輸出。若出現 NoCredentials 或 InvalidClientTokenId，先確認 Lab 狀態、EC2 執行個體角色或臨時憑證。不要將 AWS 金鑰、SSH 私鑰、密碼或 Token 寫進程式碼。

```bash
export AWS_DEFAULT_REGION=us-east-1
export AWS_PAGER=""
aws sts get-caller-identity
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
BUCKET="afterkey-files-$ACCOUNT"
```

確認 `ACCOUNT` 與 `infrastructure/deploy_d.py` 的帳號檢查相同。若是新的 Lab，僅在確認帳號後將檢查值改為該帳號，保留防誤部署檢查。部署身分需能管理專案 Lambda、API Gateway、Cognito、EventBridge、SQS、SNS、S3、DynamoDB，並可將 LabRole 傳給 Lambda。Lambda 角色需具備對應資料、佇列、通知和日誌權限。

寄信功能沿用後端的 Lambda 角色，需具備 sns:ListSubscriptions、sns:ListSubscriptionsByTopic 與指定個人主題的 sns:Publish 權限。更換部署環境時請同步修改 backend/src/afterkey/invite_mail.py 的 SITE 與 PERSONAL，並將個人主題限制在本組帳號。註冊驗證和 SNS 訂閱各自獨立。

## 3. 建立與檢查儲存資源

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

## 4. 更新既有環境

確認前端已建置、檔案已同步、目標帳號和網址相符。下列指令會更新同名 Lambda 且啟用每分鐘排程，可能處理既有保管箱。

```bash
python infrastructure/deploy_d.py
python infrastructure/deploy_frontend.py
```

第一支腳本部署 API、Cognito、S3 CORS、兩支背景 Lambda、EventBridge、SQS、死信佇列及 SNS。第二支打包 `frontend/dist`，由另一組 API Gateway 和 Lambda 提供網頁。預期看到 `Schedule ready`、`API ready` 和網站網址。

單獨更新後端使用 `python infrastructure/deploy_d.py api`，單獨更新背景作業使用 `python infrastructure/deploy_d.py workers`。單獨更新前端只需重新建置、同步並執行 `python infrastructure/deploy_frontend.py`。

新版本需要同步部署兩個背景 Lambda、後端以及前端。使用上方部署指令建立受 JWT 保護的 `POST /vaults/{id}/receive` 路由，無須另建資料表。排程停用期間，提醒、備援、交付及清理會延後。

## 5. 全新 Lab 首次部署

1. 先在獨立原始碼副本把 `frontend/src/services/api.ts` 的 `base`、`client` 及 `frontend/src/services/accounts.ts` 的 `client` 改為暫時不可用的值（例如 `https://example.invalid`、`pending`），重新建置並同步。執行 `python infrastructure/deploy_frontend.py` 取得新網站網址。這時不要登入。
2. 將新網站網址（不含尾端斜線）寫入 `infrastructure/deploy_d.py` 的 `origin`，以及 `infrastructure/pipeline.py` 的 `notify` 寄信連結。將 `backend/src/afterkey/invite_mail.py` 的 `SITE` 指向新網站（含尾端斜線），並更新 `PERSONAL` 的帳號。核對帳號後同步修改，再執行 `python infrastructure/deploy_d.py`。記下輸出的 Pool、Client 與後端 API 網址。
3. 根據下表修改本機原始碼。再次執行 `npm --prefix frontend run build`，同步更新的前端、腳本與測試程式，執行 `python infrastructure/deploy_frontend.py`。開啟該網站驗證。若已存在同名 API，請另行確認 API Gateway 的 CORS 來源與新網站完全相同，腳本只在新建 API 時設定其 CORS。

| 檔案 | 必須對應的設定 |
|---|---|
| `frontend/src/services/api.ts` | `base` 為後端 HTTPS 根網址，`client` 為 Cognito 公開 App Client ID |
| `frontend/src/services/accounts.ts` | `client` 使用同一個 App Client ID |
| `infrastructure/verify_d.py` | `url` 為後端根網址加 `/vaults`，`pool`、`app` 對應輸出的 Pool ID、Client ID |
| `infrastructure/team_setup.py` | 如需建立四個課堂帳號，先修改 `pool` |
| `infrastructure/deploy_d.py` | 帳號檢查、`origin`、LabRole 與 S3 桶名稱須與實際環境一致 |
| `infrastructure/pipeline.py` | 個人通知內的網站連結 |

本指南維持 `us-east-1`。若部署端與本機不同，請以同一份已修改的來源同步，避免下一次部署復原成舊設定。

## 6. 開放註冊與驗收

新集區預設只允許管理員建帳。若要開放信箱驗證註冊，請將下方的 `YOUR_POOL_ID` 換成部署時輸出的 Pool ID，確認集區與驗證信配額後執行。

```bash
python infrastructure/registration.py YOUR_POOL_ID
```

最後確認[排程與觸發器](troubleshooting.md)，再依[展示與驗收指南](demo.md)測試。
