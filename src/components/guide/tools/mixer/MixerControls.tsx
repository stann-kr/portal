"use client";

import { forwardRef, useRef, type KeyboardEvent, type PointerEvent } from "react";
import { cn } from "@/lib/utils";
import { EQ_TWELVE, clampUnit, formatEqLabel } from "./logic";

type EqKnobProps = {
  label: string;
  channelLabel: string;
  value: number;
  warn?: boolean;
  onChange: (value: number) => void;
  onInteract?: () => void;
};

export function EqKnob({
  label,
  channelLabel,
  value,
  warn = false,
  onChange,
  onInteract,
}: EqKnobProps) {
  const dragRef = useRef<{ startY: number; startValue: number } | null>(null);
  const angle = -135 + clampUnit(value) * 270;
  const valueText = formatEqLabel(value);
  const isAtTwelve = Math.abs(value - EQ_TWELVE) <= 0.03;

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { startY: event.clientY, startValue: value };
    onInteract?.();
  };

  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (!dragRef.current) return;
    const deltaY = dragRef.current.startY - event.clientY;
    const next = clampUnit(dragRef.current.startValue + deltaY / 110);
    onChange(next);
  };

  const handlePointerEnd = (event: PointerEvent<HTMLButtonElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const handleDoubleClick = () => {
    onInteract?.();
    onChange(EQ_TWELVE);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    let next: number | null = null;
    if (event.key === "ArrowUp" || event.key === "ArrowRight") next = clampUnit(value + 0.05);
    else if (event.key === "ArrowDown" || event.key === "ArrowLeft") next = clampUnit(value - 0.05);
    else if (event.key === "PageUp") next = clampUnit(value + 0.15);
    else if (event.key === "PageDown") next = clampUnit(value - 0.15);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = 1;
    else if (event.key === "0" || event.key === "Backspace") next = EQ_TWELVE;

    if (next === null) return;
    event.preventDefault();
    onInteract?.();
    onChange(next);
  };

  return (
    <div className="flex flex-col items-center gap-1">
      <span className="font-mono text-[11px] font-medium text-secondary-foreground">{label}</span>
      <button
        type="button"
        role="slider"
        aria-label={`${channelLabel} ${label} 노브 (두 번 누르면 12시)`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(value * 100)}
        aria-valuetext={valueText}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onDoubleClick={handleDoubleClick}
        onKeyDown={handleKeyDown}
        className={cn(
          "relative flex size-11 touch-none select-none items-center justify-center rounded-full transition-colors duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
          warn ? "bg-warning-muted" : "bg-muted hover:bg-plate-key-hi",
        )}
      >
        {/* 12시 기준 눈금 */}
        <span
          aria-hidden="true"
          className={cn(
            "absolute top-0.5 h-1.5 w-0.5",
            isAtTwelve ? "bg-foreground" : "bg-faint",
          )}
        />
        {/* 회전 노브 몸체 */}
        <span
          aria-hidden="true"
          style={{ transform: `rotate(${angle}deg)` }}
          className={cn(
            "relative flex size-8 items-start justify-center rounded-full border",
            warn
              ? "border-warning-border bg-background"
              : "border-border bg-background",
          )}
        >
          <span
            className={cn(
              "mt-1 h-3 w-0.5",
              warn ? "bg-warning" : "bg-foreground",
            )}
          />
        </span>
      </button>
      <span className="font-mono text-[11px] tabular-nums text-muted-foreground">{valueText}</span>
    </div>
  );
}

type ChannelFaderProps = {
  channelLabel: string;
  value: number;
  onChange: (value: number) => void;
  onInteract?: () => void;
};

export function ChannelFader({
  channelLabel,
  value,
  onChange,
  onInteract,
}: ChannelFaderProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const updateFromClientY = (clientY: number) => {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    if (rect.height <= 0) return;
    const ratio = 1 - (clientY - rect.top) / rect.height;
    onChange(clampUnit(ratio));
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.currentTarget.setPointerCapture(event.pointerId);
    draggingRef.current = true;
    onInteract?.();
    updateFromClientY(event.clientY);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    updateFromClientY(event.clientY);
  };

  const handlePointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    let next: number | null = null;
    if (event.key === "ArrowUp" || event.key === "ArrowRight") next = clampUnit(value + 0.05);
    else if (event.key === "ArrowDown" || event.key === "ArrowLeft") next = clampUnit(value - 0.05);
    else if (event.key === "PageUp") next = clampUnit(value + 0.15);
    else if (event.key === "PageDown") next = clampUnit(value - 0.15);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = 1;
    if (next === null) return;
    event.preventDefault();
    onInteract?.();
    onChange(next);
  };

  const percent = Math.round(clampUnit(value) * 100);

  return (
    <div className="flex flex-col items-center gap-1.5">
      <span className="font-mono text-[11px] text-secondary-foreground">페이더</span>
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={`${channelLabel} 채널 페이더`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={`${percent}%`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onKeyDown={handleKeyDown}
        className="relative flex h-32 w-11 touch-none select-none items-center justify-center bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {/* 중앙 레일 */}
        <span aria-hidden="true" className="h-28 w-0.5 bg-faint" />
        {/* 채워진 높이 */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-2 w-1 bg-foreground/40"
          style={{ height: `${clampUnit(value) * 112}px` }}
        />
        {/* 페이더 손잡이 */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute flex h-5 w-9 items-center justify-center bg-primary"
          style={{ bottom: `calc(${clampUnit(value) * 100}% - ${clampUnit(value) * 20}px)` }}
        >
          <span className="h-0.5 w-5 bg-primary-foreground" />
        </span>
      </div>
      <span className="font-mono text-[11px] tabular-nums text-muted-foreground">{percent}%</span>
    </div>
  );
}

export const LevelMeter = forwardRef<HTMLDivElement, { label: string }>(function LevelMeter(
  { label },
  ref,
) {
  return (
    <div className="flex flex-col items-center gap-1.5" aria-label={label}>
      <span className="font-mono text-[11px] text-muted-foreground">미터</span>
      <div className="relative h-32 w-3 bg-muted" aria-hidden="true">
        <div
          ref={ref}
          className="absolute inset-x-0 bottom-0 h-full origin-bottom bg-foreground"
          style={{ transform: "scaleY(0.05)" }}
        />
      </div>
      <span className="font-mono text-[11px] text-muted-foreground">PRE</span>
    </div>
  );
});
