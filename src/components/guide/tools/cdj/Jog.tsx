"use client";

import { useRef, type Ref } from "react";
import style from "./controls.module.css";

export function Jog({ label, indicator, turn, touch, lift, hint, mode }: {
  label: string;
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
      <svg viewBox="0 0 240 240" aria-hidden="true">
        <circle cx="120" cy="120" r="119" fill="var(--color-foreground)" />
        <circle cx="120" cy="120" r="114" fill="none" stroke="var(--color-background)" strokeOpacity=".5" />
        {Array.from({ length: 32 }, (_, i) => <circle key={i} cx="120" cy="22" r="7.2"
          transform={`rotate(${i * 11.25} 120 120)`} fill="var(--color-background)" opacity=".28" />)}
        <circle cx="120" cy="120" r="81" fill="var(--color-row)" />
        <circle cx="120" cy="120" r="76" stroke="var(--color-faint)" fill="none" />
        <circle cx="120" cy="120" r="54" fill="var(--color-foreground)" />
        <circle cx="120" cy="120" r="48" stroke="var(--color-background)" strokeDasharray="1 4.027" fill="none" />
        <g ref={indicator}><path d="M117 41h6v25h-6z" fill="var(--color-highlight)" /></g>
        <g fill="var(--color-background)" textAnchor="middle" fontWeight="600">
          <text x="120" y="118" fontSize="16">{mode}</text>
          <text x="120" y="136" fontSize="11">−　 /　 +</text>
        </g>
      </svg>
    </button>
  );
}

export function Tempo({ value, change, hint }: { value: number; change: (v: number) => void; hint?: () => void }) {
  return <label className={style.fader} onPointerEnter={hint} onFocus={hint}>
    TEMPO<span>−6</span>
    <input type="range" aria-label="TEMPO" aria-valuetext={value.toFixed(2) + "%"} min="-6" max="6" step="0.02"
      value={value} onChange={e => change(e.target.valueAsNumber)} />
    <span>+6</span>
  </label>;
}
