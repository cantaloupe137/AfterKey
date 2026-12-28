[返回 DigitalWill 首頁](../README.md)

# 期末展示與驗收

請使用測試帳號和合成附件。展示模式會真的解鎖保管箱及發送通知。

## 四人驗收

**人工驗收**可用四個獨立瀏覽器設定檔。A 建立保管箱，B 僅有同意權，C 僅為接收者，D 不加入。將條件設為日期已到且至少一人同意。B、C 都要簽到，B 再投票同意。等待雲端完成交付，C 可下載、B 仍不能下載、D 不可查看。A 與 C 的通知已讀狀態互相獨立。為測試信箱啟用 SNS 通知時，須先在信箱確認訂閱。

## 縮短失聯等待時間

- 建立或編輯草稿時可設定交付與保存規則。一般模式下，擁有者未確認的門檻以天計，另有 24 小時緩衝。展示模式把這一項改為分鐘並提供 1 分鐘緩衝，會實際交付。展示請使用測試帳號及無敏感內容的附件。若只測試失聯，移除預設日期與投票條件，加入「擁有者未確認」並輸入 1。其他解鎖條件仍照常判定。

## 建立課堂帳號（選用）

在已設定 AWS 權限的部署目錄執行，先確認 `infrastructure/team_setup.py` 的 `pool` 是目標集區。

Cognito 支援信箱驗證註冊與管理員建帳。既有帳號可直接登入。新部署可在 Cognito 的 `AfterKey-Users` 使用者集區建立測試帳號，或執行以下命令。腳本只建立缺少的 `afterkey-a` 至 `afterkey-d`，不會重設既有密碼。輸出含臨時密碼，請在儲存庫外的受保護位置保管，首次登入時更換，勿提交或放進簡報。

```bash
umask 077
CREDENTIALS=$(mktemp "$HOME/digitalwill-users.XXXXXX")
python infrastructure/team_setup.py > "$CREDENTIALS"
echo "$CREDENTIALS"
```

## 本機效能測試

在本機專案根目錄啟用虛擬環境後，執行 `python infrastructure/benchmark.py`。結果只涵蓋 Python 規則判定，不含 AWS 或網路延遲。

## 雲端整合測試

先核對 `infrastructure/verify_d.py` 的 `url`、`pool`、`app`。

**雲端整合測試**會寫入真實 AWS 資源。僅在專用展示環境、共用主題 `AfterKey-Notifications` 沒有訂閱者時執行。測試會建立三個臨時使用者、合成附件及測試保管箱，驗證未登入 401、非成員 403、排程交付、下載內容、帳號已讀隔離、重播、回收桶與清除。完成後清理測試帳號及內容，短期刪除標記由排程收尾。中途停止請核對是否有殘留測試資源。

```bash
python -u infrastructure/verify_d.py
```

若解鎖延遲，請查閱[排錯指南](troubleshooting.md)。
