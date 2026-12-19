# AfterKey｜B 組員後端交接單

第一個目標是讓兩個不同帳號在不同瀏覽器看到同一個保管箱，且另一位未受邀者無法查看。先用無附件的保管箱驗證。

## 第一個 PR（feature/backend）

在 backend/ 用 Python、boto3 寫 Lambda，附 pytest、測試請求及回應。前端由 A 更換 frontend/src/services/api.ts 的模擬呼叫。D 在 us-east-1 部署獨立的 AfterKey-Backend HTTP API，提供網址，設定前端來源 https://ztpxxvqhe8.execute-api.us-east-1.amazonaws.com 的 CORS 和 Cognito JWT 驗證。保留現有 AfterKey-Frontend 網站路由。B 與 D 先約定測試帳號，登入尚未完成時，在本機測試注入模擬身分。

| 路由 | 回應與規則 |
|---|---|
| POST /vaults | 收 CreateVaultInput，回 201 完整 Vault。seal=false 存 DRAFT，true 存 LOCKED。建立者取自驗證後的 sub，自動納入成員。後端產生 ID、時間與建立事件。 |
| GET /vaults | 回 200 Vault[]，只列本人建立或參與者，最新的在前。 |
| GET /vaults/{id} | 回 200 完整 Vault，含 members、files、events。由服務端檢查存取資格。 |

用以下 JSON 測試。把 member-sub 換成第二個測試帳號的 sub。第一版只接受空 files，避免顯示沒有上傳的檔案。

```json
{
  "title": "畢業紀念",
  "description": "四人專題測試",
  "members": [{"userId":"member-sub","canApprove":true,"isRecipient":true}],
  "rules": {"operator":"AND","conditions":[{"type":"DATE","value":"2028-06-15T00:00:00+08:00"},{"type":"APPROVAL","required":1}]},
  "files": [],
  "seal": false
}
```

使用現有表 AfterKey-Vaults（vaultId）、AfterKey-Members（vaultId + userId）、AfterKey-Files（vaultId + fileId）、AfterKey-Events（vaultId + eventId）。建議交易寫入保管箱、成員和事件。小量展示可分頁掃描成員表後依本人 ID 過濾，之後再加 userId 索引。錯誤統一回 {"message":"原因"}，格式錯誤 400、未登入 401、無權限 403、找不到 404、狀態衝突 409。

驗收時提供三個測試結果。建立者重整後仍能查到同一 ID，受邀者登入後能查到，第三人查列表和直接輸入 ID 都拿不到資料。不要把 token、私鑰或帳號密碼放進 PR。

## 第二個 PR

- POST /vaults/{id}/seal、/approve、/cancel（同一路徑前綴）及 POST /check-in（body 帶 vaultId）皆回更新後完整 Vault。
- 僅擁有者可封存草稿、取消未解鎖保管箱、對 LOCKED 簽到。僅 LOCKED 且 canApprove 的成員可同意。以條件寫入避免重複計票。每次操作記錄事件。
- B 提供已授權且已同意的去重 ID、伺服器時間、lastCheckInAt 和 rules 給 C。由 D 統一處理解鎖與通知。前端只認附錄四種狀態。模擬換人和快轉時間只留在展示版。
- 與 A 協調 GET /me 和 GET /users（限可邀請的測試組員）。接上 Cognito 後不要信任前端自行指定的操作者。

## 第三個 PR

A 現在只送檔名與大小。先與 A 約定保留瀏覽器 File，建草稿後向 POST /vaults/{id}/upload 取得 fileId、uploadUrl，PUT 到私人 S3。後端確認物件存在後才登記檔案及允許封存。若使用者選擇立即封存，前端等上傳完成再呼叫 seal。

GET /vaults/{id}/files/{fileId} 僅在 UNLOCKED 且為擁有者或指定接收者時，回 fileName 和短效 downloadUrl。A 需將原本的 content 模擬下載改成使用網址。驗收要包含未解鎖和非接收者無法下載。

## 附錄｜A 現有的完整資料格式

```ts
// 資料型別。欄位名稱對應 DynamoDB 的 Vaults / VaultMembers / VaultFiles / VaultEvents，
// rules 的 JSON 格式與 rule_engine（組員 C）共用。

export type VaultStatus = 'DRAFT' | 'LOCKED' | 'UNLOCKED' | 'CANCELLED'

export interface DateCondition {
  type: 'DATE'
  value: string // ISO 8601，例如 2028-06-15T00:00:00+08:00
}
export interface ApprovalCondition {
  type: 'APPROVAL'
  required: number
}
export interface InactivityCondition {
  type: 'INACTIVITY'
  days: number // 擁有者超過幾天未確認（check-in）
}
export type LeafCondition = DateCondition | ApprovalCondition | InactivityCondition

export interface RuleGroup {
  operator: 'AND' | 'OR'
  conditions: Rule[]
}
export type Rule = RuleGroup | LeafCondition

export interface User {
  userId: string
  name: string
  email: string
}

export interface VaultMember {
  userId: string
  name: string
  canApprove: boolean
  isRecipient: boolean
  approved: boolean
  approvedAt: string | null
}

export interface VaultFile {
  fileId: string
  fileName: string
  fileSize: number
  uploadedAt: string
}

export interface VaultEvent {
  eventId: string
  eventType: string
  userId: string
  timestamp: string
  description: string
}

export interface Vault {
  vaultId: string
  ownerId: string
  title: string
  description: string
  status: VaultStatus
  rules: Rule
  createdAt: string
  unlockedAt: string | null
  lastCheckInAt: string | null
  members: VaultMember[]
  files: VaultFile[]
  events: VaultEvent[]
}

export interface CreateVaultInput {
  title: string
  description: string
  rules: Rule
  members: Array<{ userId: string; canApprove: boolean; isRecipient: boolean }>
  files: Array<{ fileName: string; fileSize: number }>
  seal: boolean // true：直接封存為 LOCKED；false：存成草稿
}
```
