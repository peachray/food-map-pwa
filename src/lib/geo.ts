// 空間幾何運算工具：距離、方位角、沿途 1 公里美食雷達 (Turf.js) 與地址 Geocoding
import { lineString, point, pointToLineDistance } from "@turf/turf";
import type {
  DestinationRadarRestaurant,
  NearbyRadarRestaurant,
  Restaurant,
} from "@/types/restaurant";

const EARTH_RADIUS_M = 6371000;

export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return "—";
  if (meters < 1000) return `${Math.round(meters)} 公尺`;
  return `${(meters / 1000).toFixed(1)} 公里`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "—";
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) return `${mins} 分鐘`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem === 0 ? `${hrs} 小時` : `${hrs} 小時 ${rem} 分`;
}

// 計算從起點看往目標點的中文方位角（北、東北、東…）與角度
export function computeBearingInfo(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number
): { degrees: number; label: string; arrow: string } {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const dLng = toRad(toLng - fromLng);
  const y = Math.sin(dLng) * Math.cos(toRad(toLat));
  const x =
    Math.cos(toRad(fromLat)) * Math.sin(toRad(toLat)) -
    Math.sin(toRad(fromLat)) * Math.cos(toRad(toLat)) * Math.cos(dLng);
  const degrees = (toDeg(Math.atan2(y, x)) + 360) % 360;

  const dirs = [
    { label: "正北", arrow: "↑" },
    { label: "東北", arrow: "↗" },
    { label: "正東", arrow: "→" },
    { label: "東南", arrow: "↘" },
    { label: "正南", arrow: "↓" },
    { label: "西南", arrow: "↙" },
    { label: "正西", arrow: "←" },
    { label: "西北", arrow: "↖" },
  ];
  const idx = Math.round(degrees / 45) % 8;
  return { degrees: Math.round(degrees), ...dirs[idx] };
}

// 計算距離目前地圖中心最近的 N 間有效座標餐廳
export function findNearestRestaurants(
  centerLat: number,
  centerLng: number,
  restaurants: Restaurant[],
  limit = 3
): { restaurant: Restaurant; distanceMeters: number; bearingLabel: string; bearingArrow: string }[] {
  return restaurants
    .filter((r) => typeof r.lat === "number" && typeof r.lng === "number")
    .map((r) => {
      const distanceMeters = haversineMeters(centerLat, centerLng, r.lat!, r.lng!);
      const bearing = computeBearingInfo(centerLat, centerLng, r.lat!, r.lng!);
      return {
        restaurant: r,
        distanceMeters,
        bearingLabel: bearing.label,
        bearingArrow: bearing.arrow,
      };
    })
    .sort((a, b) => a.distanceMeters - b.distanceMeters)
    .slice(0, limit);
}

// 沿途美食雷達：使用 Turf.js pointToLineDistance 篩出距離規劃路線 <= 1 公里內的已儲存餐廳
export function findRestaurantsAlongRoute(
  routeLatLngs: [number, number][],
  restaurants: Restaurant[],
  excludeIds: Set<string>,
  maxDistanceMeters = 1000
): NearbyRadarRestaurant[] {
  if (routeLatLngs.length < 2) return [];

  // Turf.js 使用 [lng, lat] 座標順序
  const line = lineString(routeLatLngs.map(([lat, lng]) => [lng, lat]));
  const results: NearbyRadarRestaurant[] = [];

  for (const r of restaurants) {
    if (excludeIds.has(r.id)) continue;
    if (typeof r.lat !== "number" || typeof r.lng !== "number") continue;

    const pt = point([r.lng, r.lat]);
    const distKm = pointToLineDistance(pt, line, { units: "kilometers" });
    const distMeters = distKm * 1000;
    if (distMeters <= maxDistanceMeters) {
      results.push({
        restaurant: r,
        distanceToRouteMeters: distMeters,
      });
    }
  }

  return results.sort((a, b) => a.distanceToRouteMeters - b.distanceToRouteMeters);
}

// 終點周邊美食雷達：篩出距離終點 <= 1.5 公里內的已儲存餐廳
export function findRestaurantsNearDestination(
  destLat: number,
  destLng: number,
  restaurants: Restaurant[],
  excludeIds: Set<string>,
  maxDistanceMeters = 1500
): DestinationRadarRestaurant[] {
  const results: DestinationRadarRestaurant[] = [];

  for (const r of restaurants) {
    if (excludeIds.has(r.id)) continue;
    if (typeof r.lat !== "number" || typeof r.lng !== "number") continue;

    const distMeters = haversineMeters(destLat, destLng, r.lat, r.lng);
    if (distMeters <= maxDistanceMeters) {
      results.push({
        restaurant: r,
        distanceToDestMeters: distMeters,
      });
    }
  }

  return results.sort((a, b) => a.distanceToDestMeters - b.distanceToDestMeters);
}

// 透過 OpenStreetMap Nominatim 進行免費地址／店名補標查詢
export async function geocodePlaceTaiwan(
  query: string
): Promise<{ lat: number; lng: number; displayName: string }[]> {
  const q = query.trim();
  if (!q) return [];
  const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=tw&limit=5&accept-language=zh-TW&q=${encodeURIComponent(
    q
  )}`;
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error("Geocoding 查詢服務暫時無法使用");
  const json = (await res.json()) as { lat: string; lon: string; display_name: string }[];
  return json.map((item) => ({
    lat: Number(item.lat),
    lng: Number(item.lon),
    displayName: item.display_name,
  }));
}
