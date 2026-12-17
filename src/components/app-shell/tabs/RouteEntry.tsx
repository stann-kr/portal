"use client";

import { createContext, useContext, useLayoutEffect, useRef, type ComponentProps } from "react";
import type { NoteDocEditor } from "@/components/notes/NoteDocEditor";
import { useTabPathname } from "./tab-location";
import { RouteSkeleton } from "@/components/ui/route-skeletons";
import type { GuideNavPage } from "@/components/guide/GuidePageNav";
import type { GuideReadingScreen } from "@/components/guide/GuideReadingScreen";

export type WorkRoute = { pathname: string; actorId: string; readAt: number } & (
  | { kind: "note"; data: ComponentProps<typeof NoteDocEditor> }
  | { kind: "guide"; pages: readonly GuideNavPage[]; data: ComponentProps<typeof GuideReadingScreen> }
);

export const RouteEntryContext = createContext<((route: WorkRoute, token: symbol) => () => void) | null>(null);

/** The page supplies an authorized payload. The persistent layout alone renders its editor. */
export function RouteEntry({ route }: { route: WorkRoute }) {
  const register = useContext(RouteEntryContext);
  const token = useRef(Symbol());
  useLayoutEffect(() => register?.(route, token.current), [register, route]);
  return <RouteSkeleton kind={route.kind === "note" ? "note" : "guide-page"} role="admin" search={new URLSearchParams()} />;
}


export const WorkRouteUnavailableContext = createContext<((pathname: string) => void) | null>(null);

/** Only committed unavailable screens report a failed work route. Loading never invalidates a tab. */
export function WorkRouteUnavailable() {
  const unavailable = useContext(WorkRouteUnavailableContext);
  const pathname = useTabPathname();
  useLayoutEffect(() => { if (pathname) unavailable?.(pathname); }, [pathname, unavailable]);
  return null;
}
