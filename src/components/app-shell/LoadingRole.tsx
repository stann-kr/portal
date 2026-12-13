"use client";

import { createContext, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { getLegacyCalendarRedirect, getLegacyCurriculumRedirect, STUDENT_LEGACY_REDIRECTS } from "@/lib/legacy-dashboard-routes";
import { legacyPortalSectionRedirect } from "@/lib/portal-location";
import type { AppRole } from "./navigation";

/** 첫 응답 뒤에는 검증된 셸의 역할을 사용한다. 이름·계정 ID·열람 범위는 전달하지 않는다. */
export const LoadingRole = createContext<AppRole>("student");

export function LoadingRoleProvider({ role, children }: { role: AppRole; children: ReactNode }) {
  return <LoadingRole.Provider value={role}>{children}</LoadingRole.Provider>;
}

/** 주소만으로 목적지가 정해지는 경우 셸과 본문은 같은 화면을 준비한다. 이동 자체는 서버가 맡는다. */
export function useLayoutLocation(role: AppRole) {
  const path = (usePathname() ?? "").replace(/\/+$/u, "");
  // 첫 대시보드 이동은 proxy가 쿼리를 보존한다.
  const pathname = path === "/dashboard" ? `/dashboard/${role}` : path;
  const searchParams = new URLSearchParams(useSearchParams()?.toString());
  let target: string | null = null;
  if (pathname === "/dashboard/calendar") target = getLegacyCalendarRedirect(role);
  else if (pathname === "/dashboard/student/curriculum") target = getLegacyCurriculumRedirect();
  else if (pathname === "/dashboard/student/assignments") target = STUDENT_LEGACY_REDIRECTS.assignments;
  else if (pathname === "/dashboard/student" || pathname === "/dashboard/admin") {
    target = legacyPortalSectionRedirect({ section: searchParams.get("section") ?? undefined });
  } else if (/^\/dashboard\/admin\/students\/(?!archived\/)[^/]+\/digging$/u.test(pathname)) {
    target = pathname.replace(/\/digging$/u, "?tab=digging");
  }
  if (!target) return { pathname, searchParams };
  const [destination, query] = target.split("?");
  return { pathname: destination, searchParams: new URLSearchParams(query) };
}
