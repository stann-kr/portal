"use client";

import { useEffect } from "react";
import { useTabLocation, useTabSearchParams } from "@/components/app-shell/tabs/tab-location";
import { useNicknamePending } from "@/components/auth/NicknameProvider";
import { useStudentView } from "@/components/student-view/StudentViewContext";
import { requestOpenNotificationSettings } from "./enable-device";
import { currentStudentViewId } from "@/lib/student-view";

/** 계정 메뉴가 있는 셸과 별개로, 주소는 현재 역할 홈의 작업 탭에서 바꾼다. */
export function NotificationLink() {
  const tab = useTabLocation();
  const requested = useTabSearchParams()?.get("notifications") === "1";
  const nicknamePending = useNicknamePending();
  const view = useStudentView();
  useEffect(() => {
    if (!requested || nicknamePending || view || (tab && !tab.active)) return;
    // 계정 메뉴의 listener가 붙고 활동명 창이 닫힌 뒤 연다.
    const frame = requestAnimationFrame(() => {
      const url = new URL(window.location.href);
      if (currentStudentViewId() !== null || url.searchParams.get("notifications") !== "1") return;
      if (!requestOpenNotificationSettings()) return;
      url.searchParams.delete("notifications", "1");
      const href = url.pathname + url.search + url.hash;
      if (tab?.updateHref) tab.updateHref(href, "replace");
      else window.history.replaceState(null, "", href);
    });
    return () => cancelAnimationFrame(frame);
  }, [requested, nicknamePending, view, tab]);
  return null;
}
