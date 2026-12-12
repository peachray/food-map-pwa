"use client";

import React, { useRef, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

interface DraggableBottomSheetProps {
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  peekHeader: React.ReactNode;
  children: React.ReactNode;
}

export default function DraggableBottomSheet({
  expanded,
  onExpandedChange,
  peekHeader,
  children,
}: DraggableBottomSheetProps) {
  const [dragDeltaY, setDragDeltaY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const startYRef = useRef<number | null>(null);

  const beginDrag = (clientY: number) => {
    startYRef.current = clientY;
    setIsDragging(true);
    setDragDeltaY(0);
  };

  const moveDrag = (clientY: number) => {
    if (startYRef.current === null) return;
    const delta = clientY - startYRef.current;
    // 限制過度拖曳範圍，保持手感穩定
    setDragDeltaY(Math.max(-240, Math.min(240, delta)));
  };

  const endDrag = () => {
    if (startYRef.current === null) return;
    if (!expanded && dragDeltaY < -42) {
      onExpandedChange(true);
    } else if (expanded && dragDeltaY > 42) {
      onExpandedChange(false);
    }
    startYRef.current = null;
    setIsDragging(false);
    setDragDeltaY(0);
  };

  // Peek Mode 約佔畫面底部 15%（約 104px），Expanded Mode 約佔 62vh
  const baseHeightStyle = expanded ? "62dvh" : "15dvh";
  const clampedTranslate = isDragging
    ? expanded
      ? Math.max(0, dragDeltaY)
      : Math.min(0, dragDeltaY)
    : 0;

  return (
    <div
      style={{
        height: baseHeightStyle,
        minHeight: expanded ? "340px" : "96px",
        maxHeight: expanded ? "76dvh" : "132px",
        transform: clampedTranslate !== 0 ? `translateY(${clampedTranslate}px)` : undefined,
      }}
      className={`lg:hidden fixed inset-x-0 bottom-7 z-[750] flex flex-col rounded-t-2xl border-t border-stone-200 bg-white shadow-[0_-8px_30px_rgba(0,0,0,0.16)] ${
        isDragging ? "transition-none" : "transition-all duration-300 ease-out"
      }`}
    >
      {/* 頂部把手與收合／展開切換區（支援觸控上下滑動與點擊切換） */}
      <div
        onTouchStart={(e) => beginDrag(e.touches[0].clientY)}
        onTouchMove={(e) => moveDrag(e.touches[0].clientY)}
        onTouchEnd={endDrag}
        onMouseDown={(e) => {
          beginDrag(e.clientY);
          const onWinMove = (ev: MouseEvent) => moveDrag(ev.clientY);
          const onWinUp = () => {
            endDrag();
            window.removeEventListener("mousemove", onWinMove);
            window.removeEventListener("mouseup", onWinUp);
          };
          window.addEventListener("mousemove", onWinMove);
          window.addEventListener("mouseup", onWinUp);
        }}
        className="shrink-0 cursor-grab active:cursor-grabbing select-none border-b border-stone-100 px-3.5 pt-2 pb-2"
      >
        {/* 灰色橫條把手 (Drag Handle) */}
        <div className="mx-auto mb-1.5 h-1.5 w-12 rounded-full bg-stone-300" />

        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">{peekHeader}</div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onExpandedChange(!expanded);
            }}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-stone-200 bg-stone-100 px-2.5 py-1 text-[11px] font-bold text-stone-700 hover:bg-stone-200"
          >
            {expanded ? (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                收合看地圖
              </>
            ) : (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                展開步驟
              </>
            )}
          </button>
        </div>
      </div>

      {/* 內容滾動區：展開後可流暢上下捲動，不與拖曳把手衝突 */}
      <div
        className={`flex-1 overflow-y-auto overscroll-contain p-3 ${
          expanded ? "block" : "hidden"
        }`}
      >
        {children}
      </div>
    </div>
  );
}
