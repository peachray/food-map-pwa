"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Filter,
  MapPin,
  Route,
  Search,
  Smartphone,
  Utensils,
  X,
} from "lucide-react";
import {
  FOOD_TYPES,
  type GeoPoint,
  type GpsState,
  type Restaurant,
  type RestaurantDataset,
  type RoadRouteResult,
  type RouteEndpoint,
  type TransitPlan,
  type TransportMode,
  type UnresolvedRestaurant,
} from "@/types/restaurant";
import {
  detectInAppBrowser,
  detectIsMobile,
  requestSinglePosition,
  startGpsWatch,
} from "@/lib/geolocation";
import {
  findNearestRestaurants,
  findRestaurantsAlongRoute,
  findRestaurantsNearDestination,
  formatDistance,
  haversineMeters,
} from "@/lib/geo";
import { planRoadRoute, speakTurnInstruction } from "@/lib/routing";
import { planTransitRoute } from "@/lib/transitRouter";
import { detectIncognitoLikely, safeGetItem, safeSetItem } from "@/lib/storage";
import GpsDiagnosticBar from "@/components/GpsDiagnosticBar";
import RestaurantDetail from "@/components/RestaurantDetail";
import NavigationPanel, { type NavTabKey } from "@/components/NavigationPanel";
import NavFocusTopBar from "@/components/NavFocusTopBar";
import DraggableBottomSheet from "@/components/DraggableBottomSheet";
import RoutePlannerModal from "@/components/RoutePlannerModal";
import UnresolvedModal from "@/components/UnresolvedModal";

const MapView = dynamic(() => import("@/components/MapView"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-stone-100 text-sm text-stone-500">
      正在載入免費高品質地圖圖層…
    </div>
  ),
});

const APP_VERSION = "v18 - Native PWA Edition";

const CITY_CENTERS: Record<string, { lat: number; lng: number; zoom: number }> = {
  台北市: { lat: 25.047, lng: 121.535, zoom: 12 },
  新北市: { lat: 25.012, lng: 121.465, zoom: 11 },
  桃園市: { lat: 24.993, lng: 121.298, zoom: 11 },
  新竹市: { lat: 24.805, lng: 120.971, zoom: 12 },
  台中市: { lat: 24.161, lng: 120.665, zoom: 12 },
  彰化縣: { lat: 24.001, lng: 120.545, zoom: 11 },
  台南市: { lat: 22.999, lng: 120.212, zoom: 12 },
  高雄市: { lat: 22.631, lng: 120.302, zoom: 12 },
};

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const PATCHES_STORAGE_KEY = "unresolved_coord_patches_v1";

export default function FoodMapApp() {
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [unresolved, setUnresolved] = useState<UnresolvedRestaurant[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);

  // 搜尋與極簡篩選狀態（無痕模式 100% 記憶體相容）
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedType, setSelectedType] = useState<string>("全部");
  const [selectedCity, setSelectedCity] = useState<string>("全部");
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);

  const [selectedRestaurant, setSelectedRestaurant] = useState<Restaurant | null>(null);
  const [mobileBrowseExpanded, setMobileBrowseExpanded] = useState(false);

  // GPS 原生定位狀態
  const [gps, setGps] = useState<GpsState>({
    status: "idle",
    position: null,
    errorCode: null,
    errorMessage: null,
    isMobile: false,
    inAppBrowser: null,
    isIncognitoLikely: false,
  });
  const stopWatchRef = useRef<(() => void) | null>(null);

  // 任意起訖點 A → B 路線規劃面板狀態
  const [plannerOpen, setPlannerOpen] = useState(false);
  const [draftStart, setDraftStart] = useState<RouteEndpoint | null>(null);
  const [draftEnd, setDraftEnd] = useState<RouteEndpoint | null>(null);
  const [pickingRouteTarget, setPickingRouteTarget] = useState<"start" | "end" | null>(null);

  // 導航專注模式與底部抽屜狀態
  const [navOrigin, setNavOrigin] = useState<RouteEndpoint | null>(null);
  const [navDest, setNavDest] = useState<RouteEndpoint | null>(null);
  const [navMode, setNavMode] = useState<TransportMode>("motorcycle");
  const [navSheetExpanded, setNavSheetExpanded] = useState(false); // 預設 Peek Mode (~15% 高度)
  const [navActiveTab, setNavActiveTab] = useState<NavTabKey>("steps");
  const [roadRoute, setRoadRoute] = useState<RoadRouteResult | null>(null);
  const [transitPlan, setTransitPlan] = useState<TransitPlan | null>(null);
  const [isRouting, setIsRouting] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [waypoints, setWaypoints] = useState<Restaurant[]>([]);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [lastSpokenStep, setLastSpokenStep] = useState<number>(-1);
  const [showTransitOverlay, setShowTransitOverlay] = useState(false);
  const [includeFutureTransit, setIncludeFutureTransit] = useState(false);

  // 地圖視角控制
  const [flyTarget, setFlyTarget] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    nonce: number;
  } | null>(null);
  const [fitAllNonce, setFitAllNonce] = useState(0);

  // 待確認座標 Modal 與手動點地圖補標
  const [unresolvedOpen, setUnresolvedOpen] = useState(false);
  const [pickingUnresolved, setPickingUnresolved] = useState<UnresolvedRestaurant | null>(null);

  // PWA 安裝提示
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosInstallTip, setShowIosInstallTip] = useState(false);

  // 初始化：註冊 Service Worker、偵測瀏覽器環境、載入餐廳資料庫與無痕補標紀錄
  useEffect(() => {
    const isMobile = detectIsMobile();
    const inAppBrowser = detectInAppBrowser();
    setGps((prev) => ({ ...prev, isMobile, inAppBrowser }));

    detectIncognitoLikely().then((isIncognitoLikely) => {
      setGps((prev) => ({ ...prev, isIncognitoLikely }));
    });

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register(`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/sw.js`).catch(() => {
        // 離線或受限環境安全略過
      });
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);

    async function loadDataset() {
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/data/restaurants.json`, { cache: "no-cache" });
        if (!res.ok) throw new Error(`載入餐廳資料失敗 (HTTP ${res.status})`);
        const data = (await res.json()) as RestaurantDataset;

        const patches = await safeGetItem<
          Record<string, { lat: number; lng: number; address?: string }>
        >(PATCHES_STORAGE_KEY, {});

        const patchedRestaurants = data.restaurants.map((r) => {
          const p = patches[r.id];
          if (p) {
            return {
              ...r,
              lat: p.lat,
              lng: p.lng,
              address: p.address ?? r.address,
              userPatched: true,
            };
          }
          return r;
        });

        const patchedUnresolved = data.unresolved.map((u) => {
          const p =
            patches[u.id] ||
            (u.linked_restaurant_id ? patches[u.linked_restaurant_id] : undefined);
          if (p) {
            return {
              ...u,
              resolvedLat: p.lat,
              resolvedLng: p.lng,
              resolvedAddress: p.address ?? null,
            };
          }
          return u;
        });

        for (const u of patchedUnresolved) {
          if (
            !u.linked_restaurant_id &&
            typeof u.resolvedLat === "number" &&
            typeof u.resolvedLng === "number" &&
            !patchedRestaurants.some((r) => r.id === u.id)
          ) {
            patchedRestaurants.push({
              id: u.id,
              name: u.name,
              address: u.resolvedAddress ?? `${u.city ?? ""} ${u.district ?? ""}`.trim(),
              district: u.district,
              city: u.city,
              lat: u.resolvedLat,
              lng: u.resolvedLng,
              confidence: "medium",
              types: ["甜點/咖啡"],
              price: null,
              ig_url: u.ig_url,
              post_type: "reel",
              summary: u.summary,
              top_reviews: [],
              likes: null,
              comments: null,
              sources: [],
              userPatched: true,
            });
          }
        }

        setRestaurants(patchedRestaurants);
        setUnresolved(patchedUnresolved);
      } catch (err) {
        setDataError(err instanceof Error ? err.message : "無法載入餐廳資料");
      } finally {
        setLoadingData(false);
      }
    }

    loadDataset();

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      if (stopWatchRef.current) stopWatchRef.current();
    };
  }, []);

  // 主動觸發原生定位並啟動 watchPosition 持續追蹤
  const handleRequestLocate = useCallback(async (): Promise<GeoPoint | null> => {
    setGps((prev) => ({ ...prev, status: "locating", errorCode: null, errorMessage: null }));
    try {
      const point = await requestSinglePosition(gps.isMobile);
      setGps((prev) => ({
        ...prev,
        status: "tracking",
        position: point,
        errorCode: null,
        errorMessage: null,
      }));

      setFlyTarget({ lat: point.lat, lng: point.lng, zoom: 14, nonce: Date.now() });

      if (stopWatchRef.current) stopWatchRef.current();
      stopWatchRef.current = startGpsWatch(gps.isMobile, {
        onPosition: (updated) => {
          setGps((prev) => ({
            ...prev,
            status: "tracking",
            position: updated,
            errorCode: null,
            errorMessage: null,
          }));
        },
        onError: (code, message) => {
          setGps((prev) => ({
            ...prev,
            status: prev.position ? "tracking" : "error",
            errorCode: code,
            errorMessage: message,
          }));
        },
      });

      return point;
    } catch (err) {
      const e = err as { code?: GpsState["errorCode"]; message?: string };
      setGps((prev) => ({
        ...prev,
        status: "error",
        errorCode: e.code ?? "POSITION_UNAVAILABLE",
        errorMessage: e.message ?? "定位失敗，請檢查裝置權限。",
      }));
      return null;
    }
  }, [gps.isMobile]);

  // 計算各縣市即時店家數量
  const cityCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const r of restaurants) {
      const c = r.city || "待確認縣市";
      counts[c] = (counts[c] || 0) + 1;
    }
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [restaurants]);

  // 即時關鍵字搜尋 + 類型 + 縣市雙重篩選
  const filteredRestaurants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return restaurants.filter((r) => {
      if (selectedType !== "全部" && !r.types.includes(selectedType)) {
        return false;
      }
      if (selectedCity !== "全部") {
        const c = r.city || "待確認縣市";
        if (c !== selectedCity) return false;
      }
      if (!q) return true;
      const haystack = [
        r.name,
        r.address ?? "",
        r.city ?? "",
        r.district ?? "",
        r.summary ?? "",
        r.types.join(" "),
        (r.top_reviews ?? []).join(" "),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [restaurants, selectedType, selectedCity, searchQuery]);

  // 目前有效的導航起點座標（若起點為 GPS 則跟隨即時 GPS；若為自訂地標／起點則採用起點座標）
  const activeOriginPoint: GeoPoint | null = useMemo(() => {
    if (navOrigin) {
      if (navOrigin.kind === "gps" && gps.position) {
        return gps.position;
      }
      return { lat: navOrigin.lat, lng: navOrigin.lng };
    }
    return gps.position;
  }, [navOrigin, gps.position]);

  // 計算路徑核心函式（支援任意 A → B 起訖點）
  const computeAndSetRoute = useCallback(
    async (
      originPt: GeoPoint,
      destEndpoint: RouteEndpoint,
      mode: TransportMode,
      wps: Restaurant[],
      futureTransit: boolean
    ) => {
      setIsRouting(true);
      setRouteError(null);

      try {
        if (mode === "transit") {
          setRoadRoute(null);
          const plan = planTransitRoute(
            originPt,
            { lat: destEndpoint.lat, lng: destEndpoint.lng, name: destEndpoint.label },
            futureTransit
          );
          setTransitPlan(plan);
        } else {
          setTransitPlan(null);
          const res = await planRoadRoute(
            originPt,
            { lat: destEndpoint.lat, lng: destEndpoint.lng },
            mode,
            wps
          );
          setRoadRoute(res);
          setLastSpokenStep(-1);
        }
      } catch (err) {
        setRouteError(
          err instanceof Error
            ? `路線規劃失敗：${err.message}，可使用下方 Google Maps 按鈕。`
            : "路線規劃失敗，請稍後再試。"
        );
      } finally {
        setIsRouting(false);
      }
    },
    []
  );

  // 從餐廳詳情一鍵啟動導航（以目前 GPS 位置為起點，進入極簡專注模式＋Peek Mode）
  const startNavigationToRestaurant = useCallback(
    async (dest: Restaurant, mode: TransportMode) => {
      if (typeof dest.lat !== "number" || typeof dest.lng !== "number") return;
      const destEp: RouteEndpoint = {
        label: dest.name,
        lat: dest.lat,
        lng: dest.lng,
        kind: "restaurant",
        restaurantId: dest.id,
      };
      setNavDest(destEp);
      setNavMode(mode);
      setWaypoints([]);
      setSelectedRestaurant(null);
      setFilterPanelOpen(false);
      setNavSheetExpanded(false); // 手機預設 Peek Mode (~15% 高度)
      setNavActiveTab("steps");

      let origin = gps.position;
      if (!origin) {
        origin = await handleRequestLocate();
      }

      if (!origin) {
        setNavOrigin(null);
        setRouteError(
          "尚未取得真實 GPS 起點：請允許定位權限，或點「路線規劃 (A → B)」手動指定起點。"
        );
        return;
      }

      const originEp: RouteEndpoint = {
        label: "我的目前 GPS 位置",
        lat: origin.lat,
        lng: origin.lng,
        kind: "gps",
      };
      setNavOrigin(originEp);
      await computeAndSetRoute(origin, destEp, mode, [], includeFutureTransit);
    },
    [gps.position, handleRequestLocate, computeAndSetRoute, includeFutureTransit]
  );

  // 從 A → B 路線規劃面板啟動導航
  const handleStartCustomPlan = async () => {
    if (!draftStart || !draftEnd) return;
    setPlannerOpen(false);
    setFilterPanelOpen(false);
    setSelectedRestaurant(null);
    setNavOrigin(draftStart);
    setNavDest(draftEnd);
    setWaypoints([]);
    setNavSheetExpanded(false); // 手機預設 Peek Mode
    setNavActiveTab("steps");

    await computeAndSetRoute(
      { lat: draftStart.lat, lng: draftStart.lng },
      draftEnd,
      navMode,
      [],
      includeFutureTransit
    );
  };

  // 切換運具或增減順路停靠點時重算路線
  const handleModeChange = (mode: TransportMode) => {
    setNavMode(mode);
    if (navDest && activeOriginPoint) {
      computeAndSetRoute(activeOriginPoint, navDest, mode, waypoints, includeFutureTransit);
    }
  };

  const handleAddWaypoint = (wp: Restaurant) => {
    if (!navDest || waypoints.some((w) => w.id === wp.id)) return;
    const next = [...waypoints, wp];
    setWaypoints(next);
    if (activeOriginPoint && navMode !== "transit") {
      computeAndSetRoute(activeOriginPoint, navDest, navMode, next, includeFutureTransit);
    }
  };

  const handleRemoveWaypoint = (id: string) => {
    const next = waypoints.filter((w) => w.id !== id);
    setWaypoints(next);
    if (activeOriginPoint && navDest && navMode !== "transit") {
      computeAndSetRoute(activeOriginPoint, navDest, navMode, next, includeFutureTransit);
    }
  };

  // 即時導航追蹤：隨 GPS 藍點移動自動計算目前步驟、剩餘距離時間與語音播報
  const { activeStepIndex, remainingDistanceMeters, remainingDurationSeconds } = useMemo(() => {
    if (!roadRoute || roadRoute.steps.length === 0) {
      return {
        activeStepIndex: 0,
        remainingDistanceMeters: 0,
        remainingDurationSeconds: 0,
      };
    }
    if (!gps.position) {
      return {
        activeStepIndex: 0,
        remainingDistanceMeters: roadRoute.totalDistanceMeters,
        remainingDurationSeconds: roadRoute.totalDurationSeconds,
      };
    }

    let closestIdx = 0;
    let minD = Infinity;
    for (let i = 0; i < roadRoute.steps.length; i++) {
      const s = roadRoute.steps[i];
      const d = haversineMeters(gps.position.lat, gps.position.lng, s.lat, s.lng);
      if (d < minD) {
        minD = d;
        closestIdx = i;
      }
    }

    let remDist = 0;
    let remDur = 0;
    for (let i = closestIdx; i < roadRoute.steps.length; i++) {
      remDist += roadRoute.steps[i].distanceMeters;
      remDur += roadRoute.steps[i].durationSeconds;
    }

    return {
      activeStepIndex: closestIdx,
      remainingDistanceMeters: remDist,
      remainingDurationSeconds: remDur,
    };
  }, [roadRoute, gps.position]);

  // 語音播報觸發
  useEffect(() => {
    if (!voiceEnabled || !roadRoute) return;
    const step = roadRoute.steps[activeStepIndex];
    if (step && activeStepIndex !== lastSpokenStep) {
      setLastSpokenStep(activeStepIndex);
      speakTurnInstruction(step.instruction);
    }
  }, [voiceEnabled, roadRoute, activeStepIndex, lastSpokenStep]);

  // 雙重美食雷達 1：沿途順路美食（距規劃路線 1 公里內）
  const radarRestaurants = useMemo(() => {
    if (!navDest) return [];
    const exclude = new Set<string>(waypoints.map((w) => w.id));
    if (navDest.restaurantId) exclude.add(navDest.restaurantId);
    if (navOrigin?.restaurantId) exclude.add(navOrigin.restaurantId);

    if (navMode !== "transit" && roadRoute && roadRoute.coordinates.length >= 2) {
      return findRestaurantsAlongRoute(roadRoute.coordinates, restaurants, exclude, 1000);
    }
    if (navMode === "transit" && transitPlan && transitPlan.segments.length > 0) {
      const transitCoords = transitPlan.segments.flatMap((seg) =>
        seg.stations.map((s) => [s.lat, s.lng] as [number, number])
      );
      return findRestaurantsAlongRoute(transitCoords, restaurants, exclude, 1000);
    }
    return [];
  }, [navDest, navOrigin, navMode, roadRoute, transitPlan, restaurants, waypoints]);

  // 雙重美食雷達 2：終點附近美食（距終點 1.5 公里內）
  const destRadarRestaurants = useMemo(() => {
    if (!navDest) return [];
    const exclude = new Set<string>(waypoints.map((w) => w.id));
    if (navDest.restaurantId) exclude.add(navDest.restaurantId);
    return findRestaurantsNearDestination(navDest.lat, navDest.lng, restaurants, exclude, 1500);
  }, [navDest, restaurants, waypoints]);

  // 儲存補標座標
  const handleResolveCoords = async (
    item: UnresolvedRestaurant,
    lat: number,
    lng: number,
    address?: string
  ) => {
    const patches = await safeGetItem<
      Record<string, { lat: number; lng: number; address?: string }>
    >(PATCHES_STORAGE_KEY, {});
    patches[item.id] = { lat, lng, address };
    if (item.linked_restaurant_id) {
      patches[item.linked_restaurant_id] = { lat, lng, address };
    }
    await safeSetItem(PATCHES_STORAGE_KEY, patches);

    setUnresolved((prev) =>
      prev.map((u) =>
        u.id === item.id
          ? { ...u, resolvedLat: lat, resolvedLng: lng, resolvedAddress: address ?? null }
          : u
      )
    );

    setRestaurants((prev) => {
      const targetId = item.linked_restaurant_id || item.id;
      const exists = prev.some((r) => r.id === targetId);
      if (exists) {
        return prev.map((r) =>
          r.id === targetId
            ? { ...r, lat, lng, address: address ?? r.address, userPatched: true }
            : r
        );
      }
      return [
        ...prev,
        {
          id: item.id,
          name: item.name,
          address: address ?? `${item.city ?? ""} ${item.district ?? ""}`.trim(),
          district: item.district,
          city: item.city,
          lat,
          lng,
          confidence: "medium",
          types: ["甜點/咖啡"],
          price: null,
          ig_url: item.ig_url,
          post_type: "reel",
          summary: item.summary,
          top_reviews: [],
          likes: null,
          comments: null,
          sources: [],
          userPatched: true,
        },
      ];
    });

    setPickingUnresolved(null);
    setFlyTarget({ lat, lng, zoom: 15, nonce: Date.now() });
  };

  // 統一處理地圖點擊（補標座標 OR 設定路線起終點）
  const handleMapPickCoord = (lat: number, lng: number) => {
    if (pickingUnresolved) {
      handleResolveCoords(pickingUnresolved, lat, lng);
      return;
    }
    if (pickingRouteTarget === "start") {
      setDraftStart({
        label: `地圖自訂起點 (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
        lat,
        lng,
        kind: "map",
      });
      setPickingRouteTarget(null);
      setPlannerOpen(true);
      return;
    }
    if (pickingRouteTarget === "end") {
      setDraftEnd({
        label: `地圖自訂終點 (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
        lat,
        lng,
        kind: "map",
      });
      setPickingRouteTarget(null);
      setPlannerOpen(true);
    }
  };

  const handleInstallPwa = async () => {
    if (installPrompt) {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === "accepted") setInstallPrompt(null);
    } else {
      setShowIosInstallTip((v) => !v);
    }
  };

  const handleActionShowAll = () => {
    setSelectedType("全部");
    setSelectedCity("全部");
    setSearchQuery("");
    setFilterPanelOpen(false);
    setFitAllNonce((n) => n + 1);
  };

  const handleActionNearby = async () => {
    const pos = gps.position ?? (await handleRequestLocate());
    if (pos) {
      setFlyTarget({ lat: pos.lat, lng: pos.lng, zoom: 14, nonce: Date.now() });
    }
  };

  const handleActionNearest = async () => {
    const pos = gps.position ?? (await handleRequestLocate());
    if (!pos) return;
    const nearest = findNearestRestaurants(pos.lat, pos.lng, filteredRestaurants, 1)[0];
    if (nearest && nearest.restaurant.lat && nearest.restaurant.lng) {
      setSelectedRestaurant(nearest.restaurant);
      if (!navDest) setMobileBrowseExpanded(true);
      setFlyTarget({
        lat: nearest.restaurant.lat,
        lng: nearest.restaurant.lng,
        zoom: 15,
        nonce: Date.now(),
      });
    }
  };

  const handleExitNavigation = () => {
    setNavDest(null);
    setNavOrigin(null);
    setRoadRoute(null);
    setTransitPlan(null);
    setWaypoints([]);
    setRouteError(null);
    setNavSheetExpanded(false);
  };

  const pendingUnresolvedCount = unresolved.filter(
    (u) => typeof u.resolvedLat !== "number"
  ).length;

  const activeFilterCount =
    (selectedType !== "全部" ? 1 : 0) + (selectedCity !== "全部" ? 1 : 0);

  const isNavigating = Boolean(navDest);

  // 計算手機版底部層級狀態，供 MapView 精準避讓浮動按鈕
  const mobileBottomMode: "collapsed" | "navPeek" | "expanded" = isNavigating
    ? navSheetExpanded
      ? "expanded"
      : "navPeek"
    : mobileBrowseExpanded || Boolean(selectedRestaurant)
    ? "expanded"
    : "collapsed";

  const currentStepObj = roadRoute?.steps[activeStepIndex];

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-stone-50">
      {/* ==================== 1. 頂部區域：導航專注模式 OR 極簡單行工具列 ==================== */}
      {isNavigating && navDest ? (
        <NavFocusTopBar
          origin={activeOriginPoint}
          destination={navDest}
          mode={navMode}
          onModeChange={handleModeChange}
          roadRoute={roadRoute}
          transitPlan={transitPlan}
          isRouting={isRouting}
          activeStepIndex={activeStepIndex}
          remainingDistanceMeters={remainingDistanceMeters}
          remainingDurationSeconds={remainingDurationSeconds}
          voiceEnabled={voiceEnabled}
          onToggleVoice={() => setVoiceEnabled((v) => !v)}
          waypoints={waypoints}
          onExitNavigation={handleExitNavigation}
        />
      ) : (
        <header className="relative shrink-0 border-b border-stone-200 bg-white px-2.5 py-2 shadow-sm z-30">
          {/* LINE / IG / FB 內建瀏覽器警告橫幅（僅在內建瀏覽器環境出現） */}
          {gps.inAppBrowser && (
            <div className="mb-1.5 flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-[11px] text-amber-950">
              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span>
                偵測到 <strong>{gps.inAppBrowser} 內建瀏覽器</strong>，請改用 Safari／Chrome
                外部瀏覽器開啟以正常使用 GPS 與安裝 PWA。
              </span>
            </div>
          )}

          {/* 極簡單行工具列：搜尋框 + 篩選條件按鈕 + 路線規劃 (A→B) 按鈕 */}
          <div className="flex items-center gap-1.5">
            <div
              title={`台灣私房美食地圖導航 ${APP_VERSION}`}
              className="flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-orange-600 px-2.5 text-white shadow-sm"
            >
              <Utensils className="h-4 w-4" />
              <span className="hidden sm:inline text-xs font-extrabold tracking-tight">
                美食地圖
              </span>
              <span className="rounded bg-white/20 px-1 py-0.5 text-[10px] font-bold">
                v18
              </span>
            </div>

            <div className="relative flex-1 min-w-0">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜店名、舒芙蕾、地區或評價…"
                className="h-9 w-full rounded-xl border border-stone-300 bg-stone-50 pl-8 pr-2.5 text-xs text-stone-900 placeholder:text-stone-400 focus:border-orange-500 focus:bg-white focus:outline-none"
              />
            </div>

            {/* 篩選條件按鈕（顯示選中數量與點擊彈出面板） */}
            <button
              type="button"
              onClick={() => setFilterPanelOpen((v) => !v)}
              className={`relative inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border px-2.5 text-xs font-bold transition ${
                filterPanelOpen || activeFilterCount > 0
                  ? "border-orange-500 bg-orange-50 text-orange-800"
                  : "border-stone-300 bg-white text-stone-800 hover:bg-stone-100"
              }`}
            >
              <Filter className="h-3.5 w-3.5" />
              <span className="hidden xs:inline sm:inline">篩選</span>
              {activeFilterCount > 0 && (
                <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-orange-600 px-1 text-[10px] font-extrabold text-white">
                  {activeFilterCount}
                </span>
              )}
            </button>

            {/* 任意起訖點路線規劃 (A → B) 按鈕 */}
            <button
              type="button"
              onClick={() => {
                setFilterPanelOpen(false);
                if (!draftStart && gps.position) {
                  setDraftStart({
                    label: "我的目前 GPS 位置",
                    lat: gps.position.lat,
                    lng: gps.position.lng,
                    kind: "gps",
                  });
                }
                setPlannerOpen(true);
              }}
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl bg-stone-900 px-2.5 text-xs font-bold text-white shadow-sm hover:bg-stone-800 active:scale-95"
            >
              <Route className="h-3.5 w-3.5 text-orange-400" />
              <span className="hidden sm:inline">路線規劃</span>
              <span className="text-[10px] text-orange-300">A→B</span>
            </button>
          </div>

          {/* 展開式篩選＋定位＋工具下拉面板（選好條件或點地圖空白處自動收合） */}
          {filterPanelOpen && (
            <div className="absolute inset-x-0 top-full z-[800] mx-2 mt-1.5 max-h-[75dvh] overflow-y-auto rounded-2xl border border-stone-200 bg-white p-3 shadow-2xl space-y-3">
              <div className="flex items-center justify-between border-b border-stone-100 pb-2">
                <div className="text-xs font-bold text-stone-800">
                  篩選條件與定位工具（符合 {filteredRestaurants.length} 間）
                </div>
                <div className="flex items-center gap-1.5">
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedType("全部");
                        setSelectedCity("全部");
                      }}
                      className="rounded-lg bg-stone-100 px-2 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-200"
                    >
                      重設條件
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setFilterPanelOpen(false)}
                    className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* 食物類型標籤 */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-stone-500">食物類型</div>
                <div className="flex flex-wrap gap-1.5">
                  {["全部", ...FOOD_TYPES].map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        setSelectedType(t);
                        setFilterPanelOpen(false);
                      }}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                        selectedType === t
                          ? "bg-orange-600 text-white shadow-sm"
                          : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              {/* 縣市地區選擇 */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-stone-500">縣市地區</div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCity("全部");
                      setFitAllNonce((n) => n + 1);
                      setFilterPanelOpen(false);
                    }}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                      selectedCity === "全部"
                        ? "border-stone-900 bg-stone-900 text-white"
                        : "border-stone-200 bg-white text-stone-700 hover:bg-stone-100"
                    }`}
                  >
                    全台灣 ({restaurants.length})
                  </button>
                  {cityCounts.map(([city, count]) => (
                    <button
                      key={city}
                      type="button"
                      onClick={() => {
                        setSelectedCity(city);
                        const center = CITY_CENTERS[city];
                        if (center) setFlyTarget({ ...center, nonce: Date.now() });
                        setFilterPanelOpen(false);
                      }}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                        selectedCity === city
                          ? "border-orange-600 bg-orange-50 text-orange-800"
                          : "border-stone-200 bg-white text-stone-700 hover:bg-stone-100"
                      }`}
                    >
                      {city} ({count})
                    </button>
                  ))}
                </div>
              </div>

              {/* GPS 定位狀態與診斷 */}
              <GpsDiagnosticBar gps={gps} onRequestLocate={handleRequestLocate} />

              {/* 待確認座標 & PWA 安裝 */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setFilterPanelOpen(false);
                    setUnresolvedOpen(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                >
                  <AlertCircle className="h-3.5 w-3.5 text-amber-600" />
                  待確認座標 ({pendingUnresolvedCount})
                </button>

                <button
                  type="button"
                  onClick={handleInstallPwa}
                  className="inline-flex items-center gap-1 rounded-xl bg-stone-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-stone-800"
                >
                  {installPrompt ? (
                    <Download className="h-3.5 w-3.5" />
                  ) : (
                    <Smartphone className="h-3.5 w-3.5" />
                  )}
                  安裝 App（加入主畫面）
                </button>
              </div>

              {showIosInstallTip && (
                <div className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-700">
                  iPhone Safari 請點底部「分享」→「加入主畫面」；Android Chrome 請點右上「⋮」→「安裝應用程式」，即可全螢幕獨立執行。
                </div>
              )}
            </div>
          )}
        </header>
      )}

      {/* ==================== 2. 主體區塊：電腦左側邊欄 + 75%+ 地圖 / 手機全螢幕地圖 ==================== */}
      <main className="relative flex flex-1 min-h-0 flex-col lg:flex-row">
        {/* 電腦版左側邊欄 */}
        <aside className="hidden lg:flex lg:w-[360px] xl:w-[390px] shrink-0 flex-col border-r border-stone-200 bg-white overflow-hidden">
          <div className="border-b border-stone-100 bg-stone-50 px-3.5 py-2 text-xs font-semibold text-stone-600 flex justify-between">
            <span>
              {isNavigating
                ? `導航中 · 沿途 ${radarRestaurants.length} 間 / 終點旁 ${destRadarRestaurants.length} 間`
                : `符合條件的餐廳：${filteredRestaurants.length} 間`}
            </span>
            {!isNavigating && searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="text-orange-600 hover:underline"
              >
                清除搜尋
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {isNavigating && navDest && (
              <NavigationPanel
                destination={navDest}
                origin={activeOriginPoint}
                originLabel={navOrigin?.label}
                mode={navMode}
                onModeChange={handleModeChange}
                roadRoute={roadRoute}
                transitPlan={transitPlan}
                isRouting={isRouting}
                routeError={routeError}
                activeStepIndex={activeStepIndex}
                remainingDistanceMeters={remainingDistanceMeters}
                remainingDurationSeconds={remainingDurationSeconds}
                voiceEnabled={voiceEnabled}
                onToggleVoice={() => setVoiceEnabled((v) => !v)}
                radarRestaurants={radarRestaurants}
                destRadarRestaurants={destRadarRestaurants}
                waypoints={waypoints}
                onAddWaypoint={handleAddWaypoint}
                onRemoveWaypoint={handleRemoveWaypoint}
                onSelectRadarRestaurant={(r) => {
                  setSelectedRestaurant(r);
                  if (typeof r.lat === "number" && typeof r.lng === "number") {
                    setFlyTarget({ lat: r.lat, lng: r.lng, zoom: 15, nonce: Date.now() });
                  }
                }}
                includeFutureTransit={includeFutureTransit}
                onToggleFutureTransit={() => {
                  const next = !includeFutureTransit;
                  setIncludeFutureTransit(next);
                  if (navDest && activeOriginPoint && navMode === "transit") {
                    computeAndSetRoute(activeOriginPoint, navDest, "transit", waypoints, next);
                  }
                }}
                onClose={handleExitNavigation}
                activeTab={navActiveTab}
                onTabChange={setNavActiveTab}
              />
            )}

            {selectedRestaurant && (
              <RestaurantDetail
                restaurant={selectedRestaurant}
                distanceFromUserMeters={
                  gps.position && selectedRestaurant.lat && selectedRestaurant.lng
                    ? haversineMeters(
                        gps.position.lat,
                        gps.position.lng,
                        selectedRestaurant.lat,
                        selectedRestaurant.lng
                      )
                    : null
                }
                onClose={() => setSelectedRestaurant(null)}
                onStartDirectNav={(r) => startNavigationToRestaurant(r, "motorcycle")}
                onStartTransitNav={(r) => startNavigationToRestaurant(r, "transit")}
              />
            )}

            {!isNavigating && loadingData && (
              <div className="p-6 text-center text-xs text-stone-500">
                正在載入 213 間餐廳資料庫…
              </div>
            )}
            {dataError && (
              <div className="rounded-xl bg-rose-50 p-3 text-xs text-rose-800">{dataError}</div>
            )}

            {!isNavigating &&
              !loadingData &&
              filteredRestaurants.map((r) => {
                const dist =
                  gps.position && typeof r.lat === "number" && typeof r.lng === "number"
                    ? haversineMeters(gps.position.lat, gps.position.lng, r.lat, r.lng)
                    : null;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setSelectedRestaurant(r);
                      if (typeof r.lat === "number" && typeof r.lng === "number") {
                        setFlyTarget({ lat: r.lat, lng: r.lng, zoom: 15, nonce: Date.now() });
                      }
                    }}
                    className={`w-full rounded-xl border p-3 text-left transition ${
                      selectedRestaurant?.id === r.id
                        ? "border-orange-500 bg-orange-50/70 shadow-sm"
                        : "border-stone-200 bg-white hover:border-orange-300"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-bold text-sm text-stone-900">{r.name}</span>
                      {r.price && (
                        <span className="shrink-0 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                          {r.price}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-stone-500">
                      <span className="rounded bg-stone-100 px-1.5 py-0.5 font-medium text-stone-700">
                        {r.types.join(" / ")}
                      </span>
                      <span>
                        {r.city ?? "待確認"} {r.district ?? ""}
                      </span>
                      {dist !== null && (
                        <span className="text-blue-600 font-medium">· {formatDistance(dist)}</span>
                      )}
                    </div>
                    {r.summary && (
                      <p className="mt-1.5 line-clamp-2 text-xs text-stone-600 leading-relaxed">
                        {r.summary}
                      </p>
                    )}
                  </button>
                );
              })}
          </div>
        </aside>

        {/* 地圖區域（佔螢幕 75%+ 空間） */}
        <section className="relative flex-1 min-h-0">
          <MapView
            restaurants={filteredRestaurants}
            allRestaurants={restaurants}
            selectedRestaurant={selectedRestaurant}
            onSelectRestaurant={(r) => {
              setFilterPanelOpen(false);
              setSelectedRestaurant(r);
              if (!isNavigating) {
                setMobileBrowseExpanded(true);
              } else {
                setNavSheetExpanded(true);
              }
            }}
            gpsPosition={gps.position}
            roadRoute={roadRoute}
            transitPlan={transitPlan}
            activeStepIndex={activeStepIndex}
            radarRestaurants={radarRestaurants}
            destRadarRestaurants={destRadarRestaurants}
            routeOrigin={navOrigin}
            routeDest={navDest}
            flyTarget={flyTarget}
            fitAllNonce={fitAllNonce}
            showTransitOverlay={showTransitOverlay}
            onToggleTransitOverlay={() => setShowTransitOverlay((v) => !v)}
            includeFutureTransit={includeFutureTransit}
            pickingUnresolved={pickingUnresolved}
            pickingRouteTarget={pickingRouteTarget}
            onPickMapCoord={handleMapPickCoord}
            onCancelMapPick={() => {
              setPickingUnresolved(null);
              if (pickingRouteTarget) {
                setPickingRouteTarget(null);
                setPlannerOpen(true);
              }
            }}
            onMapBackgroundClick={() => {
              if (filterPanelOpen) setFilterPanelOpen(false);
            }}
            mobileBottomMode={mobileBottomMode}
            onActionShowAll={handleActionShowAll}
            onActionNearby={handleActionNearby}
            onActionNearest={handleActionNearest}
            onActionMyLocation={handleRequestLocate}
          />
        </section>

        {/* ==================== 3. 手機版底部抽屜：導航可拖曳抽屜 OR 一般探索抽屜 ==================== */}
        {isNavigating && navDest ? (
          <DraggableBottomSheet
            expanded={navSheetExpanded}
            onExpandedChange={setNavSheetExpanded}
            peekHeader={
              <div className="min-w-0">
                <div className="truncate text-xs font-bold text-stone-900">
                  {navMode === "transit"
                    ? transitPlan?.segments[0]
                      ? `搭 ${transitPlan.segments[0].lineName} · ${transitPlan.startStation.name} → ${transitPlan.endStation.name}`
                      : `捷運規劃：${navDest.label}`
                    : currentStepObj
                    ? `第 ${activeStepIndex + 1} 步：${currentStepObj.instruction}`
                    : `導航：${navDest.label}`}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] font-medium">
                  <span className="text-amber-700">
                    ★ 沿途順路 {radarRestaurants.length} 間
                  </span>
                  <span className="text-emerald-700">
                    ◆ 終點附近 {destRadarRestaurants.length} 間
                  </span>
                </div>
              </div>
            }
          >
            {selectedRestaurant && (
              <div className="mb-3">
                <RestaurantDetail
                  restaurant={selectedRestaurant}
                  distanceFromUserMeters={
                    gps.position && selectedRestaurant.lat && selectedRestaurant.lng
                      ? haversineMeters(
                          gps.position.lat,
                          gps.position.lng,
                          selectedRestaurant.lat,
                          selectedRestaurant.lng
                        )
                      : null
                  }
                  onClose={() => setSelectedRestaurant(null)}
                  onStartDirectNav={(r) => startNavigationToRestaurant(r, "motorcycle")}
                  onStartTransitNav={(r) => startNavigationToRestaurant(r, "transit")}
                />
              </div>
            )}
            <NavigationPanel
              compactInsideSheet
              destination={navDest}
              origin={activeOriginPoint}
              originLabel={navOrigin?.label}
              mode={navMode}
              onModeChange={handleModeChange}
              roadRoute={roadRoute}
              transitPlan={transitPlan}
              isRouting={isRouting}
              routeError={routeError}
              activeStepIndex={activeStepIndex}
              remainingDistanceMeters={remainingDistanceMeters}
              remainingDurationSeconds={remainingDurationSeconds}
              voiceEnabled={voiceEnabled}
              onToggleVoice={() => setVoiceEnabled((v) => !v)}
              radarRestaurants={radarRestaurants}
              destRadarRestaurants={destRadarRestaurants}
              waypoints={waypoints}
              onAddWaypoint={handleAddWaypoint}
              onRemoveWaypoint={handleRemoveWaypoint}
              onSelectRadarRestaurant={(r) => {
                setSelectedRestaurant(r);
                if (typeof r.lat === "number" && typeof r.lng === "number") {
                  setFlyTarget({ lat: r.lat, lng: r.lng, zoom: 15, nonce: Date.now() });
                }
              }}
              includeFutureTransit={includeFutureTransit}
              onToggleFutureTransit={() => {
                const next = !includeFutureTransit;
                setIncludeFutureTransit(next);
                if (navDest && activeOriginPoint && navMode === "transit") {
                  computeAndSetRoute(activeOriginPoint, navDest, "transit", waypoints, next);
                }
              }}
              activeTab={navActiveTab}
              onTabChange={setNavActiveTab}
            />
          </DraggableBottomSheet>
        ) : (
          <div
            className={`lg:hidden fixed inset-x-0 bottom-7 z-[700] rounded-t-2xl border-t border-stone-200 bg-white shadow-2xl transition-all duration-300 ${
              mobileBrowseExpanded || selectedRestaurant ? "max-h-[65dvh]" : "max-h-12"
            } flex flex-col`}
          >
            <button
              type="button"
              onClick={() => setMobileBrowseExpanded((v) => !v)}
              className="flex shrink-0 items-center justify-between px-4 py-3 border-b border-stone-100"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-stone-800 truncate">
                <MapPin className="h-4 w-4 shrink-0 text-orange-600" />
                <span className="truncate">
                  {selectedRestaurant
                    ? selectedRestaurant.name
                    : `探索美食清單（${filteredRestaurants.length} 間）`}
                </span>
              </div>
              {mobileBrowseExpanded || selectedRestaurant ? (
                <ChevronDown className="h-4 w-4 shrink-0 text-stone-500" />
              ) : (
                <ChevronUp className="h-4 w-4 shrink-0 text-stone-500" />
              )}
            </button>

            <div className="flex-1 overflow-y-auto overscroll-contain p-3 space-y-2.5">
              {selectedRestaurant && (
                <RestaurantDetail
                  restaurant={selectedRestaurant}
                  distanceFromUserMeters={
                    gps.position && selectedRestaurant.lat && selectedRestaurant.lng
                      ? haversineMeters(
                          gps.position.lat,
                          gps.position.lng,
                          selectedRestaurant.lat,
                          selectedRestaurant.lng
                        )
                      : null
                  }
                  onClose={() => setSelectedRestaurant(null)}
                  onStartDirectNav={(r) => startNavigationToRestaurant(r, "motorcycle")}
                  onStartTransitNav={(r) => startNavigationToRestaurant(r, "transit")}
                />
              )}

              {!selectedRestaurant &&
                filteredRestaurants.slice(0, 80).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setSelectedRestaurant(r);
                      if (typeof r.lat === "number" && typeof r.lng === "number") {
                        setFlyTarget({ lat: r.lat, lng: r.lng, zoom: 15, nonce: Date.now() });
                      }
                    }}
                    className="w-full rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-left"
                  >
                    <div className="font-bold text-xs text-stone-900">{r.name}</div>
                    <div className="mt-0.5 text-[11px] text-stone-500">
                      {r.types.join(" / ")} · {r.city ?? "待確認"} {r.district ?? ""}
                    </div>
                  </button>
                ))}
            </div>
          </div>
        )}
      </main>

      {/* 頁尾版本標示 */}
      <footer className="shrink-0 border-t border-stone-200 bg-white px-3 py-1 text-[11px] text-stone-500 flex items-center justify-between gap-2 z-30">
        <span className="truncate">
          <strong className="text-stone-800">{APP_VERSION}</strong> · {restaurants.length} 間餐廳
        </span>
        <span className="hidden sm:inline">
          真實原生 GPS · Valhalla/OSRM 路網 · 全台捷運轉乘 · 雙重美食雷達
        </span>
      </footer>

      {/* 任意起訖點 A → B 路線規劃面板 */}
      {plannerOpen && (
        <RoutePlannerModal
          restaurants={restaurants}
          gpsPosition={gps.position}
          onRequestLocate={handleRequestLocate}
          startPoint={draftStart}
          endPoint={draftEnd}
          onChangeStart={setDraftStart}
          onChangeEnd={setDraftEnd}
          mode={navMode}
          onChangeMode={setNavMode}
          onPickOnMap={(target) => {
            setPlannerOpen(false);
            setPickingRouteTarget(target);
          }}
          onStartPlan={handleStartCustomPlan}
          onClose={() => setPlannerOpen(false)}
        />
      )}

      {/* 待確認座標清單 Modal */}
      {unresolvedOpen && (
        <UnresolvedModal
          unresolved={unresolved}
          pickingForId={pickingUnresolved?.id ?? null}
          onStartMapPick={(item) => {
            setPickingUnresolved(item);
            setUnresolvedOpen(false);
          }}
          onResolveCoords={handleResolveCoords}
          onClose={() => setUnresolvedOpen(false)}
        />
      )}
    </div>
  );
}

