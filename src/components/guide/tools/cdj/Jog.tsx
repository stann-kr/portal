"use client";

import { useId, useRef, type Ref } from "react";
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

const dimples = Array.from({ length: 36 }, (_, i) => i * 10);
const grooves = Array.from({ length: 9 }, (_, i) => 52 + i * 5.2);

/** 플래터: 도는 부분(바깥 홈·가운데 바늘)만 돌고, 빛은 제자리에 있다. */
function Platter({ indicator, mode, status }: { status?: string; indicator: Ref<SVGGElement>; mode: string }) {
  const id = "jog" + useId().replace(/\W/g, "");
  const url = (name: string) => `url(#${id}${name})`;
  return (
    <svg viewBox="0 0 240 240" aria-hidden="true" className={hardware.hardware}>
      <defs>
        <linearGradient id={id + "rim"} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--hw-rim)" /><stop offset=".45" stopColor="var(--hw-body)" /><stop offset="1" stopColor="var(--hw-dark)" />
        </linearGradient>
        <linearGradient id={id + "dip"} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--hw-edge)" /><stop offset="1" stopColor="var(--hw-rim)" />
        </linearGradient>
        <radialGradient id={id + "top"}>
          <stop offset=".45" stopColor="var(--hw-face)" /><stop offset=".94" stopColor="var(--hw-body)" /><stop offset="1" stopColor="var(--hw-rim)" />
        </radialGradient>
        <linearGradient id={id + "sheen"} x1="0" y1="0" x2="1" y2="1">
          <stop offset=".18" stopColor="var(--hw-light)" stopOpacity="0" /><stop offset=".34" stopColor="var(--hw-light)" stopOpacity=".13" /><stop offset=".48" stopColor="var(--hw-light)" stopOpacity="0" />
          <stop offset=".62" stopColor="var(--hw-light)" stopOpacity="0" /><stop offset=".76" stopColor="var(--hw-light)" stopOpacity=".08" /><stop offset=".9" stopColor="var(--hw-light)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <circle cx="120" cy="120" r="120" fill="var(--hw-edge)" />
      <circle cx="120" cy="120" r="117" fill={url("rim")} />
      <g ref={indicator}>
        {dimples.map((angle) => <g key={angle} transform={`rotate(${angle} 120 120)`}>
          <circle cx="120" cy="14.5" r="6.4" fill="var(--hw-edge)" /><circle cx="120" cy="14.5" r="5.5" fill={url("dip")} />
        </g>)}
        <circle cx="120" cy="120" r="96.5" fill="var(--hw-edge)" />
        <circle cx="120" cy="120" r="94.5" fill={url("top")} />
        {grooves.map((r) => <circle key={r} cx="120" cy="120" r={r} fill="none" stroke="var(--hw-edge)" strokeOpacity=".22" strokeWidth=".7" />)}
        <circle cx="120" cy="120" r="44" fill="var(--hw-void)" />
        <circle cx="120" cy="120" r="36" fill="none" stroke="var(--hw-face)" strokeWidth="6" />
        <path d="M117.7 80.5h4.600v13h-4.600z" fill="var(--hw-light)" />
      </g>
      <circle cx="120" cy="120" r="94.5" fill={url("sheen")} pointerEvents="none" />
      <circle cx="120" cy="120" r="44" fill="none" stroke="var(--hw-line)" strokeWidth=".8" />
      <circle cx="120" cy="120" r="30" fill="var(--hw-void)" />
      {status && <text x="120" y="134" textAnchor="middle" fontSize="10.5" fontWeight="600" fill="var(--hw-loop)">{status}</text>}
      <text x="120" y={status ? 118 : 124} textAnchor="middle" fontSize={mode.length > 2 ? 12.5 : 22} fontWeight="600" fill="var(--hw-ink)">{mode}</text>
    </svg>
  );
}

export function Tempo({ value, change, hint, range = 6 }: { value: number; range?: number; change: (v: number) => void; hint?: () => void }) {
  return <label className={style.fader} onPointerEnter={hint} onFocus={hint} onDoubleClick={() => change(0)}>
    TEMPO<span>−</span>
    <input type="range" aria-label="TEMPO" aria-valuetext={value.toFixed(2) + "%"} min={-range} max={range} step={tempoStep(range)}
      value={value} onChange={e => change(e.target.valueAsNumber)} />
    <span>+</span>
  </label>;
}
