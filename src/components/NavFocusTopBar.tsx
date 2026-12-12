"use client";

import React from "react";
import {
  Bike,
  Car,
  ExternalLink,
  Footprints,
  Navigation2,
  TrainFront,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type {
  GeoPoint,
  Restaurant,
  RoadRouteResult,
  RouteEndpoint,
  TransitPlan,
  TransportMode,
} from "@/types/restaurant";
import { formatDistance, formatDuration } from "@/lib/geo";
import { buildGoogleMapsNavUrl } from "@/lib/routing";

interface NavFocusTopBarProps {
  origin: GeoPoint | null;
  destination: RouteEndpoint;
  mode: TransportMode;
  onModeChange: (mode: TransportMode) => void;
  roadRoute: RoadRouteResult | null;
  transitPlan: TransitPlan | null;
  isRouting: boolean;
  activeStepIndex: number;
  remainingDistanceMeters: number;
  remainingDurationSeconds: number;
  voiceEnabled: boolean;
  onToggleVoice: () => void;
  waypoints: Restaurant[];
  onExitNavigation: () => void;
}

const COMPACT_MODES: { id: TransportMode; label: string; icon: React.ReactNode }[] = [
  { id: "motorcycle", label: "機車", icon: <Navigation2 className="h-3 w-3" /> },
  { id: "driving", label: "汽車", icon: <Car className="h-3 w-3" /> },
  { id: "cycling", label: "單車", icon: <Bike className="h-3 w-3" /> },
  { id: "walking", label: "步行", icon: <Footprints className="h-3 w-3" /> },
  { id: "transit", label: "捷運", icon: <TrainFront className="h-3 w-3" /> },
];

export default function NavFocusTopBar({
  origin,
  destination,
  mode,
  onModeChange,
  roadRoute,
  transitPlan,
  isRouting,
  activeStepIndex,
  remainingDistanceMeters,
  remainingDurationSeconds,
  voiceEnabled,
  onToggleVoice,
  waypoints,
  onExitNavigation,
}: NavFocusTopBarProps) {
  const currentStep = roadRoute?.steps[activeStepIndex];
  const firstTransitSeg = transitPlan?.segments[0];

  const primaryHeadline = isRouting
    ? "正在計算真實路網與美食雷達…"
    : mode === "transit"
    ? firstTransitSeg
      ? `搭 ${firstTransitSeg.lineName} 往「${firstTransitSeg.directionTerminus}」（${firstTransitSeg.stationCount} 站）`
      : transitPlan?.isCrossCityOrOutside
      ? `跨縣市轉乘建議 → ${destination.label}`
      : `前往 ${destination.label}`
    : currentStep
    ? `${currentStep.distanceMeters > 0 ? `前方 ${formatDistance(currentStep.distanceMeters)} ` : ""}${currentStep.instruction}`
    : `導航前往 ${destination.label}`;

  const summaryMeta = isRouting
    ? "請稍候"
    : mode === "transit" && transitPlan
    ? `約 ${transitPlan.totalDurationMinutes} 分鐘 · 起點站 ${transitPlan.startStation.name}`
    : roadRoute
    ? `剩 ${formatDistance(remainingDistanceMeters)} · 約 ${formatDuration(remainingDurationSeconds)}（${roadRoute.provider}）`
    : `目標：${destination.label}`;

  const gmapsUrl = buildGoogleMapsNavUrl(
    origin,
    { lat: destination.lat, lng: destination.lng, name: destination.label },
    mode,
    waypoints
  );

  return (
    <div className="shrink-0 bg-stone-900 text-white shadow-lg z-30 px-3 py-2 space-y-1.5">
      {/* 第一行：目前下一步轉彎提示 ＋ 語音 / 外部地圖 / 結束導航 */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="shrink-0 rounded-md bg-emerald-500 px-1.5 py-0.5 text-[10px] font-extrabold text-stone-950">
              {mode === "transit" ? "捷運" : `第 ${activeStepIndex + 1} 步`}
            </span>
            <p className="truncate text-xs sm:text-sm font-bold text-white">
              {primaryHeadline}
            </p>
          </div>
          <div className="mt-0.5 truncate text-[11px] text-stone-300">
            {summaryMeta} · 終點：{destination.label}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {mode !== "transit" && (
            <button
              type="button"
              onClick={onToggleVoice}
              title={voiceEnabled ? "關閉語音提示" : "開啟語音提示"}
              className={`rounded-lg p-1.5 transition ${
                voiceEnabled ? "bg-orange-500 text-white" : "bg-stone-800 text-stone-300"
              }`}
            >
              {voiceEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
          )}
          <a
            href={gmapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="開啟外部 Google Maps"
            className="rounded-lg bg-stone-800 p-1.5 text-emerald-400 hover:bg-stone-700"
          >
            <ExternalLink className="h-4 w-4" />
          </a>
          <button
            type="button"
            onClick={onExitNavigation}
            className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-rose-700 active:scale-95"
          >
            <X className="h-3.5 w-3.5" />
            結束
          </button>
        </div>
      </div>

      {/* 第二行：精簡運具快速切換列 */}
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
        {COMPACT_MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => onModeChange(m.id)}
            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
              mode === m.id
                ? "bg-orange-500 text-white"
                : "bg-stone-800 text-stone-300 hover:bg-stone-700"
            }`}
          >
            {m.icon}
            {m.label}
          </button>
        ))}
      </div>
    </div>
  );
}
