# AfterKey

條件式雲端數位保管箱

## Technologies

- React + TypeScript
- Python
- AWS Lambda
- Amazon API Gateway
- Amazon DynamoDB
- Amazon S3
- Amazon Cognito
- Amazon SQS
- Amazon SNS
- Amazon EventBridge

## 課堂展示版

[網站](https://ztpxxvqhe8.execute-api.us-east-1.amazonaws.com/) · [部署和驗收](infrastructure/D-README.md)

使用課堂帳號登入。建立者選取接收者、同意者與條件，選擇先存草稿或立即封存。草稿可編輯名稱、描述、條件及追加附件。名稱、描述和活動紀錄對成員可見。每份附件上限 25 MiB，請只使用合成測試檔案。S3 使用 5 分鐘簽署上傳、90 秒下載，下載限解鎖後的建立者與指定接收者。已簽署網址勿轉傳。取消不會刪除已存檔案。

通知設定由各帳號自行訂閱並確認測試信箱。首次提醒及第二次提醒都只針對未簽到條件，簽到後重算。排程每分鐘檢查，頁面每 30 秒刷新。多位使用者請用不同裝置或獨立瀏覽器設定檔。測試時用一人同意、另一人接收，第三位非成員應無法查看。

### 開發

- 前端在 frontend 執行 npm ci 及 npm run build。更新時將 dist 和 infrastructure/deploy_frontend.py 同步至部署目錄，執行 python infrastructure/deploy_frontend.py。API CORS 限部署網站。
- Python 3.12 在根目錄執行 python -X utf8 -m pip install -r backend/requirements-dev.txt，再執行 python -m pytest -q backend/tests infrastructure 和 python infrastructure/benchmark.py。
- 生效的 JWT 路由請見 infrastructure/deploy_d.py。附件 API 為 POST /vaults/{id}/upload、POST /vaults/{id}/files/confirm 與 GET /vaults/{id}/files/{fileId}。簽到是 POST /vaults/{id}/check-in。早期分工文件及各模組 README 描述初版，以目前程式為準。
- 這是示範環境，並未提供端對端加密。失敗上傳可能留下未登記的物件。需要由管理員處理遺失密碼及過期的首次密碼，勿將密碼放入版本庫。
