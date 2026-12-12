// Capacitor 原生 App 打包設定檔（支援產出 Android APK / iOS IPA）
// 安裝 @capacitor/cli 後即可執行 npx cap add android / ios 與 npm run cap:sync
const config = {
  appId: "tw.foodie.map.pwa",
  appName: "美食雷達導航 v17",
  webDir: "out",
  server: {
    androidScheme: "https",
    iosScheme: "https",
  },
  plugins: {
    Geolocation: {
      // 原生定位權限需於 AndroidManifest.xml / Info.plist 補齊定位說明文案
    },
  },
};

export default config;
