"use client";

import { useRef, type Ref } from "react";
import { cn } from "@/lib/utils";
import { tempoStep } from "./deck";
import hardware from "../hardware.module.css";
import style from "./controls.module.css";

export function Jog({ label, indicator, turn, touch, lift, hint, mode, status }: {
  label: string;
  status?: string;
  indicator: Ref<SVGGElement>;
  turn: (turns: number) => void;
  touch?: (top: boolean) => void;
  lift?: () => void;
  hint?: () => void;
  mode: string;
}) {
  const drag = useRef<{ id: number; angle: number; x: number; y: number } | null>(null);
  function end(id: number) {
    if (drag.current?.id !== id) return;
    drag.current = null;
    lift?.();
  }
  return (
    <button type="button" className={style.jog} aria-label={label + " · 좌우 방향키로 돌립니다"}
      onPointerEnter={hint} onFocus={hint} onContextMenu={e => e.preventDefault()}
      onPointerDown={e => {
        if (drag.current || e.button !== 0) return;
        const box = e.currentTarget.getBoundingClientRect();
        const x = box.left + box.width / 2, y = box.top + box.height / 2;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { id: e.pointerId, angle: Math.atan2(e.clientY - y, e.clientX - x), x, y };
        touch?.(Math.hypot(e.clientX - x, e.clientY - y) < box.width * 0.33);
      }}
      onPointerMove={e => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        const angle = Math.atan2(e.clientY - d.y, e.clientX - d.x);
        const delta = angle - d.angle;
        d.angle = angle;
        if (delta && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8)
          turn(Math.atan2(Math.sin(delta), Math.cos(delta)) / (2 * Math.PI));
      }}
      onLostPointerCapture={e => end(e.pointerId)} onPointerUp={e => end(e.pointerId)} onPointerCancel={e => end(e.pointerId)}
      onKeyDown={e => {
        if (!["ArrowLeft", "ArrowRight", "Enter", " "].includes(e.key)) return;
        e.preventDefault();
        if (e.key.startsWith("Arrow")) turn((e.key === "ArrowRight" ? 1 : -1) * (e.shiftKey ? 1 / 8 : 1 / 64));
        else if (!e.repeat) touch?.(true);
      }}
      onKeyUp={e => { if (e.key === "Enter" || e.key === " ") lift?.(); }}
      onBlur={() => { if (!drag.current) lift?.(); }}>
      <Platter indicator={indicator} mode={mode} status={status} />
    </button>
  );
}

/** 플래터: 바깥 고리는 속도, 안쪽 원은 윗면이다. 바늘과 고리의 점이 함께 돈다. */
function Platter({ indicator, mode, status }: { status?: string; indicator: Ref<SVGGElement>; mode: string }) {
  return (
    <svg viewBox="0 0 240 240" aria-hidden="true" className={hardware.hardware}>
      <circle cx="120" cy="120" r="119" fill="var(--hw-key)" />
      <circle cx="120" cy="120" r="94" fill="var(--hw-body)" />
      <g ref={indicator}>
        {DOTS.map((angle) => <circle key={angle} cx="120" cy="13.5" r="2.5" fill="var(--hw-sub)" opacity=".55" transform={`rotate(${angle} 120 120)`} />)}
        <path d="M120 4v19M120 32v42" stroke="var(--hw-ink)" strokeWidth="3" />
      </g>
      <circle cx="120" cy="120" r="93.5" fill="none" stroke="var(--hw-line)" />
      {status && <text x="120" y="140" textAnchor="middle" fontSize="11" fontWeight="600" fill="var(--hw-sub)">{status}</text>}
      <text x="120" y={status ? 122 : 127} textAnchor="middle" fontSize={mode.length > 2 ? 15 : 22} fontWeight="600" fill="var(--hw-ink)">{mode}</text>
    </svg>
  );
}
const DOTS = Array.from({ length: 11 }, (_, i) => (i + 1) * 30);

export function Tempo({ value, change, hint, range = 6 }: { value: number; range?: number; change: (v: number) => void; hint?: () => void }) {
  return <label className={cn(hardware.hardware, style.fader)} onPointerEnter={hint} onFocus={hint} onDoubleClick={() => change(0)}>
    TEMPO<span>−</span>
    <input type="range" aria-label="TEMPO" aria-valuetext={value.toFixed(2) + "%"} min={-range} max={range} step={tempoStep(range)}
      value={value} onChange={e => change(e.target.valueAsNumber)} />
    <span>+</span>
  </label>;
}
