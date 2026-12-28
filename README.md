# DigitalWill｜數位遺產與資料生命週期管理系統

DigitalWill 讓建立者把檔案與私人留言放進保管箱，設定交付日期、同意人數或失聯期限。雲端排程每分鐘檢查條件，交付前再次確認成員簽到與授權，解鎖後指定接收者即可下載並確認收件。

[課堂網站](https://ztpxxvqhe8.execute-api.us-east-1.amazonaws.com/) · [操作指南](docs/user-guide.md) · [展示與驗收](docs/demo.md) · [部署詳解](docs/deployment.md) · [排錯](docs/troubleshooting.md)

> 本專題未提供端對端加密，請只使用測試資料。未簽到僅代表使用者逾期未確認，無法證明死亡或繼承資格。

## 核心功能

- **條件交付**　組合日期、多人同意與失聯條件。新保管箱的接收者與同意者（不含建立者）須在最近 30 天內簽到。
- **失聯處理**　支援緊急聯絡人、備援接收者與交付前緩衝期。
- **檔案管理**　支援拖曳多檔上傳、SHA-256 完整性檢查與短效下載網址。
- **資料生命週期**　可追蹤交付事件、設定解鎖後保存期限，移入[回收桶](docs/vault-lifecycle.md)後 30 天內可還原。

## 系統架構與目錄

![DigitalWill 雲端架構](docs/architecture.svg)

| 目錄 | 用途 |
| --- | --- |
| `frontend/` | React、TypeScript、Vite 與 Tailwind CSS 前端 |
| `backend/src/afterkey/` | Python Lambda API、成員授權、DynamoDB 與 S3 存取 |
| `rule_engine/` | 解鎖條件與失聯判定 |
| `infrastructure/` | AWS 部署、排程、佇列交付及整合測試 |
| `backend/tests/` | pytest 與 Moto 離線測試 |

網站名稱為 DigitalWill，儲存庫、Python 套件與 AWS 資源沿用 AfterKey。EC2 可用於部署，網站與排程無須 EC2 常駐。

## 1. 建置與測試

準備 Python 3.12（含 venv）、Node.js 22.12 以上及 npm。在專案根目錄依環境選一組指令。若使用 WSL，請在 Linux 內安裝 Python 和 Node.js，避免與 Windows 共用虛擬環境及 node_modules。

### Windows PowerShell

確認 `python --version` 顯示 3.12。啟用 UTF-8 可避免 pip 使用 CP950 讀取中文註解時失敗。

```powershell
$env:PYTHONUTF8 = "1"
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest -q backend/tests infrastructure
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run build
Get-Item frontend/dist/index.html | Select-Object Length
```

### Bash（WSL 或 Linux）

```bash
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r backend/requirements-dev.txt
python -m pytest -q backend/tests infrastructure
npm --prefix frontend ci
npm --prefix frontend run build
test -s frontend/dist/index.html
```

可用 `npm --prefix frontend run dev` 預覽介面。正式 API 與 S3 限制跨來源存取，完整流程請在部署後的 HTTPS 網站測試。

## 2. 確認 AWS 環境

以下部署指令使用 Bash。若在 Windows 建置，可從 WSL 將建置結果同步至 EC2，再於 EC2 部署。

啟動 Learner Lab，準備 AWS CLI v2、有效的 AWS 身分與 `LabRole`。本機已有權限可沿用上一步的虛擬環境。若透過 EC2 部署，先依[部署詳解第 1 節](docs/deployment.md)同步程式與建置結果，再於 EC2 執行後續指令。

```bash
export AWS_DEFAULT_REGION=us-east-1
export AWS_PAGER=""
aws sts get-caller-identity
```

核對目標帳號與 `infrastructure/deploy_d.py` 的帳號檢查。請勿提交金鑰、密碼或 Token，也不要在雲端啟用 `AFTERKEY_ALLOW_MOCK_AUTH`。

## 3. 部署到 AWS

依環境選擇下列其中一種流程。部署會更新同名 Lambda、啟用每分鐘排程，可能處理既有保管箱。

### 更新既有課堂環境

依[部署詳解第 3 節](docs/deployment.md)確認四張 DynamoDB 表與私有 S3 桶已就緒。核對網站、API 網址及 Cognito 設定後執行。

```bash
python infrastructure/deploy_d.py
python infrastructure/deploy_frontend.py
```

確認輸出包含 `Schedule ready`、`API ready` 與網站網址。若只更新前端，重新建置並同步後只執行第二行。

### 全新 Learner Lab

請在獨立副本依[部署詳解第 2、3、5、6 節](docs/deployment.md)操作。腳本不會自動建立資料表與儲存桶，也不會自動替換課堂網址。

1. 核對帳號與角色，建立 `AfterKey-Vaults`、`AfterKey-Members`、`AfterKey-Files`、`AfterKey-Events` 及私有桶 `afterkey-files-<帳號>`。
2. 暫時停用前端的舊 API 與 Client ID，重新建置並同步，執行 `python infrastructure/deploy_frontend.py` 取得網站網址。
3. 更新後端允許的來源、通知與邀請設定，執行 `python infrastructure/deploy_d.py`，記下 API 網址、Pool ID 與 Client ID。
4. 更新 `frontend/src/services/api.ts` 與 `accounts.ts`，重新建置並同步，再執行 `python infrastructure/deploy_frontend.py`。
5. 新集區預設由管理員建帳。若要開放自行註冊，將 `YOUR_POOL_ID` 換成新集區 ID，執行 `python infrastructure/registration.py YOUR_POOL_ID`。

## 4. 驗收交付

1. 開啟部署輸出的網站，以既有帳號登入，或在開放註冊後完成信箱驗證。
2. 建立測試保管箱，指定一位同意者及另一位接收者，設定至少一人同意後封存。
3. 兩位成員分別簽到，同意者再投票。等待排程交付，確認接收者能下載並確認收件，僅有同意權者無法下載。

若條件已滿足但仍未解鎖，請[檢查 EventBridge 排程與 SQS 觸發器](docs/troubleshooting.md)。展示模式會實際交付，操作前請閱讀[展示指南](docs/demo.md)。

[參考來源與版本演進](docs/references.md) · [期末簡報提綱](docs/presentation-outline.md)
