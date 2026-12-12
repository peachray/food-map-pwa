"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowUpDown,
  Bike,
  Car,
  Crosshair,
  Footprints,
  LocateFixed,
  Navigation2,
  Route,
  Search,
  TrainFront,
  X,
} from "lucide-react";
import type {
  GeoPoint,
  Restaurant,
  RouteEndpoint,
  TransportMode,
} from "@/types/restaurant";
import { geocodePlaceTaiwan } from "@/lib/geo";

interface RoutePlannerModalProps {
  restaurants: Restaurant[];
  gpsPosition: GeoPoint | null;
  onRequestLocate: () => Promise<GeoPoint | null>;
  startPoint: RouteEndpoint | null;
  endPoint: RouteEndpoint | null;
  onChangeStart: (pt: RouteEndpoint | null) => void;
  onChangeEnd: (pt: RouteEndpoint | null) => void;
  mode: TransportMode;
  onChangeMode: (mode: TransportMode) => void;
  onPickOnMap: (target: "start" | "end") => void;
  onStartPlan: () => void;
  onClose: () => void;
}

const MODES: { id: TransportMode; label: string; icon: React.ReactNode }[] = [
  { id: "motorcycle", label: "機車(避國道)", icon: <Navigation2 className="h-3.5 w-3.5" /> },
  { id: "driving", label: "汽車", icon: <Car className="h-3.5 w-3.5" /> },
  { id: "cycling", label: "自行車", icon: <Bike className="h-3.5 w-3.5" /> },
  { id: "walking", label: "走路", icon: <Footprints className="h-3.5 w-3.5" /> },
  { id: "transit", label: "捷運/輕軌", icon: <TrainFront className="h-3.5 w-3.5" /> },
];

export default function RoutePlannerModal({
  restaurants,
  gpsPosition,
  onRequestLocate,
  startPoint,
  endPoint,
  onChangeStart,
  onChangeEnd,
  mode,
  onChangeMode,
  onPickOnMap,
  onStartPlan,
  onClose,
}: RoutePlannerModalProps) {
  const [startQuery, setStartQuery] = useState(startPoint?.label ?? "");
  const [endQuery, setEndQuery] = useState(endPoint?.label ?? "");
  const [startResults, setStartResults] = useState<
    { lat: number; lng: number; displayName: string }[]
  >([]);
  const [endResults, setEndResults] = useState<
    { lat: number; lng: number; displayName: string }[]
  >([]);
  const [searchingTarget, setSearchingTarget] = useState<"start" | "end" | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [locatingStart, setLocatingStart] = useState(false);

  // 即時比對已儲存餐廳清單（方便從存過的餐廳挑選起點或終點）
  const matchingStartRestaurants = useMemo(() => {
    const q = startQuery.trim().toLowerCase();
    if (!q || startPoint?.label === startQuery) return [];
    return restaurants
      .filter(
        (r) =>
          typeof r.lat === "number" &&
          typeof r.lng === "number" &&
          (r.name.toLowerCase().includes(q) || (r.address ?? "").toLowerCase().includes(q))
      )
      .slice(0, 4);
  }, [restaurants, startQuery, startPoint]);

  const matchingEndRestaurants = useMemo(() => {
    const q = endQuery.trim().toLowerCase();
    if (!q || endPoint?.label === endQuery) return [];
    return restaurants
      .filter(
        (r) =>
          typeof r.lat === "number" &&
          typeof r.lng === "number" &&
          (r.name.toLowerCase().includes(q) || (r.address ?? "").toLowerCase().includes(q))
      )
      .slice(0, 5);
  }, [restaurants, endQuery, endPoint]);

  const handleUseGpsAsStart = async () => {
    setLocatingStart(true);
    setErrorMsg(null);
    const pos = gpsPosition ?? (await onRequestLocate());
    setLocatingStart(false);
    if (!pos) {
      setErrorMsg("尚未取得 GPS 位置，請允許定位權限或改用「點選地圖」／「輸入地標」。");
      return;
    }
    const pt: RouteEndpoint = {
      label: "我的目前 GPS 位置",
      lat: pos.lat,
      lng: pos.lng,
      kind: "gps",
    };
    onChangeStart(pt);
    setStartQuery(pt.label);
    setStartResults([]);
  };

  const handleGeocode = async (target: "start" | "end") => {
    const q = (target === "start" ? startQuery : endQuery).trim();
    if (!q) return;
    setSearchingTarget(target);
    setErrorMsg(null);
    try {
      const list = await geocodePlaceTaiwan(q);
      if (target === "start") setStartResults(list);
      else setEndResults(list);
      if (list.length === 0) {
        setErrorMsg(`找不到「${q}」的地標座標，可改用較完整關鍵字或直接點選地圖。`);
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "地標查詢失敗，請改用點選地圖。");
    } finally {
      setSearchingTarget(null);
    }
  };

  const handleSwap = () => {
    const prevS = startPoint;
    const prevE = endPoint;
    onChangeStart(prevE);
    onChangeEnd(prevS);
    setStartQuery(prevE?.label ?? "");
    setEndQuery(prevS?.label ?? "");
    setStartResults([]);
    setEndResults([]);
  };

  return (
    <div className="fixed inset-0 z-[950] flex items-start justify-center bg-black/40 p-3 pt-14 sm:pt-16 overflow-y-auto">
      <div className="w-full max-w-lg rounded-2xl border border-stone-200 bg-white shadow-2xl overflow-hidden">
        {/* 標題列 */}
        <div className="flex items-center justify-between bg-stone-900 px-4 py-3 text-white">
          <div className="flex items-center gap-2">
            <Route className="h-4 w-4 text-orange-400" />
            <div>
              <h2 className="text-sm font-bold">任意起訖點路線規劃（A → B）</h2>
              <p className="text-[11px] text-stone-300">
                規劃後自動顯示沿途 1km ＋ 終點 1.5km 雙重美食雷達
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉路線規劃"
            className="rounded-lg p-1.5 text-stone-300 hover:bg-stone-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs">
          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800">
              {errorMsg}
            </div>
          )}

          {/* 起點 A */}
          <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-blue-900">起點 (A)</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={locatingStart}
                  onClick={handleUseGpsAsStart}
                  className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  <LocateFixed className="h-3 w-3" />
                  {locatingStart ? "定位中…" : "目前 GPS"}
                </button>
                <button
                  type="button"
                  onClick={() => onPickOnMap("start")}
                  className="inline-flex items-center gap-1 rounded-lg border border-blue-300 bg-white px-2 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-100"
                >
                  <Crosshair className="h-3 w-3" />
                  點選地圖
                </button>
              </div>
            </div>

            <div className="flex gap-1.5">
              <input
                type="text"
                value={startQuery}
                onChange={(e) => {
                  setStartQuery(e.target.value);
                  if (startPoint && e.target.value !== startPoint.label) {
                    onChangeStart(null);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleGeocode("start");
                }}
                placeholder="輸入起點地標／地址（例：台北車站）或選餐廳…"
                className="flex-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
              />
              <button
                type="button"
                disabled={searchingTarget === "start"}
                onClick={() => handleGeocode("start")}
                className="inline-flex items-center gap-1 rounded-lg bg-stone-800 px-2.5 py-1.5 font-semibold text-white hover:bg-stone-900"
              >
                <Search className="h-3.5 w-3.5" />
                {searchingTarget === "start" ? "查詢…" : "找地標"}
              </button>
            </div>

            {startPoint && (
              <div className="text-[11px] font-medium text-blue-800">
                ✓ 已設定起點：{startPoint.label}（{startPoint.lat.toFixed(4)}, {startPoint.lng.toFixed(4)}）
              </div>
            )}

            {/* 餐廳候選或地標候選 */}
            {matchingStartRestaurants.length > 0 && (
              <div className="space-y-1">
                <div className="text-[10px] font-semibold text-stone-500">已儲存餐廳快速選擇：</div>
                {matchingStartRestaurants.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      const pt: RouteEndpoint = {
                        label: r.name,
                        lat: r.lat!,
                        lng: r.lng!,
                        kind: "restaurant",
                        restaurantId: r.id,
                      };
                      onChangeStart(pt);
                      setStartQuery(r.name);
                      setStartResults([]);
                    }}
                    className="block w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-left hover:border-blue-400 hover:bg-blue-50"
                  >
                    🍽 {r.name}（{r.city ?? ""} {r.district ?? ""}）
                  </button>
                ))}
              </div>
            )}

            {startResults.length > 0 && (
              <div className="space-y-1 max-h-32 overflow-y-auto">
                <div className="text-[10px] font-semibold text-stone-500">選擇起點地標：</div>
                {startResults.map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      const shortName = item.displayName.split(",")[0].trim();
                      onChangeStart({
                        label: shortName,
                        lat: item.lat,
                        lng: item.lng,
                        kind: "place",
                      });
                      setStartQuery(shortName);
                      setStartResults([]);
                    }}
                    className="block w-full rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 text-left text-[11px] hover:bg-blue-50"
                  >
                    📍 {item.displayName}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 對調 A/B 按鈕 */}
          <div className="flex justify-center -my-1.5">
            <button
              type="button"
              onClick={handleSwap}
              className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-white px-3 py-1 text-[11px] font-semibold text-stone-600 shadow-sm hover:bg-stone-100"
            >
              <ArrowUpDown className="h-3 w-3" />
              對調起訖點
            </button>
          </div>

          {/* 終點 B */}
          <div className="rounded-xl border border-orange-200 bg-orange-50/40 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-orange-900">終點 (B)</span>
              <button
                type="button"
                onClick={() => onPickOnMap("end")}
                className="inline-flex items-center gap-1 rounded-lg border border-orange-300 bg-white px-2 py-1 text-[11px] font-semibold text-orange-800 hover:bg-orange-100"
              >
                <Crosshair className="h-3 w-3" />
                點選地圖設為終點
              </button>
            </div>

            <div className="flex gap-1.5">
              <input
                type="text"
                value={endQuery}
                onChange={(e) => {
                  setEndQuery(e.target.value);
                  if (endPoint && e.target.value !== endPoint.label) {
                    onChangeEnd(null);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleGeocode("end");
                }}
                placeholder="輸入終點地標／地址（例：淡水老街）或搜尋已存餐廳…"
                className="flex-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs focus:border-orange-500 focus:outline-none"
              />
              <button
                type="button"
                disabled={searchingTarget === "end"}
                onClick={() => handleGeocode("end")}
                className="inline-flex items-center gap-1 rounded-lg bg-stone-800 px-2.5 py-1.5 font-semibold text-white hover:bg-stone-900"
              >
                <Search className="h-3.5 w-3.5" />
                {searchingTarget === "end" ? "查詢…" : "找地標"}
              </button>
            </div>

            {endPoint && (
              <div className="text-[11px] font-medium text-orange-800">
                ✓ 已設定終點：{endPoint.label}（{endPoint.lat.toFixed(4)}, {endPoint.lng.toFixed(4)}）
              </div>
            )}

            {matchingEndRestaurants.length > 0 && (
              <div className="space-y-1">
                <div className="text-[10px] font-semibold text-stone-500">從已儲存餐廳挑選終點：</div>
                {matchingEndRestaurants.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      const pt: RouteEndpoint = {
                        label: r.name,
                        lat: r.lat!,
                        lng: r.lng!,
                        kind: "restaurant",
                        restaurantId: r.id,
                      };
                      onChangeEnd(pt);
                      setEndQuery(r.name);
                      setEndResults([]);
                    }}
                    className="block w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-left hover:border-orange-400 hover:bg-orange-50"
                  >
                    🍽 {r.name}（{r.city ?? ""} {r.district ?? ""}）
                  </button>
                ))}
              </div>
            )}

            {endResults.length > 0 && (
              <div className="space-y-1 max-h-32 overflow-y-auto">
                <div className="text-[10px] font-semibold text-stone-500">選擇終點地標：</div>
                {endResults.map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      const shortName = item.displayName.split(",")[0].trim();
                      onChangeEnd({
                        label: shortName,
                        lat: item.lat,
                        lng: item.lng,
                        kind: "place",
                      });
                      setEndQuery(shortName);
                      setEndResults([]);
                    }}
                    className="block w-full rounded-lg border border-orange-200 bg-white px-2.5 py-1.5 text-left text-[11px] hover:bg-orange-50"
                  >
                    📍 {item.displayName}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 交通方式切換 */}
          <div>
            <div className="mb-1.5 font-bold text-stone-700">選擇交通方式</div>
            <div className="flex flex-wrap gap-1.5">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChangeMode(m.id)}
                  className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${
                    mode === m.id
                      ? "bg-orange-600 text-white shadow-sm"
                      : "border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100"
                  }`}
                >
                  {m.icon}
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            disabled={!startPoint || !endPoint}
            onClick={onStartPlan}
            className="w-full rounded-xl bg-gradient-to-r from-orange-600 to-amber-500 py-2.5 text-sm font-bold text-white shadow-md hover:from-orange-700 hover:to-amber-600 disabled:cursor-not-allowed disabled:opacity-45 active:scale-[0.99] transition"
          >
            開始規劃路線（含沿途 ＋ 終點周邊美食雷達）
          </button>
        </div>
      </div>
    </div>
  );
}
