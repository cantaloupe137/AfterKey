# AfterKey 前端（組員 A）

React + TypeScript + Vite + Tailwind CSS。目前全部使用**假資料**，不需要 AWS 帳號或金鑰。

## 啟動

```bash
cd frontend
npm install
npm run dev      # http://localhost:5173
npm run build    # 型別檢查 + 打包
```

## 頁面

| 路徑 | 功能 |
| --- | --- |
| `/` | 儀表板：統計、保管箱列表、解鎖進度 |
| `/vaults/new` | 建立保管箱：基本資料、檔案、成員與權限、解鎖條件編輯器 |
| `/vaults/:id` | 詳細頁：倒數、條件清單、同意進度、成員授權、檔案、活動紀錄 |
| `/inbox` | 收件匣：已解鎖、可下載的保管箱 |

## 展示用工具

- 右上角下拉選單：切換 A/B/C/D，方便示範「不同成員各自同意」。
- 右下角「模擬時間」：快轉時間並立即重新判定，示範日期到達與長時間未確認。
- 假資料存在瀏覽器 localStorage，可在控制台按「重設假資料」還原。

## 目錄

```
src/
├── components/   共用元件（倒數、進度條、條件編輯器…）
├── pages/        頁面
├── services/     api.ts = 假資料 API；useApi.ts = 載入資料的 hook
├── types/        資料型別（對應 DynamoDB 四張表）
├── mocks/        初始假資料
└── lib/rules.ts  條件判定（前端顯示用，鏡像 rule_engine）
```

## 串接後端時

1. 只需要改 `src/services/api.ts`：每個函式對應一支 REST API（註解有標示路徑），把假資料邏輯換成 `fetch` 即可，頁面不用動。
2. 加入 Cognito 登入後，用真正的使用者取代 `me()`，並移除右上角的使用者切換。
3. 檔案上傳改為 `POST /vaults/{id}/upload` 取得預先簽署網址後直接上傳 S3；下載同理。
4. 解鎖與否一律以後端為準。`lib/rules.ts` 只用來顯示進度，條件格式需與 `rule_engine`（組員 C）一致：

```json
{ "operator": "AND", "conditions": [
  { "type": "DATE", "value": "2028-06-15T00:00:00+08:00" },
  { "type": "APPROVAL", "required": 3 }
] }
```

`INACTIVITY` 條件目前定義為 `{ "type": "INACTIVITY", "days": 90 }`（擁有者超過 N 天未 check-in），若 C 的格式不同請以 C 為準並調整 `types/index.ts`。
