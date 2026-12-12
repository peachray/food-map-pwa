"use client";

import React, { useState } from "react";
import { Crosshair, Instagram, MapPin, Search, X } from "lucide-react";
import type { UnresolvedRestaurant } from "@/types/restaurant";
import { geocodePlaceTaiwan } from "@/lib/geo";

interface UnresolvedModalProps {
  unresolved: UnresolvedRestaurant[];
  pickingForId: string | null;
  onStartMapPick: (item: UnresolvedRestaurant) => void;
  onResolveCoords: (
    item: UnresolvedRestaurant,
    lat: number,
    lng: number,
    address?: string
  ) => void;
  onClose: () => void;
}

export default function UnresolvedModal({
  unresolved,
  pickingForId,
  onStartMapPick,
  onResolveCoords,
  onClose,
}: UnresolvedModalProps) {
  const [queries, setQueries] = useState<Record<string, string>>({});
  const [candidates, setCandidates] = useState<
    Record<string, { lat: number; lng: number; displayName: string }[]>
  >({});
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleGeocode = async (item: UnresolvedRestaurant) => {
    const q = (queries[item.id] ?? item.default_query).trim();
    if (!q) return;
    setLoadingId(item.id);
    setErrorMsg(null);
    try {
      const results = await geocodePlaceTaiwan(q);
      setCandidates((prev) => ({ ...prev, [item.id]: results }));
      if (results.length === 0) {
        setErrorMsg(`找不到「${q}」的座標，建議改用「點地圖補標」手動標記位置。`);
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Geocoding 失敗，請改用地圖點選補標。");
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/45 p-4">
      <div className="max-h-[85vh] w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl flex flex-col">
        <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3">
          <div>
            <h2 className="text-base font-bold text-stone-900">
              待確認座標清單（{unresolved.length} 筆）
            </h2>
            <p className="text-xs text-stone-500">
              可透過關鍵字自動 Geocoding 補齊，或直接點選地圖位置手動補標
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {errorMsg && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {errorMsg}
            </div>
          )}

          {unresolved.map((item) => {
            const isResolved =
              typeof item.resolvedLat === "number" && typeof item.resolvedLng === "number";
            const list = candidates[item.id] ?? [];

            return (
              <div
                key={item.id}
                className="rounded-xl border border-stone-200 bg-stone-50 p-3 space-y-2 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-stone-900">{item.name}</span>
                      {isResolved ? (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          已補標完成
                        </span>
                      ) : (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          待補標座標
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-stone-600">{item.reason}</div>
                  </div>
                  {item.ig_url && (
                    <a
                      href={item.ig_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-pink-50 px-2 py-1 text-[11px] font-semibold text-pink-700 hover:bg-pink-100"
                    >
                      <Instagram className="h-3.5 w-3.5" />
                      原貼文
                    </a>
                  )}
                </div>

                <p className="text-stone-700 leading-relaxed">{item.summary}</p>

                {isResolved && (
                  <div className="flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-emerald-900 border border-emerald-200">
                    <MapPin className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      目前座標：{item.resolvedLat!.toFixed(5)}, {item.resolvedLng!.toFixed(5)}
                      {item.resolvedAddress ? `（${item.resolvedAddress}）` : ""}
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5 pt-1">
                  <input
                    type="text"
                    value={queries[item.id] ?? item.default_query}
                    onChange={(e) =>
                      setQueries((prev) => ({ ...prev, [item.id]: e.target.value }))
                    }
                    placeholder="輸入店名或地址關鍵字搜尋…"
                    className="flex-1 min-w-[160px] rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs focus:border-orange-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={loadingId === item.id}
                    onClick={() => handleGeocode(item)}
                    className="inline-flex items-center gap-1 rounded-lg bg-stone-800 px-2.5 py-1.5 font-semibold text-white hover:bg-stone-900 disabled:opacity-60"
                  >
                    <Search className="h-3.5 w-3.5" />
                    {loadingId === item.id ? "搜尋中…" : "自動查詢"}
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartMapPick(item)}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-semibold transition ${
                      pickingForId === item.id
                        ? "bg-orange-600 text-white"
                        : "bg-orange-100 text-orange-800 hover:bg-orange-200"
                    }`}
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    點地圖補標
                  </button>
                </div>

                {list.length > 0 && (
                  <div className="space-y-1 pt-1">
                    <div className="text-[11px] font-semibold text-stone-500">
                      點擊以下查詢結果即可套用座標：
                    </div>
                    {list.map((cand, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() =>
                          onResolveCoords(item, cand.lat, cand.lng, cand.displayName)
                        }
                        className="block w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-left text-[11px] text-stone-700 hover:border-orange-400 hover:bg-orange-50"
                      >
                        📍 {cand.displayName} ({cand.lat.toFixed(4)}, {cand.lng.toFixed(4)})
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
