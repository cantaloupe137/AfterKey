# DigitalWill 前端

React、TypeScript、Vite 和 Tailwind CSS。現行入口使用 Cognito 及 AWS API。請參閱[根目錄部署說明](../README.md)，舊的模擬程式只保留作版本對照。

## 啟動

在本目錄使用 Node.js 22.12 以上。

```bash
npm ci
npm run dev
npm run build
```

本機開發網址不在課堂 API 與 S3 的 CORS 允許清單，完整操作請在已部署的前端測試。

## 頁面

| 路徑 | 功能 |
| --- | --- |
| `/` | 儀表板：統計、保管箱列表、解鎖進度 |
| `/vaults/new` | 建立保管箱：基本資料、檔案、成員與權限、解鎖條件編輯器 |
| `/vaults/:id` | 詳細頁：倒數、條件清單、同意進度、成員授權、檔案、活動紀錄 |
| `/inbox` | 收件匣：已解鎖、可下載的保管箱 |

在儀表板可以切換隱藏項目及回收桶。右上方鈴鐺會彙整活動與個人已讀狀態，也可展開 Email 設定。

- `src/services/api.ts` 是實際串接端點，`mockApi.ts` 是早期模擬版。
- `src/lib/rules.ts` 用來顯示條件進度，解鎖由雲端規則引擎複核。
- `src/components/NotificationFeed.tsx` 共用保管箱事件及未讀資料。
