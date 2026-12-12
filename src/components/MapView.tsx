"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import { Compass, Layers, LocateFixed, Map as MapIcon, Navigation, Sparkles } from "lucide-react";
import type {
  DestinationRadarRestaurant,
  GeoPoint,
  NearbyRadarRestaurant,
  Restaurant,
  RoadRouteResult,
  RouteEndpoint,
  TransitPlan,
  UnresolvedRestaurant,
} from "@/types/restaurant";
import { findNearestRestaurants, formatDistance } from "@/lib/geo";
import { TRANSIT_LINES } from "@/lib/transitData";

export type BaseLayerKey = "osm" | "esri";

const BASE_LAYERS: Record<
  BaseLayerKey,
  { name: string; url: string; attribution: string; subdomains?: string }
> = {
  osm: {
    name: "OpenStreetMap 標準圖磚",
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: "&copy; OpenStreetMap contributors",
  },
  esri: {
    name: "Esri World Street Map（備援）",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri",
  },
};

function getCategoryColor(types: string[]): string {
  const first = types[0] ?? "其他";
  if (first.includes("甜點")) return "#ec4899";
  if (first.includes("台式")) return "#ea580c";
  if (first.includes("日式")) return "#ef4444";
  if (first.includes("義式")) return "#eab308";
  if (first.includes("火鍋")) return "#dc2626";
  if (first.includes("手搖")) return "#06b6d4";
  if (first.includes("燒肉")) return "#991b1b";
  if (first.includes("韓式")) return "#8b5cf6";
  if (first.includes("夜市")) return "#f97316";
  if (first.includes("早午餐")) return "#10b981";
  return "#64748b";
}

interface MapViewProps {
  restaurants: Restaurant[];
  allRestaurants: Restaurant[];
  selectedRestaurant: Restaurant | null;
  onSelectRestaurant: (r: Restaurant) => void;
  gpsPosition: GeoPoint | null;
  roadRoute: RoadRouteResult | null;
  transitPlan: TransitPlan | null;
  activeStepIndex: number;
  radarRestaurants: NearbyRadarRestaurant[];
  destRadarRestaurants: DestinationRadarRestaurant[];
  routeOrigin: RouteEndpoint | null;
  routeDest: RouteEndpoint | null;
  flyTarget: { lat: number; lng: number; zoom?: number; nonce: number } | null;
  fitAllNonce: number;
  showTransitOverlay: boolean;
  onToggleTransitOverlay: () => void;
  includeFutureTransit: boolean;
  pickingUnresolved: UnresolvedRestaurant | null;
  pickingRouteTarget: "start" | "end" | null;
  onPickMapCoord: (lat: number, lng: number) => void;
  onCancelMapPick: () => void;
  onMapBackgroundClick?: () => void;
  mobileBottomMode: "collapsed" | "navPeek" | "expanded";
  onActionShowAll: () => void;
  onActionNearby: () => void;
  onActionNearest: () => void;
  onActionMyLocation: () => void;
}

export default function MapView({
  restaurants,
  allRestaurants,
  selectedRestaurant,
  onSelectRestaurant,
  gpsPosition,
  roadRoute,
  transitPlan,
  activeStepIndex,
  radarRestaurants,
  destRadarRestaurants,
  routeOrigin,
  routeDest,
  flyTarget,
  fitAllNonce,
  showTransitOverlay,
  onToggleTransitOverlay,
  includeFutureTransit,
  pickingUnresolved,
  pickingRouteTarget,
  onPickMapCoord,
  onCancelMapPick,
  onMapBackgroundClick,
  mobileBottomMode,
  onActionShowAll,
  onActionNearby,
  onActionNearest,
  onActionMyLocation,
}: MapViewProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const gpsLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const transitNetworkLayerRef = useRef<L.LayerGroup | null>(null);

  const [baseLayer, setBaseLayer] = useState<BaseLayerKey>("osm");
  const [tileErrorCount, setTileErrorCount] = useState(0);
  const [mapCenter, setMapCenter] = useState<{ lat: number; lng: number }>({
    lat: 25.042,
    lng: 121.535,
  });
  const [visibleMarkerCount, setVisibleMarkerCount] = useState<number>(restaurants.length);

  // 使用 ref 保存最新回呼，避免地圖事件閉包過期
  const isPickingAny = Boolean(pickingUnresolved || pickingRouteTarget);
  const pickRef = useRef(isPickingAny);
  pickRef.current = isPickingAny;
  const onPickCoordRef = useRef(onPickMapCoord);
  onPickCoordRef.current = onPickMapCoord;
  const onBgClickRef = useRef(onMapBackgroundClick);
  onBgClickRef.current = onMapBackgroundClick;
  const restaurantsRef = useRef(restaurants);
  restaurantsRef.current = restaurants;

  const updateVisibleCount = () => {
    const map = mapRef.current;
    if (!map) return;
    const bounds = map.getBounds();
    const center = map.getCenter();
    setMapCenter({ lat: center.lat, lng: center.lng });
    let count = 0;
    for (const r of restaurantsRef.current) {
      if (typeof r.lat === "number" && typeof r.lng === "number") {
        if (bounds.contains([r.lat, r.lng])) count++;
      }
    }
    setVisibleMarkerCount(count);
  };

  // 初始化 Leaflet 地圖
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [24.8, 121.2],
      zoom: 9,
      zoomControl: false,
      preferCanvas: true,
    });

    L.control.zoom({ position: "bottomright" }).addTo(map);

    transitNetworkLayerRef.current = L.layerGroup().addTo(map);
    routeLayerRef.current = L.layerGroup().addTo(map);
    markersLayerRef.current = L.layerGroup().addTo(map);
    gpsLayerRef.current = L.layerGroup().addTo(map);

    map.on("moveend zoomend", updateVisibleCount);
    map.on("click", (ev: L.LeafletMouseEvent) => {
      if (pickRef.current) {
        onPickCoordRef.current(ev.latlng.lat, ev.latlng.lng);
      } else {
        onBgClickRef.current?.();
      }
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // 切換底圖與自動容錯降級（OpenStreetMap 標準圖磚為主 -> Esri World Street Map 備援）
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }

    const cfg = BASE_LAYERS[baseLayer];
    const layer = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      ...(cfg.subdomains ? { subdomains: cfg.subdomains } : {}),
      maxZoom: 19,
    });

    let errCounter = 0;
    setTileErrorCount(0);
    layer.on("tileload", () => {
      errCounter = 0;
    });
    layer.on("tileerror", () => {
      errCounter++;
      setTileErrorCount(errCounter);
      if (errCounter >= 6 && baseLayer === "osm") {
        setBaseLayer("esri");
      }
    });

    layer.addTo(map);
    tileLayerRef.current = layer;
  }, [baseLayer]);

  // 繪製全台捷運／輕軌背景圖資（官方代表色）
  useEffect(() => {
    const layer = transitNetworkLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    if (!showTransitOverlay && !transitPlan) return;

    for (const line of TRANSIT_LINES) {
      if (line.isUnderConstruction && !includeFutureTransit) continue;
      const stationMap = new Map(line.stations.map((s) => [s.id, s]));

      const branchIds = new Set(
        (line.extraEdges ?? [])
          .flat()
          .filter((id) => id.endsWith("A") || id.startsWith("O5") || id.startsWith("V2"))
      );

      const mainCoords = line.stations
        .filter((s) => !branchIds.has(s.id))
        .map((s) => [s.lat, s.lng] as [number, number]);

      if (mainCoords.length >= 2) {
        L.polyline(mainCoords, {
          color: line.color,
          weight: transitPlan ? 3 : 4,
          opacity: line.isUnderConstruction ? 0.65 : transitPlan ? 0.45 : 0.8,
          dashArray: line.isUnderConstruction ? "6 6" : undefined,
        }).addTo(layer);
      }

      for (const [u, v] of line.extraEdges ?? []) {
        const su = stationMap.get(u);
        const sv = stationMap.get(v);
        if (su && sv) {
          L.polyline(
            [
              [su.lat, su.lng],
              [sv.lat, sv.lng],
            ],
            {
              color: line.color,
              weight: transitPlan ? 3 : 4,
              opacity: transitPlan ? 0.45 : 0.8,
            }
          ).addTo(layer);
        }
      }

      for (const st of line.stations) {
        L.circleMarker([st.lat, st.lng], {
          radius: st.hub ? 4.5 : 3,
          color: "#ffffff",
          weight: 1.5,
          fillColor: line.color,
          fillOpacity: transitPlan ? 0.6 : 0.9,
        })
          .bindTooltip(`${line.systemName} ${st.name} (${line.name})`, {
            direction: "top",
          })
          .addTo(layer);
      }
    }
  }, [showTransitOverlay, transitPlan, includeFutureTransit]);

  // 繪製餐廳標記（包含沿途 1km 琥珀橘 ★ ＋ 終點 1.5km 翡翠綠 ◆ 雙重雷達高亮）
  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    const alongMap = new Map(
      radarRestaurants.map((r) => [r.restaurant.id, r.distanceToRouteMeters])
    );
    const nearDestMap = new Map(
      destRadarRestaurants.map((r) => [r.restaurant.id, r.distanceToDestMeters])
    );

    for (const r of restaurants) {
      if (typeof r.lat !== "number" || typeof r.lng !== "number") continue;

      const isSelected = selectedRestaurant?.id === r.id;
      const alongDist = alongMap.get(r.id);
      const nearDestDist = nearDestMap.get(r.id);
      const isAlong = typeof alongDist === "number";
      const isNearDest = !isAlong && typeof nearDestDist === "number";
      const isRadar = isAlong || isNearDest;
      const color = getCategoryColor(r.types);

      const bgColor = isAlong ? "#f59e0b" : isNearDest ? "#10b981" : color;
      const symbol = isAlong ? "★" : isNearDest ? "◆" : "";

      const icon = L.divIcon({
        className: "",
        iconSize: isSelected ? [32, 32] : isRadar ? [28, 28] : [22, 22],
        iconAnchor: isSelected ? [16, 16] : isRadar ? [14, 14] : [11, 11],
        html: `<div class="${isRadar ? "radar-highlight-pin" : ""}" style="
          width:${isSelected ? 30 : isRadar ? 26 : 20}px;
          height:${isSelected ? 30 : isRadar ? 26 : 20}px;
          border-radius:9999px;
          background:${bgColor};
          border:${isSelected ? "4px solid #1c1917" : "2.5px solid #ffffff"};
          box-shadow:0 2px 6px rgba(0,0,0,0.35);
          display:flex;align-items:center;justify-content:center;
          color:#fff;font-size:${isSelected ? 12 : 10}px;font-weight:700;
        ">${symbol}</div>`,
      });

      const marker = L.marker([r.lat, r.lng], {
        icon,
        zIndexOffset: isSelected ? 1000 : isRadar ? 500 : 0,
      });

      const tipExtra = isAlong
        ? `（沿途距路線 ${formatDistance(alongDist!)}）`
        : isNearDest
        ? `（距終點 ${formatDistance(nearDestDist!)}）`
        : "";

      marker.bindTooltip(`${r.name}${tipExtra}`, { direction: "top", offset: [0, -8] });

      marker.on("click", () => {
        if (!pickRef.current) {
          onSelectRestaurant(r);
        }
      });

      marker.addTo(layer);
    }

    updateVisibleCount();
  }, [restaurants, selectedRestaurant, radarRestaurants, destRadarRestaurants, onSelectRestaurant]);

  // 繪製 GPS 藍點、誤差圈與方向角箭頭
  useEffect(() => {
    const layer = gpsLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!gpsPosition) return;

    if (typeof gpsPosition.accuracy === "number" && gpsPosition.accuracy > 0) {
      L.circle([gpsPosition.lat, gpsPosition.lng], {
        radius: Math.min(gpsPosition.accuracy, 500),
        color: "#3b82f6",
        weight: 1,
        fillColor: "#60a5fa",
        fillOpacity: 0.16,
      }).addTo(layer);
    }

    const headingAngle =
      typeof gpsPosition.heading === "number" && !Number.isNaN(gpsPosition.heading)
        ? gpsPosition.heading
        : null;

    const gpsIcon = L.divIcon({
      className: "",
      iconSize: [28, 28],
      iconAnchor: [14, 14],
      html: `<div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
        ${
          headingAngle !== null
            ? `<div style="position:absolute;inset:0;transform:rotate(${headingAngle}deg);display:flex;justify-content:center;">
                 <div style="width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-bottom:10px solid #1d4ed8;margin-top:-4px;"></div>
               </div>`
            : ""
        }
        <div class="gps-blue-dot"></div>
      </div>`,
    });

    L.marker([gpsPosition.lat, gpsPosition.lng], {
      icon: gpsIcon,
      zIndexOffset: 2000,
    })
      .bindTooltip("我的目前位置", { direction: "top" })
      .addTo(layer);
  }, [gpsPosition]);

  // 繪製道路導航路徑或捷運轉乘路徑
  useEffect(() => {
    const layer = routeLayerRef.current;
    const map = mapRef.current;
    if (!layer || !map) return;
    layer.clearLayers();

    if (roadRoute && roadRoute.coordinates.length >= 2) {
      // 外框陰影線 + 主路徑線
      L.polyline(roadRoute.coordinates, {
        color: "#ffffff",
        weight: 9,
        opacity: 0.85,
      }).addTo(layer);

      const routeLine = L.polyline(roadRoute.coordinates, {
        color: roadRoute.mode === "motorcycle" ? "#ea580c" : "#2563eb",
        weight: 5,
        opacity: 0.95,
      }).addTo(layer);

      // 標示目前這一步的轉彎位置
      const currStep = roadRoute.steps[activeStepIndex];
      if (currStep) {
        L.circleMarker([currStep.lat, currStep.lng], {
          radius: 9,
          color: "#ffffff",
          weight: 3,
          fillColor: "#16a34a",
          fillOpacity: 1,
        })
          .bindTooltip(`目前步驟：${currStep.instruction}`, { direction: "top" })
          .addTo(layer);
      }

      if (activeStepIndex === 0) {
        map.fitBounds(routeLine.getBounds(), { padding: [48, 48] });
      }
    } else if (transitPlan) {
      const boundsPoints: [number, number][] = [
        ...transitPlan.walkToStartLine,
        ...transitPlan.walkFromEndLine,
      ];

      L.polyline(transitPlan.walkToStartLine, {
        color: "#475569",
        weight: 4,
        dashArray: "6 6",
      }).addTo(layer);

      L.polyline(transitPlan.walkFromEndLine, {
        color: "#475569",
        weight: 4,
        dashArray: "6 6",
      }).addTo(layer);

      for (const seg of transitPlan.segments) {
        const coords = seg.stations.map((s) => [s.lat, s.lng] as [number, number]);
        boundsPoints.push(...coords);
        L.polyline(coords, {
          color: seg.lineColor,
          weight: 7,
          opacity: 0.95,
        }).addTo(layer);
      }

      for (const tr of transitPlan.transfers) {
        L.circleMarker([tr.lat, tr.lng], {
          radius: 8,
          color: "#1e1b4b",
          weight: 3,
          fillColor: "#ffffff",
          fillOpacity: 1,
        })
          .bindTooltip(`轉乘站：${tr.stationName}（${tr.fromLine} → ${tr.toLine}）`, {
            permanent: true,
            direction: "top",
          })
          .addTo(layer);
      }

      if (boundsPoints.length >= 2) {
        map.fitBounds(L.latLngBounds(boundsPoints), { padding: [50, 50] });
      }
    }

    // 繪製 A（起點）與 B（終點）標記
    if (routeOrigin) {
      const aIcon = L.divIcon({
        className: "",
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        html: `<div style="width:28px;height:28px;border-radius:9999px;background:#2563eb;border:3px solid #fff;color:#fff;font-size:12px;font-weight:800;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,0.35);">A</div>`,
      });
      L.marker([routeOrigin.lat, routeOrigin.lng], { icon: aIcon, zIndexOffset: 1500 })
        .bindTooltip(`起點：${routeOrigin.label}`, { direction: "top" })
        .addTo(layer);
    }

    if (routeDest) {
      const bIcon = L.divIcon({
        className: "",
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        html: `<div style="width:28px;height:28px;border-radius:9999px;background:#dc2626;border:3px solid #fff;color:#fff;font-size:12px;font-weight:800;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,0.35);">B</div>`,
      });
      L.marker([routeDest.lat, routeDest.lng], { icon: bIcon, zIndexOffset: 1500 })
        .bindTooltip(`終點：${routeDest.label}`, { direction: "top" })
        .addTo(layer);
    }
  }, [roadRoute, transitPlan, activeStepIndex, routeOrigin, routeDest]);

  // 飛至指定地點
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyTarget) return;
    map.flyTo([flyTarget.lat, flyTarget.lng], flyTarget.zoom ?? 14, {
      duration: 0.85,
    });
  }, [flyTarget]);

  // Fit all 餐廳邊界
  useEffect(() => {
    const map = mapRef.current;
    if (!map || fitAllNonce === 0) return;
    const pts = restaurants
      .filter((r) => typeof r.lat === "number" && typeof r.lng === "number")
      .map((r) => [r.lat!, r.lng!] as [number, number]);
    if (pts.length > 0) {
      map.flyToBounds(L.latLngBounds(pts), { padding: [40, 40], duration: 0.8 });
    }
  }, [fitAllNonce, restaurants]);

  // 若目前視野內無餐廳，自動計算距離畫面中心最近的 3 間店與方位角
  const nearestThreeFromCenter = useMemo(() => {
    if (visibleMarkerCount > 0) return [];
    const pool = restaurants.length > 0 ? restaurants : allRestaurants;
    return findNearestRestaurants(mapCenter.lat, mapCenter.lng, pool, 3);
  }, [visibleMarkerCount, mapCenter, restaurants, allRestaurants]);

  const cycleBaseLayer = () => {
    setBaseLayer((prev) => (prev === "osm" ? "esri" : "osm"));
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-stone-200">
      <div
        ref={mapContainerRef}
        className={`h-full w-full ${isPickingAny ? "cursor-crosshair" : ""}`}
      />

      {/* 點地圖補標或設為起點／終點提示條 */}
      {isPickingAny && (
        <div className="absolute left-1/2 top-3 z-[600] -translate-x-1/2 flex items-center gap-3 rounded-2xl border border-orange-400 bg-orange-600 px-4 py-2 text-xs font-bold text-white shadow-xl whitespace-nowrap">
          <span>
            {pickingUnresolved
              ? `請點擊地圖標記「${pickingUnresolved.name}」位置`
              : pickingRouteTarget === "start"
              ? "請點擊地圖設定路線「起點 (A)」"
              : "請點擊地圖設定路線「終點 (B)」"}
          </span>
          <button
            type="button"
            onClick={onCancelMapPick}
            className="rounded-lg bg-white/20 px-2 py-0.5 hover:bg-white/30"
          >
            取消
          </button>
        </div>
      )}

      {/* 右上角圖層切換與捷運圖資開關 */}
      <div className="absolute right-3 top-3 z-[500] flex flex-col gap-1.5 items-end">
        <button
          type="button"
          onClick={cycleBaseLayer}
          className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white/95 px-2.5 py-1.5 text-[11px] font-semibold text-stone-800 shadow-md backdrop-blur hover:bg-white"
        >
          <Layers className="h-3.5 w-3.5 text-orange-600" />
          底圖：{BASE_LAYERS[baseLayer].name}
          {tileErrorCount >= 6 && "（已自動備援）"}
        </button>

        <button
          type="button"
          onClick={onToggleTransitOverlay}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold shadow-md backdrop-blur transition ${
            showTransitOverlay
              ? "border-indigo-300 bg-indigo-600 text-white"
              : "border-stone-200 bg-white/95 text-stone-800 hover:bg-white"
          }`}
        >
          <MapIcon className="h-3.5 w-3.5" />
          全台捷運／輕軌線網
        </button>
      </div>

      {/* 地圖視野內無餐廳時的智慧引導浮層 */}
      {visibleMarkerCount === 0 && !isPickingAny && (
        <div className="absolute left-1/2 top-16 z-[500] w-[92%] max-w-sm -translate-x-1/2 rounded-2xl border border-stone-200 bg-white/95 p-3.5 shadow-xl backdrop-blur">
          <div className="text-xs font-bold text-stone-900">
            這個範圍內沒有你存過的餐廳
          </div>
          <p className="mt-0.5 text-[11px] text-stone-500">
            為你找出距離目前畫面中心最近的 3 間餐廳：
          </p>
          <div className="mt-2 space-y-1.5">
            {nearestThreeFromCenter.map(({ restaurant, distanceMeters, bearingLabel, bearingArrow }) => (
              <div
                key={restaurant.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-stone-100 bg-stone-50 px-2.5 py-1.5 text-xs"
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold text-stone-900">{restaurant.name}</div>
                  <div className="text-[11px] text-stone-500">
                    {bearingArrow} {bearingLabel}方 · {formatDistance(distanceMeters)}（{restaurant.city}）
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onSelectRestaurant(restaurant);
                    if (mapRef.current && restaurant.lat && restaurant.lng) {
                      mapRef.current.flyTo([restaurant.lat, restaurant.lng], 15, { duration: 0.8 });
                    }
                  }}
                  className="shrink-0 rounded-lg bg-orange-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-orange-700"
                >
                  飛過去
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 左下角快捷浮動按鈕列（手機版動態避開底部抽屜與導航 Peek Sheet，避免任何遮擋） */}
      <div
        className={`absolute left-3 z-[500] flex flex-wrap gap-1.5 max-w-[calc(100%-72px)] transition-all duration-300 ${
          mobileBottomMode === "expanded"
            ? "hidden lg:flex lg:bottom-4"
            : mobileBottomMode === "navPeek"
            ? "bottom-[138px] lg:bottom-4"
            : "bottom-[88px] lg:bottom-4"
        }`}
      >
        <button
          type="button"
          onClick={onActionShowAll}
          className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-white/95 px-3 py-1.5 text-xs font-semibold text-stone-800 shadow-md hover:bg-white active:scale-95"
        >
          <Sparkles className="h-3.5 w-3.5 text-orange-600" />
          全部餐廳
        </button>
        <button
          type="button"
          onClick={onActionNearby}
          className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-white/95 px-3 py-1.5 text-xs font-semibold text-stone-800 shadow-md hover:bg-white active:scale-95"
        >
          <Compass className="h-3.5 w-3.5 text-blue-600" />
          附近的店
        </button>
        <button
          type="button"
          onClick={onActionNearest}
          className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-white/95 px-3 py-1.5 text-xs font-semibold text-stone-800 shadow-md hover:bg-white active:scale-95"
        >
          <Navigation className="h-3.5 w-3.5 text-emerald-600" />
          回到最近的店
        </button>
        <button
          type="button"
          onClick={onActionMyLocation}
          className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-3 py-1.5 text-xs font-bold text-white shadow-md hover:bg-blue-700 active:scale-95"
        >
          <LocateFixed className="h-3.5 w-3.5" />
          ◎ 我的位置
        </button>
      </div>
    </div>
  );
}
