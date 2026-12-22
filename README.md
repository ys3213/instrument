# Pulse ｜ 心率與身體感測

Apple Watch SE 量測心率，iPhone 的 HeartCast 透過藍牙廣播，Mac 上的 Chrome 接收。網頁只在記憶體保留這次連線的短期資料，不會儲存或上傳心率。畫面中的心形在每次收到有效通知時微動，通知頻率不等於每次心跳。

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
- 第一階段驗證紀錄：9 項測試通過。Chrome 使用模擬通知檢查等待、收訊、校準、停送、恢復及重新連線。實體 Apple Watch SE 和 iPhone 廣播仍待現場驗收。

參考 [HeartCast 連線與權限說明](https://www.heartcast.app/faq-help-support-issues/)、[Chrome Web Bluetooth](https://developer.chrome.com/docs/capabilities/bluetooth)、[Bluetooth SIG Heart Rate Service](https://www.bluetooth.com/wp-content/uploads/Files/Specification/HTML/HRS_v1.0/out/en/index-en.html)。

## 第二階段 ｜ 鏡頭與眨眼試演

執行 `npm run dev` 後，用 Mac 版 Chrome 開啟 [身體感測控制台](http://localhost:5173/admin.html)。不需要手錶。心率頁和控制台可從各自頁尾另開分頁，現階段兩者獨立運作。

1. 按「啟動鏡頭」並允許存取相機。切到「鏡頭」檢查構圖，正面對光，讓一個人的臉、雙肩、雙手同時入鏡。下方圓點變黑表示已辨識到相應部位。切回「視覺」看效果。
2. 慢慢前傾再退遠，觀察「鏡頭遠近」、取景和混響。各停留一秒，按「試聽一次」比較尾音。沒有追蹤到遠近時，手動試聽使用中間值。
3. 預設開啟眨眼辨識，音訊預設關閉。調低播放音量，按「開啟泛音」，正面自然眨眼。重新睜眼時應看見一個短暫光點，計數增加一次，聽見一顆玻璃音。關掉「眨眼觸發」後三者都應停止新增，其他指標仍會更新。手動試聽獨立運作。
4. 張開雙臂、抬手、快速揮手，再放下雙手。靜止後緩慢呼吸，觀察肩膀上移與下降。按「停止鏡頭」釋放相機並清除本次計數。

| 訊號 | 輸入與回饋 |
| --- | --- |
| motionEnergy | 肩、肘、手腕移動速度經死區與 EMA，控制線條起伏。 |
| swingImpulse | 手臂或手腕速度急升時送出 swing，間隔至少 420 ms，脈衝以 260 ms 時間常數衰減。 |
| breathPhase | 雙肩平均高度快慢 EMA 的差值。平穩時約 0.5，大動作或肩寬快速變化時暫停估計。只能反映肩部起伏，無法直接量到氣流。 |
| postureSpread | 手腕間距與高度按肩寬正規化，雙腕出框時暫停。 |
| proximity | 以畫面高度正規化，臉寬與肩寬各占 70% 和 30%，若只辨識一種就用該種。0 為遠景，混響 88%、取景 0.72 倍。1 為近景，混響 8%、取景 1.44 倍。鏡頭視角和轉身都會影響估值，無公尺單位。 |
| blinkPulse | 左右眼閉合分數都超過 0.46、20 至 450 ms 內雙眼回到 0.28 以下，才送出一次 blink。間隔至少 190 ms，脈衝以 150 ms 時間常數衰減。 |

**排錯**　完全沒畫面時先檢查 Chrome 網站相機權限和 macOS「隱私權與安全性 → 相機」。臉部圓點未亮時先靠近、增加正面光線，避開眼鏡反光。眨眼太短或辨識幀率偏低可能漏判。若有計數但無聲，確認「開啟泛音」已切到「關閉泛音」並用「試聽一次」檢查輸出。啟動時開發者工具可能將 TensorFlow Lite 的 XNNPACK CPU 初始化 INFO 訊息標成紅色，可檢查狀態與 fps 是否持續更新。

**執行環境**　MediaPipe Tasks Vision 1.5.0 以 Worker 在本機推論，只請求相機、不錄音、不保存或上傳影像。臉部每個推論影格更新，姿勢與手部交替處理。模型和 WebAssembly 隨靜態網站部署，首次下載請預留載入時間。

**模型來源**　Google MediaPipe float16 v1 的 [Face Landmarker](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task)、[Pose Landmarker Lite](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task)、[Hand Landmarker](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task)。原始模型放在 `public/models/`。

**驗證紀錄**　18 項 Node 測試及靜態建置通過。Chrome 以公開測試影像建立模擬串流，驗證三個真實模型、遠近映射、停止相機。使用合成雙眼分數驗證開關、計數、音符與微光，以離線 Web Audio 比較尾音。尚待實體鏡頭驗證自然眨眼、現場光線與動作靈敏度。現階段為控制台試演，下一步將泛音及空間參數接入完整聲音引擎，投影視覺留待第四階段。
