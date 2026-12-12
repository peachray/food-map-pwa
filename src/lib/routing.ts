// 多交通工具真實路網導航引擎：串接 Valhalla (優先，支援機車避開國道/快速道路) 與 OSRM (備援)
import type { GeoPoint, Restaurant, RoadRouteResult, RouteStep, TransportMode } from "@/types/restaurant";

type RoadMode = Exclude<TransportMode, "transit">;

const VALHALLA_ENDPOINT = "https://valhalla1.openstreetmap.de/route";
const OSRM_BASE = "https://router.project-osrm.org/route/v1";

// 解碼 Valhalla Polyline6 或標準 Polyline5
export function decodePolyline(encoded: string, precision = 6): [number, number][] {
  const factor = Math.pow(10, precision);
  const coordinates: [number, number][] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let result = 0;
    let shift = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    const dLat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += dLat;

    result = 0;
    shift = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    const dLng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += dLng;

    coordinates.push([lat / factor, lng / factor]);
  }
  return coordinates;
}

function translateOsrmStep(step: {
  maneuver?: { type?: string; modifier?: string; location?: [number, number] };
  name?: string;
  distance?: number;
  duration?: number;
}): string {
  const type = step.maneuver?.type ?? "";
  const mod = step.maneuver?.modifier ?? "";
  const road = step.name ? `進入「${step.name}」` : "";

  const modMap: Record<string, string> = {
    left: "左轉",
    "slight left": "微靠左",
    "sharp left": "急左轉",
    right: "右轉",
    "slight right": "微靠右",
    "sharp right": "急右轉",
    straight: "直行",
    uturn: "迴轉",
  };

  if (type === "depart") return `出發${road ? `，沿${step.name}前進` : ""}`;
  if (type === "arrive") return "抵達目的地";
  if (type === "roundabout" || type === "rotary") return `進入圓環後${modMap[mod] || "駛出"}${road}`;
  const action = modMap[mod] || "繼續前進";
  return `${action}${road ? `，${road}` : ""}`;
}

async function fetchValhallaRoute(
  points: { lat: number; lng: number }[],
  mode: RoadMode,
  waypoints: Restaurant[]
): Promise<RoadRouteResult> {
  const costingMap: Record<RoadMode, string> = {
    driving: "auto",
    motorcycle: "motorcycle",
    cycling: "bicycle",
    walking: "pedestrian",
  };

  const costingOptions: Record<string, unknown> = {};
  if (mode === "motorcycle") {
    // 台灣機車路權設定：避開國道高速公路與快速道路
    costingOptions.motorcycle = {
      use_highways: 0,
      use_tolls: 0,
      use_trails: 0.1,
    };
  } else if (mode === "cycling") {
    // 優先規劃自行車道／河濱與慢車道
    costingOptions.bicycle = {
      use_roads: 0.25,
      bicycle_type: "Hybrid",
    };
  }

  const body = {
    locations: points.map((p) => ({ lat: p.lat, lon: p.lng })),
    costing: costingMap[mode],
    costing_options: costingOptions,
    directions_options: {
      units: "kilometers",
      language: "zh-TW",
    },
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);

  try {
    const res = await fetch(VALHALLA_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Valhalla HTTP ${res.status}`);
    }

    const data = await res.json();
    const trip = data.trip;
    if (!trip || !Array.isArray(trip.legs) || trip.legs.length === 0) {
      throw new Error("Valhalla 回傳空路徑");
    }

    const allCoords: [number, number][] = [];
    const steps: RouteStep[] = [];
    let totalDistanceMeters = 0;
    let totalDurationSeconds = 0;

    for (const leg of trip.legs) {
      const legCoords = decodePolyline(leg.shape, 6);
      if (allCoords.length > 0 && legCoords.length > 0) {
        allCoords.push(...legCoords.slice(1));
      } else {
        allCoords.push(...legCoords);
      }

      totalDistanceMeters += Math.round((leg.summary?.length ?? 0) * 1000);
      totalDurationSeconds += Math.round(leg.summary?.time ?? 0);

      for (const m of leg.maneuvers ?? []) {
        const pt = legCoords[m.begin_shape_index ?? 0] ?? legCoords[0] ?? [points[0].lat, points[0].lng];
        steps.push({
          index: steps.length,
          instruction: m.instruction || "依路線前進",
          distanceMeters: Math.round((m.length ?? 0) * 1000),
          durationSeconds: Math.round(m.time ?? 0),
          lat: pt[0],
          lng: pt[1],
          maneuverType: String(m.type ?? ""),
        });
      }
    }

    return {
      mode,
      provider: "Valhalla",
      highwayAvoided: mode === "motorcycle",
      notice:
        mode === "motorcycle"
          ? "已套用機車路權設定：自動避開高速公路與快速道路。"
          : mode === "cycling"
          ? "已優先規劃河濱自行車道與低車流慢車道。"
          : undefined,
      coordinates: allCoords,
      totalDistanceMeters,
      totalDurationSeconds,
      steps,
      waypoints,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchOsrmRoute(
  points: { lat: number; lng: number }[],
  mode: RoadMode,
  waypoints: Restaurant[]
): Promise<RoadRouteResult> {
  const profileMap: Record<RoadMode, string> = {
    driving: "driving",
    motorcycle: "driving",
    cycling: "bike",
    walking: "foot",
  };
  const profile = profileMap[mode];
  const coordParam = points.map((p) => `${p.lng},${p.lat}`).join(";");
  const url = `${OSRM_BASE}/${profile}/${coordParam}?overview=full&geometries=geojson&steps=true`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);

  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`OSRM HTTP ${res.status}`);
    const data = await res.json();
    const route = data.routes?.[0];
    if (!route || !route.geometry?.coordinates) {
      throw new Error("OSRM 無可用路線");
    }

    const coordinates: [number, number][] = route.geometry.coordinates.map(
      ([lng, lat]: [number, number]) => [lat, lng]
    );

    const steps: RouteStep[] = [];
    for (const leg of route.legs ?? []) {
      for (const s of leg.steps ?? []) {
        const loc = s.maneuver?.location;
        steps.push({
          index: steps.length,
          instruction: translateOsrmStep(s),
          distanceMeters: Math.round(s.distance ?? 0),
          durationSeconds: Math.round(s.duration ?? 0),
          lat: loc ? loc[1] : coordinates[0][0],
          lng: loc ? loc[0] : coordinates[0][1],
          maneuverType: s.maneuver?.type,
        });
      }
    }

    // OSRM 的汽車與機車預估時間微調
    const durationMultiplier = mode === "motorcycle" ? 1.08 : 1;

    return {
      mode,
      provider: "OSRM",
      highwayAvoided: false,
      notice:
        mode === "motorcycle"
          ? "備援切換為 OSRM 路網（主引擎 Valhalla 暫時無回應），請留意避開國道與快速道路。"
          : undefined,
      coordinates,
      totalDistanceMeters: Math.round(route.distance ?? 0),
      totalDurationSeconds: Math.round((route.duration ?? 0) * durationMultiplier),
      steps,
      waypoints,
    };
  } finally {
    clearTimeout(timer);
  }
}

// 統一對外規劃函式：Valhalla 優先，失敗時自動切換 OSRM 備援
export async function planRoadRoute(
  origin: GeoPoint,
  destination: { lat: number; lng: number },
  mode: RoadMode,
  waypoints: Restaurant[] = []
): Promise<RoadRouteResult> {
  const validWaypoints = waypoints.filter(
    (w) => typeof w.lat === "number" && typeof w.lng === "number"
  );
  const points = [
    { lat: origin.lat, lng: origin.lng },
    ...validWaypoints.map((w) => ({ lat: w.lat!, lng: w.lng! })),
    { lat: destination.lat, lng: destination.lng },
  ];

  try {
    return await fetchValhallaRoute(points, mode, validWaypoints);
  } catch {
    return await fetchOsrmRoute(points, mode, validWaypoints);
  }
}

// Web Speech API 繁體中文語音播報
export function speakTurnInstruction(text: string): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "zh-TW";
    utter.rate = 1.05;
    window.speechSynthesis.speak(utter);
  } catch {
    // 靜默處理裝置不支援語音的情況
  }
}

// 外部 Google Maps 導航雙重保險連結
export function buildGoogleMapsNavUrl(
  origin: GeoPoint | null,
  dest: { lat: number; lng: number; name?: string },
  mode: TransportMode,
  waypoints: Restaurant[] = []
): string {
  const modeMap: Record<TransportMode, string> = {
    driving: "driving",
    motorcycle: "two_wheeler",
    cycling: "bicycling",
    walking: "walking",
    transit: "transit",
  };
  const params = new URLSearchParams({
    api: "1",
    destination: `${dest.lat},${dest.lng}`,
    travelmode: modeMap[mode],
  });
  if (origin) {
    params.set("origin", `${origin.lat},${origin.lng}`);
  }
  const wpCoords = waypoints
    .filter((w) => typeof w.lat === "number" && typeof w.lng === "number")
    .map((w) => `${w.lat},${w.lng}`);
  if (wpCoords.length > 0) {
    params.set("waypoints", wpCoords.join("|"));
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}
