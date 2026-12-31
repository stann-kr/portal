import { useLayoutEffect, useRef } from "react";
import { keyboardInsetPx } from "@/components/editor/keyboard-inset";

/** 짧은 흔들림은 무시하고, 방향을 바꾸면 직전 극점부터 센다. */
export function mobileBarScroll(previous: { hidden: boolean; edge: number }, top: number, max: number, locked: boolean) {
  const edge = Math.max(0, Math.min(top, max));
  if (locked || max <= 104 || top <= 0 || top >= max) return { hidden: false, edge };
  if (previous.hidden && top <= previous.edge - 8) return { hidden: false, edge };
  if (!previous.hidden && top >= previous.edge + 16) return { hidden: true, edge };
  return { hidden: previous.hidden, edge: previous.hidden ? Math.max(previous.edge, edge) : Math.min(previous.edge, edge) };
}

const OVERLAY = "[role=dialog], [role=alertdialog], [role=menu], .portal-menu";
const INTERACTIVE = `input, textarea, select, [contenteditable=true], [role=textbox], [data-keep-topbar], ${OVERLAY}`;
const OPEN = `${OVERLAY}, [data-keep-topbar] [aria-expanded=true]`;

/** 본문 스크롤만 읽는다. 목록·시트 안에서 스크롤해도 앱의 머리줄은 그대로다. */
export function useMobileTopBarScroll(route: string, pending?: boolean) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const bar = ref.current;
    if (!bar || pending) return;
    const mobile = window.matchMedia("(width < 48rem), (pointer: coarse)");
    const viewport = window.visualViewport;
    let state = { hidden: false, edge: window.scrollY };
    const reset = () => {
      state = { hidden: false, edge: window.scrollY };
      bar.removeAttribute("data-scrolled-away");
    };
    const focused = () => bar.contains(document.activeElement) || document.activeElement?.closest(INTERACTIVE);
    const focus = () => { if (focused()) reset(); };
    const resize = () => {
      if (viewport && keyboardInsetPx(window.innerHeight, viewport)) reset();
    };
    const scroll = () => {
      if (!mobile.matches) return;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const locked = !!focused() || !!(viewport && keyboardInsetPx(window.innerHeight, viewport))
        || Array.from(document.querySelectorAll(OPEN)).some((element) => element.getClientRects().length > 0);
      state = mobileBarScroll(state, window.scrollY, max, locked);
      bar.toggleAttribute("data-scrolled-away", state.hidden);
    };
    window.addEventListener("scroll", scroll, { passive: true });
    document.addEventListener("focusin", focus);
    mobile.addEventListener("change", reset);
    viewport?.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("scroll", scroll);
      document.removeEventListener("focusin", focus);
      mobile.removeEventListener("change", reset);
      viewport?.removeEventListener("resize", resize);
      reset();
    };
  }, [route, pending]);
  return ref;
}
