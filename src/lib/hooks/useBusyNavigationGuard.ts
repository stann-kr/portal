/**
 * @file src/lib/hooks/useBusyNavigationGuard.ts
 * @description 제출·업로드 중 SPA 링크 이동, 브라우저 뒤로·앞으로, 문서 이탈로 성공 후 정리가 끊기는 것을 막는다.
 */
"use client";

import { useEffect } from "react";
import { usePaneLeaveCheck } from "@/components/app-shell/panes/pane-guards";
import { useTabLocation } from "@/components/app-shell/tabs/tab-location";

export const BUSY_NAVIGATION_MESSAGE = "업로드나 저장이 끝난 뒤 이동할 수 있습니다.";

type TraverseEvent = Event & { navigationType?: string; cancelable: boolean; hashChange?: boolean };
type BrowserNavigation = EventTarget;

// 한 화면 안의 첨부 파일·본문 이미지는 각자 잠금을 잡고 푼다.
let pageLocks = 0;

export function blockBusyNavigation(): boolean {
  if (!pageLocks) return false;
  announceBlockedNavigation();
  return true;
}

let liveRegion: HTMLElement | null = null;
let announceTimer: number | undefined;

/** 막힌 이동을 화면 낭독기에 알린다. 같은 문구를 다시 읽도록 비웠다가 채운다. */
function announceBlockedNavigation() {
  if (!liveRegion?.isConnected) {
    liveRegion = document.createElement("div");
    liveRegion.setAttribute("role", "status");
    liveRegion.setAttribute("aria-live", "polite");
    liveRegion.dataset.busyNavigationStatus = "";
    liveRegion.className = "sr-only";
    document.body.append(liveRegion);
  }
  const region = liveRegion;
  region.textContent = "";
  window.clearTimeout(announceTimer);
  announceTimer = window.setTimeout(() => { region.textContent = BUSY_NAVIGATION_MESSAGE; }, 50);
}

const withoutHash = (href: string) => href.split("#")[0];

export function useBusyNavigationGuard(locked: boolean, scoped = false): void {
  const tab = useTabLocation();
  usePaneLeaveCheck(tab ? { label: "저장 또는 업로드 중인 입력", blocked: () => locked } : undefined);
  useEffect(() => {
    if (!locked || tab) return;

    const preventLinkNavigation = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element) || !target.closest("a[href]")) return;
      event.preventDefault();
      event.stopPropagation();
      announceBlockedNavigation();
    };
    const preventUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    // 탭 밖(학생) 화면의 뒤로·앞으로. 나란히 보기 칸(scoped)은 칸 이동 규칙이 따로 맡는다.
    const lockedUrl = window.location.href;
    const lockedState: unknown = window.history.state;
    const { navigation } = window as Window & { navigation?: BrowserNavigation };
    const preventTraverse = (nativeEvent: Event) => {
      const event = nativeEvent as TraverseEvent;
      if (event.navigationType !== "traverse" || event.hashChange || !event.cancelable) return;
      event.preventDefault();
      announceBlockedNavigation();
    };
    // Navigation API가 없거나 막을 수 없는 이동은 이미 주소가 바뀐 뒤 온다. 라우터보다 먼저 받아 되돌린다.
    const revertPop = (event: PopStateEvent) => {
      if (withoutHash(window.location.href) === withoutHash(lockedUrl)) return;
      event.stopImmediatePropagation();
      window.history.pushState(lockedState, "", lockedUrl);
      announceBlockedNavigation();
    };

    if (!scoped) {
      pageLocks += 1;
      document.addEventListener("click", preventLinkNavigation, true);
      navigation?.addEventListener("navigate", preventTraverse);
      window.addEventListener("popstate", revertPop, true);
    }
    window.addEventListener("beforeunload", preventUnload);
    return () => {
      if (!scoped) pageLocks -= 1;
      document.removeEventListener("click", preventLinkNavigation, true);
      navigation?.removeEventListener("navigate", preventTraverse);
      window.removeEventListener("popstate", revertPop, true);
      window.removeEventListener("beforeunload", preventUnload);
    };
  }, [locked, scoped, tab]);
}
