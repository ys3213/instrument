# Pulse ｜ 心率輸入測試

目前為第一階段。Apple Watch SE 量測心率，iPhone 的 HeartCast 透過藍牙廣播，Mac 上的 Chrome 接收。網頁只在記憶體保留這次連線的短期資料，不會儲存或上傳心率。畫面中的心形在每次收到有效通知時微動，通知頻率不等於每次心跳。

## 在 Mac 上開啟

本機使用 Node.js 24 與 npm。第一次下載這個專案時，在專案目錄執行 `npm ci`。已安裝套件時，只要執行以下指令。

```sh
cd ~/instrument
npm run dev
```

讓終端機保持執行，在 Chrome 開啟 [心率測試頁](http://localhost:5173/heart.html)。請用 localhost 或 HTTPS，別直接雙擊 HTML。要關閉本機服務，在啟動它的終端機按 Control + C。

## 連線與驗收

1. 開啟 Mac 和 iPhone 的藍牙。在 iPhone 與 Apple Watch 開啟 HeartCast。初次使用要允許 HeartCast 存取藍牙、讀取心率及寫入體能訓練。
2. 在手錶按 **Start**。確認 iPhone 已顯示心率，搜尋裝置期間讓 App 保持在前景。這會啟動體能訓練，測試結束記得停止。
3. 在網頁按 **連接 HeartCast**，從 Chrome 的選擇器選 HeartCast。不要事先在系統設定配對。頁面也能接收其他標準 BLE 心率計，現場請核對選到的裝置。
4. 確認狀態從「等待讀數」變成「接收中」，觀察約 30 秒。「有效讀數」應持續增加，即使 BPM 相同也會累計。將「HeartCast 原始值」與手機比對，黑線和大字會因平滑處理稍微落後。
5. 靜坐待基準出現，按 **設定目前心率為基準**。同一筆資料的偏移應回到 0.0 BPM。切換體驗者時請中斷並重連，清除上一人的基準與歷史。
6. 在手錶停止傳送，確認網頁顯示中斷，或在最後一筆有效通知 12 秒後停顯即時心率。測完可按 **中斷連線**。

## 讀數與限制

| 參數 | 計算方式 |
| --- | --- |
| raw | 由服務 0x180D、特徵值 0x2A37 取得的原始 BPM。依 flags 解析 8 或 16 位元，忽略零值、缺少心率欄位及裝置回報未貼合的通知。 |
| hr | 依通知的實際時間間隔做指數移動平均，時間常數 1.5 秒，死區 0.15 BPM。 |
| hrBaseline | 最近 15 秒內從最新一筆往前找至少 3 筆、跨至少 4 秒的連續讀數。最大差距在 3 BPM 內時，自動採用這段的平均值。也可隨時將當下的平滑心率設成基準。 |
| hrOffset | hr 減去 hrBaseline。使用未四捨五入的值計算。 |
| hrDelta | 最近 10 秒原始 BPM 對接收時間的線性回歸斜率，單位 BPM/s。正值代表上升。 |
| hrVolatility | 最近 15 秒原始 BPM 的母體標準差，單位 BPM。未使用 R-R 間期，無法用來判讀 HRV。 |

斜率與波動至少需要 3 筆、跨 2 秒。啟動時先採用已收到的樣本，之後只取各自時間窗內的資料，兩者都再做 1 秒 EMA 與死區處理。每筆通知只計算一次。短暫停送後若同一連線恢復，超過 12 秒的空白會切斷曲線、重算趨勢，保留校準。真正斷線時清除整次量測。

## 故障排查

- **沒有裝置**　先檢查 iPhone 畫面上 HeartCast 是否已有心率、是否仍在前景。再確認 Mac「系統設定 → 隱私權與安全性 → 藍牙」允許 Google Chrome，並重新開啟選擇器。
- **手錶按 Start 就退出**　檢查 HeartCast 的健康權限，尤其是寫入體能訓練。確認手錶與手機 App 版本相同。
- **已連線但沒有讀數**　先看手機數字是否更新，確認錶帶貼合。關閉其他接收心率的程式，再中斷並重連。
- **一直沒有基準**　讀數可能持續變動。先靜坐一會，或直接按基準按鈕。

## 開發與驗證

- `npm test` 用 Node 內建測試驗證 BLE 封包、訂閱與清理、校準、時間窗、濾波和斷訊。
- `npm run build` 產生靜態 `dist/`，資源路徑相對於網頁。以 `npm run preview` 本機預覽。這一階段根目錄暫時轉到 `heart.html`，保留 `index.html` 作為後續投影入口。
- 第一階段驗證紀錄：9 項測試通過。Chrome 使用模擬通知檢查等待、收訊、校準、停送、恢復及重新連線。實體 Apple Watch SE 和 iPhone 廣播仍待現場驗收。下一階段為鏡頭動作與呼吸感測。

參考 [HeartCast 連線與權限說明](https://www.heartcast.app/faq-help-support-issues/)、[Chrome Web Bluetooth](https://developer.chrome.com/docs/capabilities/bluetooth)、[Bluetooth SIG Heart Rate Service](https://www.bluetooth.com/wp-content/uploads/Files/Specification/HTML/HRS_v1.0/out/en/index-en.html)。
