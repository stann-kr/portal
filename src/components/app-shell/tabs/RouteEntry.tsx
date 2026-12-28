"use client";

import { createContext, useContext, useLayoutEffect, useRef, type ComponentProps, type ReactNode } from "react";
import type { NoteDocEditor } from "@/components/notes/NoteDocEditor";
import { useTabPathname } from "./tab-location";
import { WORK_HOME, workResource } from "./tab-state";
import { LoadingRole } from "../LoadingRole";
import { RouteSkeleton } from "@/components/ui/route-skeletons";
import type { RouteSkeletonKind } from "@/components/ui/route-skeleton-kind";
import type { GuideNavPage } from "@/components/guide/GuidePageNav";
import type { GuideReadingScreen } from "@/components/guide/GuideReadingScreen";

export type WorkRoute = { pathname: string; actorId: string; readAt: number; search?: string; studentId?: string; restoreUnavailable?: boolean } & (
  | { kind: "note"; data: ComponentProps<typeof NoteDocEditor>; referenceSearch?: string;
      /** 학생이 연 노트는 보이는 칸에서 열람을 한 번 남긴다. */
      recordView?: boolean }
  | { kind: "guide"; pages: readonly GuideNavPage[]; data: ComponentProps<typeof GuideReadingScreen> }
  | { kind: "page"; title: string; body: ReactNode; skeleton: RouteSkeletonKind; promotedNote?: string;
      activeStudentIds?: readonly string[] }
);

export const RouteEntryContext = createContext<((route: WorkRoute, token: symbol) => () => void) | null>(null);
export const StandaloneWorkHomeContext = createContext(false);

/** The page supplies an authorized payload. The persistent layout alone renders its editor. */
export function RouteEntry({ route }: { route: WorkRoute }) {
  const register = useContext(RouteEntryContext);
  const role = useContext(LoadingRole);
  const standaloneHome = useContext(StandaloneWorkHomeContext);
  const standalone = standaloneHome && route.kind === "page" && (["admin", "student"] as const).some((owner) =>
    workResource(route.pathname + (route.search ? `?${route.search}` : ""), { role: owner, admin: true }) === WORK_HOME[owner].resource);
  const token = useRef(Symbol());
  useLayoutEffect(() => standalone ? undefined : register?.(route, token.current), [register, route, standalone]);
  // 읽기 화면은 탭 호스트 없이 재사용해도 정식 본문을 그린다. 노트 편집기는 호스트만 소유한다.
  if ((!register || standalone) && route.kind === "page") return route.body;
  return <RouteSkeleton kind={route.kind === "page" ? route.skeleton : route.kind === "note" ? "note" : "guide-page"} role={role} search={new URLSearchParams()} />;
}


export const WorkRouteUnavailableContext = createContext<((pathname: string, revoked?: boolean) => void) | null>(null);
export const WorkRouteErrorContext = createContext<((pathname: string) => void) | null>(null);

/** Only committed unavailable screens report a failed work route. Loading never invalidates a tab. */
export function WorkRouteUnavailable({ revoked = false }: { /** 이 종류의 화면 전체가 닫혔다(가이드를 닫은 학생). */ revoked?: boolean }) {
  const unavailable = useContext(WorkRouteUnavailableContext);
  const pathname = useTabPathname();
  useLayoutEffect(() => { if (pathname) unavailable?.(pathname, revoked); }, [pathname, revoked, unavailable]);
  return null;
}

export function WorkRouteError() {
  const failed = useContext(WorkRouteErrorContext);
  const pathname = useTabPathname();
  useLayoutEffect(() => { if (pathname) failed?.(pathname); }, [failed, pathname]);
  return null;
}
