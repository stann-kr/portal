import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import style from "./deck.module.css";

export function Key({ name, children, down, up, hold, defer, slide, hint, guided, active, className, style: position }: {
  name: string; children: ReactNode; down: () => void; up?: () => void; hold?: () => void; defer?: boolean;
  /** 누른 채 다른 버튼 위로 끌면 그 버튼도 누른 것으로 친다(마우스는 두 버튼을 함께 누를 수 없다). */
  slide?: { to: string; press: () => void };
  hint?: string; guided?: boolean; active?: boolean; className?: string; style?: CSSProperties;
}) {
  const held = useRef(false);
  const slid = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  function press() {
    if (held.current) return;
    held.current = true;
    slid.current = false;
    if (hold) {
      timer.current = window.setTimeout(() => {
        timer.current = undefined;
        hold();
      }, 1000);
    }
    if (!defer) down();
  }
  function release() {
    if (!held.current) return;
    held.current = false;
    if (defer && timer.current !== undefined) down();
    window.clearTimeout(timer.current);
    up?.();
  }
  return <button type="button" aria-label={name} aria-pressed={active} style={position}
    className={position ? cn(style.part, style.key, className) : className}
    data-hint={hint && name + " · " + hint} data-guide={guided || undefined}
    onClick={e => { if (!up) down(); else if (!e.detail && !held.current) { press(); release(); } }}
    onContextMenu={e => e.preventDefault()}
    onPointerDown={e => {
      if (!up || e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      e.preventDefault();
      press();
    }}
    onPointerMove={e => {
      if (!slide || !held.current || slid.current) return;
      if (document.elementFromPoint(e.clientX, e.clientY)?.closest("button")?.getAttribute("aria-label") === slide.to) { slid.current = true; slide.press(); }
    }}
    onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}
    onKeyDown={e => {
      if (up && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        if (!e.repeat) press();
      }
    }}
    onKeyUp={e => { if (e.key === " " || e.key === "Enter") { if (up) e.preventDefault(); release(); } }}
    onBlur={release}>{children}</button>;
}
