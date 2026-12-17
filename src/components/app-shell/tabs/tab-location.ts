"use client";

import { createContext, useCallback, useContext } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { TabId } from "./tab-state";

export const TabLocationContext = createContext<{
  tabId: TabId;
  href: string;
  active: boolean;
  visible?: boolean;
  isCurrent: () => boolean;
  rename: (title: string) => void;
} | null>(null);

export function useTabLocation() {
  return useContext(TabLocationContext);
}

export function useTabRefresh() {
  const router = useRouter();
  const tab = useTabLocation();
  return useCallback(() => {
    if (!tab || tab.isCurrent()) router.refresh();
  }, [router, tab]);
}

export function useTabHref() {
  return useTabLocation()?.href;
}

export function useTabPathname() {
  const tab = useTabLocation();
  const pathname = usePathname();
  return tab ? tab.href.split(/[?#]/u)[0] : pathname;
}
