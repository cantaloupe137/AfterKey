# DigitalWill｜開發基底、引用與延伸

## 1. 可查證的開發起點

本組的 Git 歷史從 [專案目錄與依賴 d118220](https://github.com/cantaloupe137/AfterKey/commit/d118220) 開始。可直接比較的程式基底為 [AfterKey 第一版 API 36c6d66](https://github.com/cantaloupe137/AfterKey/tree/36c6d660393066b3a8fd021b2a7d46050f3c7399) 與 [前端離線模擬程式](../frontend/src/services/mockApi.ts)。前者可在 DynamoDB 建立、查詢與列出保管箱，後者以瀏覽器儲存與模擬時間展示互動。兩者都不足以完成跨帳號的真實附件交付。

| 階段 | 原有不足 | 本組延伸與可檢查的程式 |
|---|---|---|
| [整合版 670273a](https://github.com/cantaloupe137/AfterKey/commit/670273a) | 只有保管箱資料，未串成附件交付流程 | [JWT 與 API](../backend/src/afterkey/handler.py)、[附件簽署](../backend/src/afterkey/storage.py)、[條件判定](../rule_engine/evaluator.py)、[排程、佇列、交付](../infrastructure/pipeline.py) |
| [下載修正 39fea83](https://github.com/cantaloupe137/AfterKey/commit/39fea83) | 直接跳轉，失敗時缺乏回饋 | [檔案大小核對、失敗提示及備用連結](../frontend/src/components/DownloadButton.tsx) |
| [生命週期 4549ee5](https://github.com/cantaloupe137/AfterKey/commit/4549ee5) | 隱藏僅改變個人畫面，封存後不便補件 | [退回草稿、回收桶與清除](../backend/src/afterkey/lifecycle.py)、[批次拖曳](../frontend/src/components/FileDrop.tsx) |
| [通知中心 6bd49ea](https://github.com/cantaloupe137/AfterKey/commit/6bd49ea) | 需逐一開啟保管箱查看活動 | [事件彙整](../frontend/src/components/NotificationFeed.tsx)、[個人已讀狀態](../backend/src/afterkey/actions.py) |

以上為本組版本沿革。Git 紀錄未指向某一套外部遺產系統作為整體基底。比較產品與技術文件不等於複製其原始碼。若個別成員另有改寫外部程式或教材，應另外註明作者、連結、版本、採用段落和修改內容。

## 2. 使用的主要套件與開發工具

| 維護者或來源 | 套件與連結 | 在本專題的用途 |
|---|---|---|
| React 團隊與貢獻者 | [React、React DOM](https://github.com/react/react) | 保管箱元件、互動狀態與網頁渲染 |
| React Router 團隊 | [React Router](https://github.com/remix-run/react-router) | 儀表板、詳細頁、收件匣路由 |
| Microsoft | [TypeScript](https://github.com/microsoft/TypeScript) | 規則、保管箱、成員型別 |
| Vite 團隊 | [Vite](https://github.com/vitejs/vite)、[React 外掛](https://github.com/vitejs/vite-plugin-react) | 開發伺服器與正式版建置 |
| Tailwind Labs | [Tailwind CSS、Vite 外掛](https://github.com/tailwindlabs/tailwindcss) | 排版、響應式樣式，另有自訂 CSS |
| DefinitelyTyped 貢獻者 | [React 型別定義](https://github.com/DefinitelyTyped/DefinitelyTyped) | TypeScript 的 React 及 React DOM 型別 |
| AWS | [Boto3](https://github.com/boto/boto3) | Python 呼叫 AWS、產生短效網址及部署 |
| pytest-dev | [pytest](https://github.com/pytest-dev/pytest) | 執行與驗證測試案例 |
| Moto 專案 | [Moto](https://github.com/getmoto/moto) | 模擬 DynamoDB、S3，測試權限與清理 |
| OpenAI | [Codex](https://github.com/openai/codex) | 輔助程式實作、除錯、整合測試、部署及文件整理 |

前端版本依 [package.json](../frontend/package.json) 與 [package-lock.json](../frontend/package-lock.json)，Python 測試環境依 [requirements-dev.txt](../backend/requirements-dev.txt)。正式 Lambda 使用執行環境中的 Boto3。介面通知由 [Feedback.tsx](../frontend/src/components/Feedback.tsx) 實作，沒有安裝 Bootstrap 或 React Flow。

## 3. 產品比較與技術佐證

- [Google 帳戶說明｜閒置帳戶管理員](https://support.google.com/accounts/answer/3036546?hl=zh-Hant) 採帳戶閒置期限及指定對象分享。DigitalWill 可對每個保管箱分別設定簽到、同意門檻與日期。
- [Apple 支援｜遺產聯絡人](https://support.apple.com/zh-tw/102631) 說明如何指定聯絡人、分享申領密鑰及在身故後申請存取部分資料。DigitalWill 演示自行設定的條件式交付，不驗證死亡。
- AWS 文件可用來說明 [API Gateway JWT 驗證](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-jwt-authorizer.html)、[S3 預簽署網址](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html) 與 [Lambda 處理 SQS 的重複投遞風險](https://docs.aws.amazon.com/lambda/latest/dg/with-sqs.html)。
