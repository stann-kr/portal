"use client";

import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { clampPaneRatio, type paneRatioBounds } from "./pane-ratio";

export function PaneDivider({ ratio, bounds, onPreview, onCommit, leftId = "portal-primary-pane", left = "편집 노트", right }: {
  ratio: number;
  bounds: ReturnType<typeof paneRatioBounds>;
  onPreview: (value: number) => void;
  onCommit: (value: number) => void;
  leftId?: string;
  left?: string;
  right?: string;
}) {
  const drag = useRef<{ id: number; start: number; ratio: number; next: number } | null>(null);
  return (
    <div className="pane-divider-slot">
      <div
        className="pane-divider focus-visible:outline-2 focus-visible:outline-ring"
        role="separator"
        tabIndex={0}
        aria-label={`${left} 너비`}
        aria-orientation="vertical"
        aria-controls={leftId}
        aria-valuemin={Number(bounds.min.toFixed(1))}
        aria-valuemax={Number(bounds.max.toFixed(1))}
        aria-valuenow={Number(ratio.toFixed(1))}
        aria-valuetext={`${left} ${Math.round(ratio)}%`}
        onKeyDown={(event) => {
          if (event.key === "Escape" && drag.current) {
            event.preventDefault();
            onPreview(drag.current.ratio);
            drag.current = null;
            return;
          }
          const step = bounds.available ? 1600 / bounds.available : 0;
          const value = { ArrowLeft: ratio - step, ArrowRight: ratio + step, Home: bounds.min, End: bounds.max }[event.key];
          if (value === undefined || event.nativeEvent.isComposing) return;
          event.preventDefault();
          onCommit(clampPaneRatio(value, bounds));
        }}
        onPointerDown={(event) => {
          if (event.button !== 0 || !bounds.available) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { id: event.pointerId, start: event.clientX, ratio, next: ratio };
        }}
        onPointerMove={(event) => {
          const current = drag.current;
          if (!current || current.id !== event.pointerId) return;
          current.next = clampPaneRatio(current.ratio + (event.clientX - current.start) * 100 / bounds.available, bounds);
          onPreview(current.next);
        }}
        onPointerUp={(event) => {
          if (drag.current?.id !== event.pointerId) return;
          onCommit(drag.current.next);
          drag.current = null;
        }}
        onLostPointerCapture={() => {
          if (!drag.current) return;
          onPreview(drag.current.ratio);
          drag.current = null;
        }}
      />
      <div className="pane-ratio-keys" role="group" aria-label="칸 너비 바로 조절">
        <Button variant="ghost" type="button" size="sm" onClick={() => onCommit(bounds.max)}>{right ? `${left} 넓게` : "주 화면 넓게"}</Button>
        <Button variant="ghost" type="button" size="sm" onClick={() => onCommit(clampPaneRatio(50, bounds))}>반반</Button>
        <Button variant="ghost" type="button" size="sm" onClick={() => onCommit(bounds.min)}>{right ? `${right} 넓게` : "옆 화면 넓게"}</Button>
      </div>
    </div>
  );
}
