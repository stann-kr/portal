"use client";

import { forwardRef, useRef, type KeyboardEvent, type PointerEvent } from "react";
import { cn } from "@/lib/utils";
import style from "./mixer.module.css";
import { EQ_TWELVE, clampUnit, formatEqLabel, type Band } from "./eq";

type EqKnobProps = {
  band: Band;
  channelLabel: string;
  value: number;
  warn?: boolean;
  onChange: (value: number) => void;
  onInteract?: () => void;
};

export function EqKnob({
  band,
  channelLabel,
  value,
  warn = false,
  onChange,
  onInteract,
}: EqKnobProps) {
  const dragRef = useRef<{ pointerId: number; startY: number; startValue: number } | null>(null);
  const angle = -135 + clampUnit(value) * 270;
  const { label } = band;
  const valueText = formatEqLabel(value, band);

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { pointerId: event.pointerId, startY: event.clientY, startValue: value };
    onInteract?.();
  };

  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    const deltaY = dragRef.current.startY - event.clientY;
    const next = clampUnit(dragRef.current.startValue + deltaY / 110);
    onChange(next);
  };

  const handlePointerEnd = (event: PointerEvent<HTMLButtonElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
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
    onChange(Math.round(next * 1000) / 1000);
  };

  return (
    <div data-band={band.key} className={cn(style.knob, warn && style.warn)}>
      <span className={style.name}>{label}</span>
      <button
        type="button"
        role="slider"
        aria-label={`${channelLabel} ${label} 노브 (두 번 누르면 12시)`}
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(value * 100)}
        aria-valuetext={valueText}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onLostPointerCapture={handlePointerEnd}
        onContextMenu={(event) => event.preventDefault()}
        onDoubleClick={handleDoubleClick}
        onKeyDown={handleKeyDown}
        className={style.turn}
      >
        <svg viewBox="0 0 80 80" aria-hidden="true">
          {TICKS.map((tick) => (
            <path key={tick} d="M40 3.5v5.5" transform={`rotate(${-135 + tick * 27} 40 40)`} stroke="currentColor" strokeWidth={tick % 5 ? 1.4 : 2.4} opacity={tick % 5 ? 0.6 : 1} />
          ))}
          <circle cx="40" cy="40" r="26" fill="var(--hw-key-hi)" />
          <path d="M40 15v15" transform={`rotate(${angle} 40 40)`} stroke="var(--hw-ink)" strokeWidth="3" />
        </svg>
      </button>
      <span className={style.value}>{valueText}</span>
    </div>
  );
}

const TICKS = Array.from({ length: 11 }, (_, i) => i);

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
  const draggingRef = useRef<number | null>(null);

  const updateFromClientY = (clientY: number) => {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    if (rect.height <= 0) return;
    // 손잡이 중심과 눈금의 양 끝을 맞춘다.
    const capHeight = track.firstElementChild?.getBoundingClientRect().height ?? 0;
    const ratio = 1 - (clientY - rect.top - capHeight / 2) / Math.max(1, rect.height - capHeight);
    onChange(clampUnit(ratio));
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.currentTarget.setPointerCapture(event.pointerId);
    draggingRef.current = event.pointerId;
    onInteract?.();
    updateFromClientY(event.clientY);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (draggingRef.current !== event.pointerId) return;
    updateFromClientY(event.clientY);
  };

  const handlePointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (draggingRef.current !== event.pointerId) return;
    draggingRef.current = null;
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
    <div className={style.fader}>
      <span className={style.name}>페이더</span>
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={`${channelLabel} 채널 페이더`}
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={`${percent}%`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onLostPointerCapture={handlePointerEnd}
        onContextMenu={(event) => event.preventDefault()}
        onKeyDown={handleKeyDown}
        className={style.slot}
      >
        <span aria-hidden="true" className={style.cap} style={{ bottom: `calc(${clampUnit(value)} * (100% - 30px))` }} />
      </div>
      <span className={style.value}>{percent}%</span>
    </div>
  );
}

export const LevelMeter = forwardRef<HTMLDivElement, { label: string }>(function LevelMeter(
  { label },
  ref,
) {
  return (
    <div className={style.meter} aria-label={label}>
      <span className={style.name}>미터</span>
      <div className={style.leds} aria-hidden="true">
        {/* 크기만큼 가린 막을 줄여 아래부터 켜진 칸이 보이게 한다. */}
        <div ref={ref} className={style.lit} style={{ clipPath: "inset(95% 0 0 0)" }} />
      </div>
      <span className={style.value}>PRE</span>
    </div>
  );
});
