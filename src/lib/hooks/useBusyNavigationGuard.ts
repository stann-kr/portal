/**
 * @file src/lib/hooks/useBusyNavigationGuard.ts
 * @description 제출·업로드 중 SPA 링크 이동과 문서 이탈로 성공 후 정리가 끊기는 것을 막는다.
 */
"use client";

import { useEffect } from "react";
import { usePaneLeaveCheck } from "@/components/app-shell/panes/pane-guards";
import { useTabLocation } from "@/components/app-shell/tabs/tab-location";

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
    };
    const preventUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };

    if (!scoped) document.addEventListener("click", preventLinkNavigation, true);
    window.addEventListener("beforeunload", preventUnload);
    return () => {
      document.removeEventListener("click", preventLinkNavigation, true);
      window.removeEventListener("beforeunload", preventUnload);
    };
  }, [locked, scoped, tab]);
}
