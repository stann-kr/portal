"use client";

import { createContext, useCallback, useContext } from "react";
import { usePathname, useRouter } from "next/navigation";

export const TabLocationContext = createContext<{
  tabId: string;
  href: string;
  active: boolean;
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

export function useTabPathname() {
  const tab = useTabLocation();
  const pathname = usePathname();
  return tab ? tab.href.split(/[?#]/u)[0] : pathname;
}
