[返回 DigitalWill 首頁](../README.md)

# 部署與交付排錯

## 未解鎖或收不到通知

- 條件達成與解鎖時間不同。EventBridge 每分鐘檢查，頁面一般每 30 秒更新，等待解鎖的詳細頁約每 5 秒再查。若延遲過久，依序查排程、檢查函式日誌、SQS、觸發器、交付函式和 `AfterKey-DeliveryDLQ`。

在已設定 AWS CLI 的部署端執行，區域使用 `us-east-1`。

以下確認排程為 ENABLED、SQS 觸發器為 Enabled，若只有排程啟用但觸發器停用，任務會累積而無法交付。確認是本組觸發器且可處理待交付資料後，才在 Lambda 主控台重新啟用。

```bash
aws events describe-rule --name AfterKey-CheckSchedule --query '[State,ScheduleExpression]'
aws lambda list-event-source-mappings --function-name AfterKey-DeliverVault \
  --query 'EventSourceMappings[].[EventSourceArn,State,LastProcessingResult]'
aws logs tail /aws/lambda/AfterKey-CheckConditions --since 10m
aws logs tail /aws/lambda/AfterKey-DeliverVault --since 10m
```

信箱驗證與 SNS 訂閱分開處理。請在信箱確認訂閱，再到個人設定更新訂閱狀態。

## 權限、傳輸與清理

- API 拒絕存取時先檢查 Cognito Client ID、JWT、成員角色與保管箱狀態。部署環境不可開啟 `AFTERKEY_ALLOW_MOCK_AUTH`。附件傳輸失敗時核對 S3 CORS、網址時效和檔案大小。每檔最多 25 MiB，上傳連結 5 分鐘、下載 90 秒，請勿轉傳。
- 退回草稿會重置同意。移至回收桶後可還原 30 天，到期或永久刪除由排程清理。已下載的副本不能收回，已簽發的連結可能在到期前仍可用。排程停用期間清理會延後。
- 本版定期掃描資料表，適用小量課堂展示。事件重播會再次檢查狀態，但通知發送成功後若寫回失敗，仍可能收到重複 Email。S3 已上傳而尚未登記的物件也可能殘留。

## AWS CLI 參考

- [AWS CLI 建表](https://docs.aws.amazon.com/cli/latest/reference/dynamodb/create-table.html) · [建立儲存桶](https://docs.aws.amazon.com/cli/latest/reference/s3api/create-bucket.html) · [封鎖公開存取](https://docs.aws.amazon.com/cli/latest/reference/s3api/put-public-access-block.html) · [檢查觸發器](https://docs.aws.amazon.com/cli/latest/reference/lambda/list-event-source-mappings.html) · [建立使用者](https://docs.aws.amazon.com/cli/latest/reference/cognito-idp/admin-create-user.html)
