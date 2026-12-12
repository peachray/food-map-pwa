"use client";

import React, { useState } from "react";
import { AlertTriangle, ChevronDown, ChevronUp, Compass, ExternalLink, ShieldAlert } from "lucide-react";
import type { GpsState } from "@/types/restaurant";

interface GpsDiagnosticBarProps {
  gps: GpsState;
  onRequestLocate: () => void;
}

export default function GpsDiagnosticBar({ gps, onRequestLocate }: GpsDiagnosticBarProps) {
  const [guideOpen, setGuideOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"chrome" | "safari" | "incognito">("chrome");

  return (
    <div className="space-y-1.5">
      {/* LINE / IG / FB 內建瀏覽器偵測警告橫幅 */}
      {gps.inAppBrowser && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950 shadow-sm">
          <ExternalLink className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div className="flex-1 leading-relaxed">
            <span className="font-bold">偵測到 {gps.inAppBrowser} 內建瀏覽器：</span>
            內建瀏覽器常會封鎖硬體 GPS 與 PWA 安裝，請點選右上／右下選單，改用{" "}
            <span className="font-semibold underline">Safari 或 Chrome 外部瀏覽器</span> 開啟以獲得完整定位與導航體驗。
          </div>
        </div>
      )}

      {/* 定位狀態診斷列 */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-xs ${
          gps.status === "error"
            ? "border-rose-200 bg-rose-50 text-rose-900"
            : gps.status === "tracking"
            ? "border-emerald-200 bg-emerald-50 text-emerald-900"
            : "border-stone-200 bg-white text-stone-700"
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {gps.status === "error" ? (
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-600" />
          ) : (
            <Compass
              className={`h-3.5 w-3.5 shrink-0 ${
                gps.status === "locating"
                  ? "animate-spin text-orange-500"
                  : gps.status === "tracking"
                  ? "text-emerald-600"
                  : "text-stone-400"
              }`}
            />
          )}

          <span className="truncate font-medium">
            {gps.status === "idle" &&
              `尚未定位（${gps.isMobile ? "手機將啟用高精確度 GPS" : "電腦將採用快速網路定位"}）`}
            {gps.status === "locating" && "正在呼叫原生定位硬體，請允許瀏覽器位置存取…"}
            {gps.status === "tracking" && gps.position && (
              <>
                GPS 即時追蹤中 · 誤差約 ±{Math.round(gps.position.accuracy ?? 20)}m
                {typeof gps.position.heading === "number" && !Number.isNaN(gps.position.heading)
                  ? ` · 航向 ${Math.round(gps.position.heading)}°`
                  : ""}
              </>
            )}
            {gps.status === "error" && (gps.errorMessage || "定位失敗，請檢查權限設定")}
          </span>

          {gps.isIncognitoLikely && (
            <span className="inline-flex items-center gap-1 rounded-full bg-stone-200 px-2 py-0.5 text-[10px] font-medium text-stone-700">
              <ShieldAlert className="h-3 w-3" />
              無痕相容模式
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onRequestLocate}
            className="rounded-lg bg-orange-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-orange-700 active:scale-95 transition"
          >
            用目前位置當起點
          </button>
          <button
            type="button"
            onClick={() => setGuideOpen((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-100"
          >
            定位教學
            {guideOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </button>
        </div>
      </div>

      {/* 展開式定位排錯教學（Chrome / Safari / 無痕模式） */}
      {guideOpen && (
        <div className="rounded-xl border border-stone-200 bg-white p-3 text-xs text-stone-700 shadow-sm">
          <div className="mb-2 flex items-center gap-1.5 border-b border-stone-100 pb-2">
            {(
              [
                { id: "chrome", label: "Chrome 瀏覽器" },
                { id: "safari", label: "Safari (iPhone/Mac)" },
                { id: "incognito", label: "無痕／私密模式" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-lg px-2.5 py-1 font-medium transition ${
                  activeTab === tab.id
                    ? "bg-orange-100 text-orange-800"
                    : "text-stone-600 hover:bg-stone-100"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === "chrome" && (
            <ol className="list-decimal space-y-1 pl-4 leading-relaxed">
              <li>點擊網址列左側的「鎖頭／設定圖示」→「權限」→ 將「位置」改為「允許」。</li>
              <li>若使用 Android 手機，請下拉系統快捷列確認「位置資訊 (GPS)」已開啟。</li>
              <li>電腦版若誤差較大，請開啟 Wi-Fi（即使連有線網路，開啟 Wi-Fi 也能大幅提升定位精度）。</li>
            </ol>
          )}

          {activeTab === "safari" && (
            <ol className="list-decimal space-y-1 pl-4 leading-relaxed">
              <li>前往 iPhone「設定」→「隱私權與安全性」→「定位服務」→ 確認已開啟。</li>
              <li>在下方 App 清單找到「Safari 網站」→ 改為「使用 App 期間」並開啟「準確位置」。</li>
              <li>或在 Safari 網址列點「大小 / 頁面設定」→「網站設定」→「位置」設為「允許」。</li>
            </ol>
          )}

          {activeTab === "incognito" && (
            <ol className="list-decimal space-y-1 pl-4 leading-relaxed">
              <li>本應用所有篩選、定位與補標狀態皆可運作於記憶體與降級儲存，無痕模式不會閃退或無法篩選。</li>
              <li>部分瀏覽器在無痕模式預設每次詢問定位權限，若曾不小心點選「封鎖」，請開新無痕分頁或點擊網址列權限圖示重設。</li>
              <li>Safari 私密瀏覽請確認未勾選完全封鎖位置請求，建議加入主畫面以獨立 PWA 視窗使用。</li>
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
