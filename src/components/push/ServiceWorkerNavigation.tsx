"use client";

import { useEffect } from "react";
import { useProgressRouter } from "@/components/app-shell/NavigationProgress";
import { deferPaneNavigation } from "@/components/app-shell/panes/pane-navigation";
import { currentStudentViewId } from "@/lib/student-view";
import { safeReturnPath } from "@/lib/safe-return-path";
import { canonicalInAppHref } from "@/lib/legacy-dashboard-routes";

/** 알림이 열 주소로 받아도 되는 값: 같은 출처의 경로만(정규화 뒤 `//`·backslash 포함 거부). */
export function safeNotificationPath(value: unknown): string | null {
  return safeReturnPath(value, "") || null;
}

/**
 * 알림을 눌렀을 때 Service Worker(public/sw.js)가 보낸 이동 부탁을 받아 앱 안 이동으로 옮긴다.
 * 전에는 열린 화면도 문서를 새로 받아 셸까지 다시 그렸다. 답("navigated")을 못 받으면 Service Worker가 문서 이동한다.
 * 문서 이동은 proxy가 예전 주소를 넘기고 브라우저가 hash를 그대로 붙인다.
 */
export function ServiceWorkerNavigation() {
  const router = useProgressRouter();
  useEffect(() => {
    const container = typeof navigator === "undefined" ? undefined : navigator.serviceWorker;
    if (!container) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: unknown; url?: unknown } | null;
      if (!data || data.type !== "portal:navigate") return;
      // 알림은 관리자에게 온 것이다. 학생 시선 탭은 맡지 않고 Service Worker가 문서 이동으로 관리자 화면을 연다.
      if (currentStudentViewId() !== null) return;
      const path = safeNotificationPath(data.url);
      if (!path) return;
      // 이미 보낸 알림의 예전 주소는 앱 안에서 먼저 정식 주소로 바꾼다. 서버 redirect를 거치면 hash(`#digging-day-날짜`)를 잃는다.
      const href = canonicalInAppHref(path);
      const navigate = () => router.push(href);
      // 답장은 앱이 이동 요청을 맡았다는 뜻이다. 확인 창이 열려도 요청을 이어서 보여 준다.
      if (!deferPaneNavigation("notification", navigate, undefined, href)) navigate();
      event.ports[0]?.postMessage("navigated");
    };
    container.addEventListener("message", onMessage);
    return () => container.removeEventListener("message", onMessage);
  }, [router]);
  return null;
}
