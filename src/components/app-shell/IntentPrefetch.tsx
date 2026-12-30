/**
 * @file src/components/app-shell/IntentPrefetch.tsx
 * @description 누를 기색이 보이면 그 화면을 내용까지 미리 받는다. 국내에서도 포탈 요청은 먼 접속 지점을 거쳐 한 번에 0.4초쯤
 * 걸리는데, Link의 기본 미리 받기는 뼈대(loading.tsx)만 받아 누를 때마다 그만큼 기다렸다.
 * - 메뉴(`data-warm-links`): 화면이 자리 잡은 뒤, 마우스가 메뉴 영역에 들어올 때, 모바일 서랍을 열 때(`warmLinks`).
 * - 목록: 화면이 자리 잡으면 보이는 글 가운데 맨 위 몇 개.
 * - 그 밖의 링크: 마우스가 잠깐 머물 때, 손가락이 닿고 스크롤이 아닐 때, 키보드 초점이 갈 때.
 * 받은 내용은 30초만 다시 쓴다(next.config.ts `staleTimes.static`). 그 안에서는 다시 불러도 요청하지 않는다.
 * 화면 렌더는 읽기뿐이고(정기 과제 회차 만들기는 몇 번 해도 같다) 열람 기록은 실제로 그려진 뒤에만 남는다.
 */
"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { PrefetchKind } from "next/dist/client/components/router-reducer/router-reducer-types";
import { currentStudentViewId } from "@/lib/student-view";
import { intentPrefetchHref, isDocumentHref } from "./intent-prefetch";

const HOVER_MS = 60;
/** 스크롤을 시작한 손가락은 이 안에 pointercancel이 온다. */
const TOUCH_MS = 30;
const SETTLE_MS = 1_000;
/** 화면이 열리며 보내는 요청(기록·동기화)이 받아 둔 내용을 비우는 시간. 이 안에 비워지면 한 번 더 받는다. */
const REWARM_WINDOW_MS = 6_000;
const WARM_DOCUMENTS = 3;
const WARM_EVENT = "portal:warm-links";
const MENU_LINKS = "[data-warm-links] a[href]";

/** 이 링크들을 바로 미리 받는다. */
export function warmLinks(links: Iterable<Element>) {
  window.dispatchEvent(new CustomEvent<Iterable<Element>>(WARM_EVENT, { detail: links }));
}

function savesData(): boolean {
  return (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
}

function isInView(link: Element): boolean {
  const box = link.getBoundingClientRect();
  return box.width > 0 && box.bottom > 0 && box.top < window.innerHeight;
}

export function IntentPrefetch() {
  const router = useRouter();
  const pathname = usePathname();
  const onInvalidate = useRef<() => void>(() => {});

  useEffect(() => {
    // 학생 시선 탭은 누르기 전에 화면을 받지 않는다.
    if (currentStudentViewId() !== null) return;
    let timer: number | undefined;
    let waiting: string | null = null;
    const prefetch = (href: string) => {
      if (navigator.onLine === false || savesData()) return;
      router.prefetch(href, { kind: "full" as PrefetchKind, onInvalidate: () => onInvalidate.current() });
    };
    const cancel = () => {
      window.clearTimeout(timer);
      waiting = null;
    };
    const intend = (target: EventTarget | null, delay: number) => {
      const href = intentPrefetchHref(target, window.location);
      if (href === waiting) return;
      cancel();
      if (!href) return;
      waiting = href;
      timer = window.setTimeout(() => prefetch(href), delay);
    };
    let menu: Element | null = null;
    const onOver = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || !(event.target instanceof Element)) return;
      const entered = event.target.closest("[data-warm-links]");
      if (entered && entered !== menu) warmLinks(entered.querySelectorAll("a[href]"));
      menu = entered;
      intend(event.target, HOVER_MS);
    };
    const onDown = (event: PointerEvent) => { if (event.pointerType !== "mouse") intend(event.target, TOUCH_MS); };
    const onFocus = (event: FocusEvent) => {
      if (event.target instanceof Element && event.target.matches(":focus-visible")) intend(event.target, HOVER_MS);
    };
    const onWarm = (event: Event) => {
      for (const link of (event as CustomEvent<Iterable<Element>>).detail) {
        // 게시판마다 목록 전체를 한꺼번에 받지 않고 실제로 가리킨 링크만 받는다.
        if (link.hasAttribute("data-intent-only")) continue;
        const href = intentPrefetchHref(link, window.location);
        if (href) prefetch(href);
      }
    };
    document.addEventListener("pointerover", onOver, { passive: true });
    document.addEventListener("pointerdown", onDown, { passive: true });
    document.addEventListener("pointercancel", cancel, { passive: true });
    document.addEventListener("focusin", onFocus);
    window.addEventListener(WARM_EVENT, onWarm);
    return () => {
      cancel();
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("pointercancel", cancel);
      document.removeEventListener("focusin", onFocus);
      window.removeEventListener(WARM_EVENT, onWarm);
    };
  }, [router]);

  useEffect(() => {
    if (currentStudentViewId() !== null) return;
    let timer: number;
    let rewarmed = false;
    const openedAt = Date.now();
    const warm = () => {
      if (document.visibilityState === "hidden") return;
      const documents = [...document.querySelectorAll("#main-content a[href]")].filter((link) => {
        const href = intentPrefetchHref(link, window.location);
        return href !== null && isDocumentHref(href) && isInView(link);
      });
      warmLinks([...documents.slice(0, WARM_DOCUMENTS), ...[...document.querySelectorAll(MENU_LINKS)].filter(isInView)]);
    };
    timer = window.setTimeout(warm, SETTLE_MS);
    // 그 뒤의 주기 새로고침까지 따라 받지는 않는다(탭 하나가 30초마다 메뉴 전체를 받게 된다).
    onInvalidate.current = () => {
      if (rewarmed || Date.now() - openedAt > REWARM_WINDOW_MS) return;
      rewarmed = true;
      window.clearTimeout(timer);
      timer = window.setTimeout(warm, SETTLE_MS / 2);
    };
    return () => {
      window.clearTimeout(timer);
      onInvalidate.current = () => {};
    };
  }, [pathname]);

  return null;
}
