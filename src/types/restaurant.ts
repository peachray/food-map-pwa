// 應用程式核心型別定義

export const FOOD_TYPES = [
  "甜點/咖啡",
  "台式/小吃",
  "義式/西式",
  "日式",
  "手搖飲/飲料",
  "火鍋",
  "燒肉/牛排",
  "韓式",
  "夜市/街邊",
  "早午餐",
  "其他",
] as const;

export type FoodType = (typeof FOOD_TYPES)[number] | string;

export interface RestaurantSource {
  ig_url: string | null;
  post_type: string | null;
  likes: number | null;
  comments: number | null;
}

export interface Restaurant {
  id: string;
  name: string;
  address: string | null;
  district: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
  confidence: "high" | "medium" | "low" | string;
  types: string[];
  price: string | null;
  ig_url: string | null;
  post_type: string | null;
  summary: string;
  top_reviews: string[];
  likes: number | null;
  comments: number | null;
  sources: RestaurantSource[];
  // 使用者手動補標或自動 Geocoding 補齊後的標記
  userPatched?: boolean;
}

export interface UnresolvedRestaurant {
  id: string;
  linked_restaurant_id: string | null;
  name: string;
  is_unnamed: boolean;
  reason: string;
  city: string | null;
  district: string | null;
  ig_url: string | null;
  summary: string;
  default_query: string;
  resolvedLat?: number | null;
  resolvedLng?: number | null;
  resolvedAddress?: string | null;
}

export interface RestaurantDataset {
  version: string;
  total: number;
  restaurants: Restaurant[];
  unresolved: UnresolvedRestaurant[];
}

export type TransportMode =
  | "driving"
  | "motorcycle"
  | "cycling"
  | "walking"
  | "transit";

export interface GeoPoint {
  lat: number;
  lng: number;
  accuracy?: number | null;
  heading?: number | null;
  speed?: number | null;
  timestamp?: number;
  source?: "gps-high" | "gps-fast" | "manual" | "fallback";
}

export type GpsErrorCode =
  | "PERMISSION_DENIED"
  | "POSITION_UNAVAILABLE"
  | "TIMEOUT"
  | "UNSUPPORTED"
  | "INSECURE_CONTEXT";

export interface GpsState {
  status: "idle" | "locating" | "tracking" | "error";
  position: GeoPoint | null;
  errorCode: GpsErrorCode | null;
  errorMessage: string | null;
  isMobile: boolean;
  inAppBrowser: "LINE" | "Instagram" | "Facebook" | null;
  isIncognitoLikely: boolean;
}

export interface RouteStep {
  index: number;
  instruction: string;
  distanceMeters: number;
  durationSeconds: number;
  lat: number;
  lng: number;
  maneuverType?: string;
}

export interface RoadRouteResult {
  mode: Exclude<TransportMode, "transit">;
  provider: "Valhalla" | "OSRM" | "OpenRouteService";
  highwayAvoided: boolean;
  notice?: string;
  coordinates: [number, number][]; // [lat, lng]
  totalDistanceMeters: number;
  totalDurationSeconds: number;
  steps: RouteStep[];
  waypoints: Restaurant[];
}

export interface TransitSegment {
  systemId: string;
  systemName: string;
  lineId: string;
  lineName: string;
  lineColor: string;
  directionTerminus: string;
  fromStation: string;
  toStation: string;
  stationCount: number;
  stations: { id: string; name: string; lat: number; lng: number }[];
  durationMinutes: number;
  isUnderConstruction?: boolean;
}

export interface TransitPlan {
  isCrossCityOrOutside: boolean;
  crossCityAdvice?: string;
  walkToStartMeters: number;
  walkToStartMinutes: number;
  startStation: { id: string; name: string; lat: number; lng: number; systemName: string };
  endStation: { id: string; name: string; lat: number; lng: number; systemName: string };
  walkFromEndMeters: number;
  walkFromEndMinutes: number;
  segments: TransitSegment[];
  transfers: { stationName: string; lat: number; lng: number; fromLine: string; toLine: string }[];
  totalDurationMinutes: number;
  walkToStartLine: [number, number][];
  walkFromEndLine: [number, number][];
}

export interface NearbyRadarRestaurant {
  restaurant: Restaurant;
  distanceToRouteMeters: number;
}

export interface DestinationRadarRestaurant {
  restaurant: Restaurant;
  distanceToDestMeters: number;
}

export interface RouteEndpoint {
  label: string;
  lat: number;
  lng: number;
  kind: "gps" | "map" | "place" | "restaurant";
  restaurantId?: string;
}

