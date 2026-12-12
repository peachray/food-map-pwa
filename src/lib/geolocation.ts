// 原生硬體 GPS 定位模組：直接調用 navigator.geolocation.watchPosition，無任何平台代理限制
import type { GeoPoint, GpsErrorCode } from "@/types/restaurant";

export function detectInAppBrowser(): "LINE" | "Instagram" | "Facebook" | null {
  if (typeof navigator === "undefined") return null;
  const ua = navigator.userAgent || "";
  if (/Line\//i.test(ua)) return "LINE";
  if (/Instagram/i.test(ua)) return "Instagram";
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return "Facebook";
  return null;
}

export function detectIsMobile(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "");
}

export function mapGeolocationError(err: GeolocationPositionError): {
  code: GpsErrorCode;
  message: string;
} {
  switch (err.code) {
    case err.PERMISSION_DENIED:
      return {
        code: "PERMISSION_DENIED",
        message: "定位權限遭拒絕：請在瀏覽器或手機系統設定中允許此網站存取位置。",
      };
    case err.POSITION_UNAVAILABLE:
      return {
        code: "POSITION_UNAVAILABLE",
        message: "目前無法取得硬體位置訊號：請確認手機 GPS 已開啟或移動至窗邊／室外。",
      };
    case err.TIMEOUT:
      return {
        code: "TIMEOUT",
        message: "定位連線逾時：請再試一次，或確認 Wi-Fi／行動網路與定位服務已開啟。",
      };
    default:
      return {
        code: "POSITION_UNAVAILABLE",
        message: err.message || "發生未知的定位錯誤。",
      };
  }
}

export interface WatchGpsCallbacks {
  onPosition: (point: GeoPoint) => void;
  onError: (code: GpsErrorCode, message: string) => void;
}

// 取得單次定位（電腦端優先快速定位，手機端優先高精確度 GPS）
export function requestSinglePosition(isMobile: boolean): Promise<GeoPoint> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      reject({ code: "UNSUPPORTED", message: "此裝置或瀏覽器不支援原生 GPS 定位 API。" });
      return;
    }
    if (!window.isSecureContext && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1") {
      reject({
        code: "INSECURE_CONTEXT",
        message: "瀏覽器安全限制：真實 GPS 定位需在 HTTPS 或 localhost 環境下執行。",
      });
      return;
    }

    const primaryOptions: PositionOptions = isMobile
      ? { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 }
      : { enableHighAccuracy: false, timeout: 8000, maximumAge: 30000 };

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          heading: pos.coords.heading,
          speed: pos.coords.speed,
          timestamp: pos.timestamp,
          source: isMobile ? "gps-high" : "gps-fast",
        });
      },
      (err) => {
        // 若電腦端快速定位失敗或逾時，自動改試高精確度模式一次
        if (!isMobile && err.code !== err.PERMISSION_DENIED) {
          navigator.geolocation.getCurrentPosition(
            (pos2) => {
              resolve({
                lat: pos2.coords.latitude,
                lng: pos2.coords.longitude,
                accuracy: pos2.coords.accuracy,
                heading: pos2.coords.heading,
                speed: pos2.coords.speed,
                timestamp: pos2.timestamp,
                source: "gps-high",
              });
            },
            (err2) => reject(mapGeolocationError(err2)),
            { enableHighAccuracy: true, timeout: 12000, maximumAge: 10000 }
          );
          return;
        }
        reject(mapGeolocationError(err));
      },
      primaryOptions
    );
  });
}

// 啟動持續追蹤（watchPosition），支援導航藍點移動與方向角 Heading 更新
export function startGpsWatch(isMobile: boolean, callbacks: WatchGpsCallbacks): () => void {
  if (typeof window === "undefined" || !("geolocation" in navigator)) {
    callbacks.onError("UNSUPPORTED", "此瀏覽器不支援即時位置追蹤。");
    return () => {};
  }

  const watchId = navigator.geolocation.watchPosition(
    (pos) => {
      callbacks.onPosition({
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
        heading: pos.coords.heading,
        speed: pos.coords.speed,
        timestamp: pos.timestamp,
        source: isMobile ? "gps-high" : "gps-fast",
      });
    },
    (err) => {
      const mapped = mapGeolocationError(err);
      callbacks.onError(mapped.code, mapped.message);
    },
    {
      enableHighAccuracy: isMobile,
      timeout: 15000,
      maximumAge: isMobile ? 2000 : 15000,
    }
  );

  return () => {
    try {
      navigator.geolocation.clearWatch(watchId);
    } catch {
      // 安全忽略清除錯誤
    }
  };
}
