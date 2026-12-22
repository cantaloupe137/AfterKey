> 這是開發階段的模組紀錄，僅供版本對照。DigitalWill 的部署、權限設定與驗收以[根目錄 README](../README.md)為準。

# AfterKey D 組員交接

部署在 us-east-1。前端 https://ztpxxvqhe8.execute-api.us-east-1.amazonaws.com 已串接 Cognito 與 AWS API。後端 https://p3j73gemqg.execute-api.us-east-1.amazonaws.com 為獨立 HTTP API。

## A、B、C 串接

- A 使用 Cognito User Pool `us-east-1_K9m17DZZW`，公開用戶端 ID `uc8aksio5b99hd6gt3vt5t54n`，沒有 client secret。僅管理員可建立測試帳號。登入後以 Authorization Bearer access token 呼叫 GET /vaults、POST /vaults、GET /vaults/{id}。API CORS 只允許上述前端網站。不要在正式 API 啟用假身分。建立時 files 必須為 []，有附件先建立草稿、PUT、確認，再封存，成員 ID 使用 Cognito sub。
- B 延伸 backend/src/afterkey 路由時一併更新 deploy_d.py 的 JWT routes 與 invoke permission。封存後規則、成員固定，同意只能增加。check-in 必須條件式更新 LOCKED 的 lastCheckInAt，取消同樣需檢查狀態，避免覆寫交付。由 D 統一更新 UNLOCKED。
- 條件模組位於 rule_engine/evaluator.py。INACTIVITY 加 24 小時緩衝，未達其他解鎖條件時在開始及 12 小時後提醒已訂閱的建立者。OR 的其他條件仍可獨立解鎖。只使用展示資料。

## D 維運

目前 EC2 暫存部署副本在 ~/afterkey-d-stage。重新部署前從工作區 AfterKey 根目錄用 WSL 同步最新程式，EC2 重啟後先核對公網 IP。

```bash
tar -cf - rule_engine/evaluator.py backend/src/afterkey/*.py infrastructure/{deploy_d,pipeline,verify_d}.py | ssh -i ~/.ssh/labsuser.pem ec2-user@YOUR_EC2_PUBLIC_IPV4 'cd ~/afterkey-d-stage && tar -xf -'
```

以下在 EC2 執行。腳本限目前課堂帳號。部署會啟用排程，更新同名專案 Lambda。只部署 B 可在指令尾加 api，只部署 D 可加 workers。

```bash
cd ~/afterkey-d-stage
~/AfterKey/.venv/bin/python infrastructure/deploy_d.py
aws logs tail /aws/lambda/AfterKey-CheckConditions --since 10m
aws logs tail /aws/lambda/AfterKey-DeliverVault --since 10m
```

每分鐘掃描 AfterKey-Vaults，將符合條件的 ID 送到 AfterKey-DeliveryQueue。AfterKey-DeliverVault 再讀資料，交易更新狀態和事件。SNS 主題 AfterKey-Notifications 只發布一般展示訊息，不包含檔案連結。PUBLISHED 表示 SNS 接受，個人主題 AfterKey-User-<sub> 只對已確認的訂閱發送。每個帳號只綁定一個信箱，從通知信取消訂閱。SNS 成功而寫回失敗時仍可能重複通知。檢查 AfterKey-DeliveryDLQ 時注意 PENDING 也會在下次掃描補送，持續失敗時先暫停排程。

```bash
aws events disable-rule --name AfterKey-CheckSchedule --region us-east-1
# 展示前再啟用
aws events enable-rule --name AfterKey-CheckSchedule --region us-east-1
```

## 驗收

本機 Python 3.12 安裝 backend/requirements-dev.txt 後，在專案根目錄執行 python -m pytest -q infrastructure/test_pipeline.py。雲端測試前確認展示主題沒有訂閱、排程開啟，於 EC2 部署目錄執行 ~/AfterKey/.venv/bin/python infrastructure/verify_d.py。會建立三個臨時帳號與展示資料，正常結束時清理。成功紀錄含 401、建立者及受邀者可查、陌生人 403、排程自動解鎖、SNS 接受及重播未重複解鎖。
