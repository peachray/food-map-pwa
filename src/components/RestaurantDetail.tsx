"use client";

import React from "react";
import {
  ExternalLink,
  Instagram,
  MapPin,
  Navigation,
  TrainFront,
  X,
  MessageSquareQuote,
  Tag,
  Wallet,
} from "lucide-react";
import type { Restaurant } from "@/types/restaurant";
import { formatDistance } from "@/lib/geo";

interface RestaurantDetailProps {
  restaurant: Restaurant;
  distanceFromUserMeters?: number | null;
  onClose: () => void;
  onStartDirectNav: (restaurant: Restaurant) => void;
  onStartTransitNav: (restaurant: Restaurant) => void;
}

export default function RestaurantDetail({
  restaurant,
  distanceFromUserMeters,
  onClose,
  onStartDirectNav,
  onStartTransitNav,
}: RestaurantDetailProps) {
  const hasCoords = typeof restaurant.lat === "number" && typeof restaurant.lng === "number";

  const googleMapsPlaceUrl = hasCoords
    ? `https://www.google.com/maps/search/?api=1&query=${restaurant.lat},${restaurant.lng}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        `${restaurant.name} ${restaurant.address ?? restaurant.city ?? ""}`
      )}`;

  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xl">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            {restaurant.types.map((t) => (
              <span
                key={t}
                className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-semibold text-orange-800"
              >
                <Tag className="h-3 w-3" />
                {t}
              </span>
            ))}
            {restaurant.price && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                <Wallet className="h-3 w-3" />
                {restaurant.price}
              </span>
            )}
            {typeof distanceFromUserMeters === "number" && (
              <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                距你 {formatDistance(distanceFromUserMeters)}
              </span>
            )}
          </div>
          <h3 className="mt-1.5 text-lg font-bold text-stone-900 leading-snug">
            {restaurant.name}
          </h3>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="關閉詳情"
          className="rounded-full p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* 地址資訊 */}
      <div className="mt-2 flex items-start gap-1.5 text-xs text-stone-600">
        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-orange-600" />
        <span>
          {restaurant.address ||
            `${restaurant.city ?? ""} ${restaurant.district ?? ""}`.trim() ||
            "尚未提供詳細地址（可於待確認座標補標）"}
        </span>
      </div>

      {/* IG 貼文重點摘要（依隱私規範絕對不顯示任何 IG 作者帳號或名字） */}
      {restaurant.summary && (
        <div className="mt-3 rounded-xl bg-stone-50 p-3 text-xs leading-relaxed text-stone-800 border border-stone-100">
          <div className="mb-1 font-semibold text-stone-500">貼文重點摘要</div>
          <p>{restaurant.summary}</p>
        </div>
      )}

      {/* 留言區評價摘要 */}
      {restaurant.top_reviews && restaurant.top_reviews.length > 0 && (
        <div className="mt-3 space-y-1.5">
          <div className="flex items-center gap-1 text-xs font-semibold text-stone-600">
            <MessageSquareQuote className="h-3.5 w-3.5 text-orange-500" />
            <span>留言區評價摘要</span>
          </div>
          <ul className="space-y-1">
            {restaurant.top_reviews.map((rev, i) => (
              <li
                key={i}
                className="rounded-lg border border-stone-100 bg-orange-50/40 px-2.5 py-1.5 text-xs text-stone-700"
              >
                • {rev}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* 4 個核心操作按鈕 */}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={!hasCoords}
          onClick={() => onStartDirectNav(restaurant)}
          className="flex items-center justify-center gap-1.5 rounded-xl bg-orange-600 px-3 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-orange-700 disabled:cursor-not-allowed disabled:bg-stone-300 active:scale-95 transition"
        >
          <Navigation className="h-4 w-4" />
          直接導航到這間
        </button>

        <button
          type="button"
          disabled={!hasCoords}
          onClick={() => onStartTransitNav(restaurant)}
          className="flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-stone-300 active:scale-95 transition"
        >
          <TrainFront className="h-4 w-4" />
          捷運導航到這間
        </button>

        <a
          href={googleMapsPlaceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-50"
        >
          <ExternalLink className="h-3.5 w-3.5 text-emerald-600" />
          開啟 Google Maps 地標
        </a>

        {restaurant.ig_url ? (
          <a
            href={restaurant.ig_url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-1.5 rounded-xl border border-pink-200 bg-pink-50 px-3 py-2 text-xs font-semibold text-pink-800 hover:bg-pink-100"
          >
            <Instagram className="h-3.5 w-3.5" />
            看 IG 原始影片
          </a>
        ) : (
          <div className="flex items-center justify-center rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-400">
            無原始連結
          </div>
        )}
      </div>
    </div>
  );
}
