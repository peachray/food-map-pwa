"use client";

import React, { useState } from "react";
import {
  Bike,
  Car,
  CheckCircle2,
  Compass,
  ExternalLink,
  Footprints,
  MapPin,
  Navigation2,
  PlusCircle,
  Radar,
  Route,
  TrainFront,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type {
  DestinationRadarRestaurant,
  GeoPoint,
  NearbyRadarRestaurant,
  Restaurant,
  RoadRouteResult,
  RouteEndpoint,
  TransitPlan,
  TransportMode,
} from "@/types/restaurant";
import { formatDistance, formatDuration } from "@/lib/geo";
import { buildGoogleMapsNavUrl } from "@/lib/routing";

export type NavTabKey = "steps" | "along" | "nearDest";

interface NavigationPanelProps {
  destination: RouteEndpoint;
  origin: GeoPoint | null;
  originLabel?: string;
  mode: TransportMode;
  onModeChange: (mode: TransportMode) => void;
  roadRoute: RoadRouteResult | null;
  transitPlan: TransitPlan | null;
  isRouting: boolean;
  routeError: string | null;
  activeStepIndex: number;
  remainingDistanceMeters: number;
  remainingDurationSeconds: number;
  voiceEnabled: boolean;
  onToggleVoice: () => void;
  radarRestaurants: NearbyRadarRestaurant[];
  destRadarRestaurants: DestinationRadarRestaurant[];
  waypoints: Restaurant[];
  onAddWaypoint: (r: Restaurant) => void;
  onRemoveWaypoint: (id: string) => void;
  onSelectRadarRestaurant: (r: Restaurant) => void;
  includeFutureTransit: boolean;
  onToggleFutureTransit: () => void;
  onClose?: () => void;
  // 在手機 BottomSheet 內部使用時可隱藏重複標題與運具列（因上方專注橫幅已有）
  compactInsideSheet?: boolean;
  activeTab?: NavTabKey;
  onTabChange?: (tab: NavTabKey) => void;
}

const MODE_OPTIONS: { id: TransportMode; label: string; icon: React.ReactNode }[] = [
  { id: "motorcycle", label: "機車(避國道)", icon: <Navigation2 className="h-3.5 w-3.5" /> },
  { id: "driving", label: "汽車", icon: <Car className="h-3.5 w-3.5" /> },
  { id: "cycling", label: "自行車", icon: <Bike className="h-3.5 w-3.5" /> },
  { id: "walking", label: "走路", icon: <Footprints className="h-3.5 w-3.5" /> },
  { id: "transit", label: "捷運/輕軌", icon: <TrainFront className="h-3.5 w-3.5" /> },
];

export default function NavigationPanel({
  destination,
  origin,
  originLabel,
  mode,
  onModeChange,
  roadRoute,
  transitPlan,
  isRouting,
  routeError,
  activeStepIndex,
  remainingDistanceMeters,
  remainingDurationSeconds,
  voiceEnabled,
  onToggleVoice,
  radarRestaurants,
  destRadarRestaurants,
  waypoints,
  onAddWaypoint,
  onRemoveWaypoint,
  onSelectRadarRestaurant,
  includeFutureTransit,
  onToggleFutureTransit,
  onClose,
  compactInsideSheet = false,
  activeTab: controlledTab,
  onTabChange,
}: NavigationPanelProps) {
  const [internalTab, setInternalTab] = useState<NavTabKey>("steps");
  // Issue #1：沿途／終點附近餐廳分類篩選
  const [categoryFilter, setCategoryFilter] = useState<string>("全部");
  const alongCategories = Array.from(
    new Set(radarRestaurants.flatMap(({ restaurant }) => restaurant.types))
  );
  const destCategories = Array.from(
    new Set(destRadarRestaurants.flatMap(({ restaurant }) => restaurant.types))
  );
  const filteredRadarRestaurants =
    categoryFilter === "全部"
      ? radarRestaurants
      : radarRestaurants.filter(({ restaurant }) => restaurant.types.includes(categoryFilter));
  const filteredDestRadarRestaurants =
    categoryFilter === "全部"
      ? destRadarRestaurants
      : destRadarRestaurants.filter(({ restaurant }) => restaurant.types.includes(categoryFilter));
  const activeTab = controlledTab ?? internalTab;
  const setTab = (tab: NavTabKey) => {
    setInternalTab(tab);
    onTabChange?.(tab);
  };

  const renderCategoryFilter = (categories: string[], accent: "amber" | "emerald") =>
    categories.length > 1 ? (
      <div className="flex gap-1 overflow-x-auto pb-0.5 no-scrollbar" aria-label="餐廳分類篩選">
        {["全部", ...categories].map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
              categoryFilter === cat
                ? accent === "amber"
                  ? "bg-orange-600 text-white"
                  : "bg-emerald-600 text-white"
                : "bg-white text-stone-600 border border-stone-200 hover:bg-stone-50"
            }`}
          >
            {cat}
          </button>
        ))}
      </div>
    ) : null;

  const renderCategoryChips = (restaurant: Restaurant, accent: "amber" | "emerald") => (
    <div className="mt-1 flex flex-wrap gap-1">
      {restaurant.types.map((type) => (
        <span
          key={type}
          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
            accent === "amber"
              ? "bg-orange-100 text-orange-800"
              : "bg-emerald-100 text-emerald-800"
          }`}
        >
          {type}
        </span>
      ))}
    </div>
  );

  const externalGmapsUrl = buildGoogleMapsNavUrl(
    origin,
    { lat: destination.lat, lng: destination.lng, name: destination.label },
    mode,
    waypoints
  );

  return (
    <div
      className={
        compactInsideSheet
          ? "space-y-3"
          : "flex flex-col rounded-2xl border border-orange-200 bg-white shadow-xl overflow-hidden"
      }
    >
      {/* 電腦版獨立面板標題與運具切換 */}
      {!compactInsideSheet && (
        <>
          <div className="flex items-center justify-between bg-gradient-to-r from-orange-600 to-amber-500 px-4 py-2.5 text-white">
            <div className="min-w-0">
              <div className="text-[11px] opacity-90">
                {originLabel ? `${originLabel} →` : "正在導航前往"}
              </div>
              <div className="truncate text-sm font-bold">{destination.label}</div>
            </div>
            <div className="flex items-center gap-1.5">
              {mode !== "transit" && (
                <button
                  type="button"
                  onClick={onToggleVoice}
                  title={voiceEnabled ? "關閉語音轉彎提示" : "開啟語音轉彎提示"}
                  className={`rounded-lg p-1.5 transition ${
                    voiceEnabled ? "bg-white/25 text-white" : "bg-black/15 text-white/75"
                  }`}
                >
                  {voiceEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                </button>
              )}
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="結束導航"
                  className="rounded-lg bg-black/15 p-1.5 hover:bg-black/25"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          <div className="flex gap-1 overflow-x-auto border-b border-stone-100 bg-stone-50 p-2 no-scrollbar">
            {MODE_OPTIONS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onModeChange(m.id)}
                className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${
                  mode === m.id
                    ? "bg-orange-600 text-white shadow-sm"
                    : "bg-white text-stone-700 border border-stone-200 hover:bg-stone-100"
                }`}
              >
                {m.icon}
                {m.label}
              </button>
            ))}
          </div>
        </>
      )}

      <div className={compactInsideSheet ? "space-y-3" : "max-h-[470px] overflow-y-auto p-3 space-y-3"}>
        {/* 三大分頁標籤：逐段步驟 / 沿途順路美食 / 終點附近美食 */}
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-stone-100 p-1 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => setTab("steps")}
            className={`rounded-lg py-1.5 px-1 text-center transition ${
              activeTab === "steps"
                ? "bg-white text-stone-900 shadow-sm"
                : "text-stone-600 hover:text-stone-900"
            }`}
          >
            {mode === "transit" ? "轉乘步驟" : "逐段轉彎"}
          </button>
          <button
            type="button"
            onClick={() => setTab("along")}
            className={`rounded-lg py-1.5 px-1 text-center transition ${
              activeTab === "along"
                ? "bg-white text-amber-800 shadow-sm"
                : "text-stone-600 hover:text-stone-900"
            }`}
          >
            沿途順路 ({radarRestaurants.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("nearDest")}
            className={`rounded-lg py-1.5 px-1 text-center transition ${
              activeTab === "nearDest"
                ? "bg-white text-emerald-800 shadow-sm"
                : "text-stone-600 hover:text-stone-900"
            }`}
          >
            終點附近 ({destRadarRestaurants.length})
          </button>
        </div>

        {/* 已加入順路停靠點 */}
        {waypoints.length > 0 && mode !== "transit" && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs">
            <div className="font-bold text-amber-900 mb-1">
              已加入順路停靠點 ({waypoints.length})
            </div>
            <div className="flex flex-wrap gap-1.5">
              {waypoints.map((wp) => (
                <span
                  key={wp.id}
                  className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 font-medium text-amber-900 border border-amber-300"
                >
                  {wp.name}
                  <button
                    type="button"
                    onClick={() => onRemoveWaypoint(wp.id)}
                    className="text-amber-600 hover:text-rose-600 font-bold"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}

        {isRouting && (
          <div className="rounded-xl bg-stone-50 p-4 text-center text-xs text-stone-600">
            正在向真實路網引擎請求 Turn-by-Turn 路線與雙重美食雷達…
          </div>
        )}

        {routeError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
            {routeError}
          </div>
        )}

        {/* 分頁 1：逐段步驟 */}
        {!isRouting && activeTab === "steps" && (
          <>
            {mode !== "transit" && roadRoute && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between rounded-xl bg-stone-900 px-3.5 py-2 text-white">
                  <div>
                    <div className="text-[11px] text-stone-300">
                      剩餘距離 · 預估時間（引擎：{roadRoute.provider}）
                    </div>
                    <div className="text-sm font-bold">
                      {formatDistance(remainingDistanceMeters)} ·{" "}
                      {formatDuration(remainingDurationSeconds)}
                    </div>
                  </div>
                  <Route className="h-5 w-5 text-orange-400" />
                </div>

                {roadRoute.notice && (
                  <div className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-[11px] text-blue-900">
                    {roadRoute.notice}
                  </div>
                )}

                <div className="space-y-1.5">
                  {roadRoute.steps.map((step, idx) => {
                    const isCurrent = idx === activeStepIndex;
                    const isPassed = idx < activeStepIndex;
                    return (
                      <div
                        key={step.index}
                        className={`flex items-start gap-2 rounded-xl border p-2.5 text-xs transition ${
                          isCurrent
                            ? "border-emerald-500 bg-emerald-50 text-emerald-950 shadow-sm"
                            : isPassed
                            ? "border-stone-100 bg-stone-50 text-stone-400"
                            : "border-stone-200 bg-white text-stone-800"
                        }`}
                      >
                        <span
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                            isCurrent
                              ? "bg-emerald-600 text-white"
                              : isPassed
                              ? "bg-stone-200 text-stone-500"
                              : "bg-orange-100 text-orange-800"
                          }`}
                        >
                          {isPassed ? <CheckCircle2 className="h-3.5 w-3.5" /> : idx + 1}
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {isCurrent && (
                              <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                目前在這一步
                              </span>
                            )}
                            <span className="font-semibold">{step.instruction}</span>
                          </div>
                          {step.distanceMeters > 0 && (
                            <div className="mt-0.5 text-[11px] opacity-75">
                              前進 {formatDistance(step.distanceMeters)} · 約{" "}
                              {formatDuration(step.durationSeconds)}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {mode === "transit" && transitPlan && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between rounded-xl bg-indigo-950 px-3.5 py-2 text-white">
                  <div>
                    <div className="text-[11px] text-indigo-200">軌道轉乘預估總時間</div>
                    <div className="text-sm font-bold">
                      約 {transitPlan.totalDurationMinutes} 分鐘
                    </div>
                  </div>
                  <label className="flex items-center gap-1.5 text-[11px] text-indigo-100 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeFutureTransit}
                      onChange={onToggleFutureTransit}
                      className="rounded accent-orange-400"
                    />
                    納入萬大／三鶯圖資
                  </label>
                </div>

                {transitPlan.isCrossCityOrOutside && transitPlan.crossCityAdvice && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 leading-relaxed">
                    <div className="font-bold mb-0.5">跨縣市／長距離轉乘建議</div>
                    {transitPlan.crossCityAdvice}
                  </div>
                )}

                <div className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-xs">
                  <div className="font-bold text-stone-800">
                    1. 步行前往「{transitPlan.startStation.systemName} {transitPlan.startStation.name}站」
                  </div>
                  <div className="mt-0.5 text-stone-600">
                    距離約 {formatDistance(transitPlan.walkToStartMeters)} · 步行約{" "}
                    {transitPlan.walkToStartMinutes} 分鐘
                  </div>
                </div>

                {transitPlan.segments.map((seg, i) => (
                  <div key={`${seg.lineId}-${i}`} className="space-y-2">
                    <div className="rounded-xl border border-stone-200 bg-white p-3 text-xs shadow-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="rounded-md px-2 py-0.5 text-[11px] font-bold text-white"
                          style={{ backgroundColor: seg.lineColor }}
                        >
                          {seg.systemName} {seg.lineName}
                        </span>
                        <span className="font-bold text-stone-900">
                          往「{seg.directionTerminus}」方向
                        </span>
                        {seg.isUnderConstruction && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-800">
                            規劃／施工中路線
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 font-medium text-stone-800">
                        {seg.fromStation}站 上車 → 搭乘{" "}
                        <span className="font-bold text-indigo-700">{seg.stationCount} 站</span>（約{" "}
                        {seg.durationMinutes} 分鐘）→ {seg.toStation}站 下車
                      </div>
                      <div className="mt-1 text-[11px] text-stone-500">
                        途經：{seg.stations.map((s) => s.name).join(" → ")}
                      </div>
                    </div>

                    {transitPlan.transfers[i] && (
                      <div className="mx-3 flex items-center gap-2 rounded-lg bg-indigo-50 px-3 py-1.5 text-[11px] font-semibold text-indigo-900 border border-indigo-200">
                        🔄 於「{transitPlan.transfers[i].stationName}站」站內轉乘{" "}
                        {transitPlan.transfers[i].toLine}
                      </div>
                    )}
                  </div>
                ))}

                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 text-xs">
                  <div className="font-bold text-emerald-950">
                    出站步行抵達「{destination.label}」
                  </div>
                  <div className="mt-0.5 text-emerald-800">
                    從 {transitPlan.endStation.name}站 步行約{" "}
                    {formatDistance(transitPlan.walkFromEndMeters)}（約{" "}
                    {transitPlan.walkFromEndMinutes} 分鐘）
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {/* 分頁 2：沿途順路美食（路線 1 公里內） */}
        {!isRouting && activeTab === "along" && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-950">
              <Radar className="h-4 w-4 text-orange-600" />
              沿途順路美食（路線 1 公里內 · {filteredRadarRestaurants.length} / {radarRestaurants.length} 間）
            </div>
            {renderCategoryFilter(alongCategories, "amber")}

            {filteredRadarRestaurants.length === 0 ? (
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-center text-xs text-stone-500">
                {categoryFilter === "全部" ? "目前這條路線 1 公里內沒有你儲存過的餐廳。" : `沿途沒有「${categoryFilter}」分類的餐廳，換個分類看看。`}
              </div>
            ) : (
              <div className="space-y-1.5">
                {filteredRadarRestaurants.map(({ restaurant, distanceToRouteMeters }) => (
                  <div
                    key={restaurant.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/50 px-3 py-2 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectRadarRestaurant(restaurant)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="truncate font-bold text-stone-900">{restaurant.name}</div>
                      <div className="text-[11px] text-stone-600">
                        距路線 {formatDistance(distanceToRouteMeters)}
                        {restaurant.price ? ` · ${restaurant.price}` : ""}
                      </div>
                      {renderCategoryChips(restaurant, "amber")}
                    </button>
                    {mode !== "transit" && (
                      <button
                        type="button"
                        onClick={() => onAddWaypoint(restaurant)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-orange-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-orange-700"
                      >
                        <PlusCircle className="h-3.5 w-3.5" />
                        順路停靠
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 分頁 3：終點附近美食（終點 1.5 公里內） */}
        {!isRouting && activeTab === "nearDest" && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-950">
              <Compass className="h-4 w-4 text-emerald-600" />
              終點附近美食（距「{destination.label}」1.5 公里內 · {filteredDestRadarRestaurants.length} / {destRadarRestaurants.length} 間）
            </div>
            {renderCategoryFilter(destCategories, "emerald")}

            {filteredDestRadarRestaurants.length === 0 ? (
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-center text-xs text-stone-500">
                {categoryFilter === "全部" ? `終點「${destination.label}」周邊 1.5 公里內沒有你儲存過的餐廳。` : `終點附近沒有「${categoryFilter}」分類的餐廳，換個分類看看。`}
              </div>
            ) : (
              <div className="space-y-1.5">
                {filteredDestRadarRestaurants.map(({ restaurant, distanceToDestMeters }) => (
                  <div
                    key={restaurant.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/40 px-3 py-2 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectRadarRestaurant(restaurant)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="truncate font-bold text-stone-900">{restaurant.name}</div>
                      <div className="text-[11px] text-stone-600">
                        距終點 {formatDistance(distanceToDestMeters)}
                        {restaurant.price ? ` · ${restaurant.price}` : ""}
                      </div>
                      {renderCategoryChips(restaurant, "emerald")}
                      {restaurant.summary && (
                        <div className="mt-0.5 line-clamp-1 text-[11px] text-stone-500">
                          {restaurant.summary}
                        </div>
                      )}
                    </button>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onSelectRadarRestaurant(restaurant)}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
                      >
                        <MapPin className="h-3 w-3" />
                        看地圖
                      </button>
                      {mode !== "transit" && (
                        <button
                          type="button"
                          onClick={() => onAddWaypoint(restaurant)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                        >
                          <PlusCircle className="h-3 w-3" />
                          停靠
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 雙重保險：外部 Google Maps 導航 */}
        <a
          href={externalGmapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-stone-300 bg-stone-50 px-3 py-2 text-xs font-bold text-stone-800 hover:bg-stone-100"
        >
          <ExternalLink className="h-3.5 w-3.5 text-emerald-600" />
          一鍵開啟外部 Google Maps 導航（雙重保險）
        </a>
      </div>
    </div>
  );
}
