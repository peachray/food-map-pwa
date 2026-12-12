# 台灣私房美食地圖導航（v17 - Native PWA Edition）

## 專案特色
- **真實硬體 GPS 定位**：直接呼叫原生 `navigator.geolocation.watchPosition`，電腦端自動快速定位、手機端啟用高精確度 GPS，並支援移動藍點與方向角（Heading）、LINE/IG/FB 內建瀏覽器偵測橫幅與無痕模式相容儲存。
- **多交通工具真實路網導航**：串接 Valhalla（主引擎，支援台灣機車避開國道／快速道路）與 OSRM（備援引擎），提供汽車、機車、自行車、走路的 Turn-by-Turn 逐段指引、即時「目前在這一步」高亮與 Web Speech API 語音播報，並保留外部 Google Maps 導航按鈕。
- **全台捷運與輕軌轉乘引擎**：內建台北捷運（含環狀線，以及萬大／三鶯線圖資支援）、淡海／安坑輕軌、桃園機場捷運、台中捷運綠線、高雄捷運紅橘線與環狀輕軌，含官方代表色繪製與跨縣市建議。
- **沿途 1 公里美食雷達**：透過 Turf.js `pointToLineDistance` 計算路線 1 公里內已儲存餐廳，點擊即可加入順路停靠點重新規劃。
- **PWA 與 Capacitor 原生架構**：配置完整 `manifest.json` 與 `sw.js` 離線快取，並已預留 `capacitor.config.ts` 以便打包 Android APK / iOS IPA。

## 啟動與驗證步驟
1. **確認安裝 Node.js LTS（v20 以上）**
   ```powershell
   winget install OpenJS.NodeJS.LTS
   ```
2. **進入專案並安裝套件**
   ```powershell
   cd d:\food-map-pwa
   npm install
   ```
3. **執行資料清洗與隱私／完整性驗證**
   ```powershell
   npm run validate-data
   ```
4. **啟動本機預覽伺服器**
   ```powershell
   npm run dev
   ```
   電腦端請開啟 `http://localhost:3000` 測試。

## 手機實機 GPS 與 PWA 安裝測試說明
- 瀏覽器安全性規定：手機透過區域網路（如 `http://192.168.x.x:3000`）連線時，非 `localhost` 且非 HTTPS 會阻擋 `navigator.geolocation` 與 Service Worker。
- **建議測試方式**：
  1. 使用 Cloudflare Tunnel（`cloudflared tunnel --url http://localhost:3000`）或 ngrok（`ngrok http 3000`）取得 HTTPS 網址。
  2. 用手機 **Safari（iOS）** 或 **Chrome（Android）** 開啟該 HTTPS 網址即可測試真實硬體 GPS、語音導航與「加入主畫面」。

## Capacitor 打包 APK / IPA（預留架構）
```powershell
npm install @capacitor/cli @capacitor/android @capacitor/ios
npx cap add android
npx cap add ios
npm run cap:sync
```
