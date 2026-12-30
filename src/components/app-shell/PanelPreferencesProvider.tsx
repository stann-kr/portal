"use client";

import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import {
  AUTO_NAV_RAIL_QUERY,
  DEFAULT_PANEL_PREFERENCES,
  writePanelPreference,
  type PanelPreferences,
} from "./panel-preferences";

type PanelPreferencesContextValue = PanelPreferences & {
  setBoardsFolded: (folded: boolean) => void;
  setNavRail: (collapsed: boolean) => void;
  toggleNavRail: () => void;
  setToolsFolded: (folded: boolean) => void;
  toggleToolsFolded: () => void;
};

const PanelPreferencesContext = createContext<PanelPreferencesContextValue | null>(null);

/**
 * AppShell이 첫 렌더에서 읽은 쿠키 선호를 스켈레톤(AppShellSkeleton)과 실제 셸(AppSidebar)·
 * 노트 화면(NoteLessonFrame·NoteLoading)이 같은 값으로 공유하게 한다.
 */
export function PanelPreferencesProvider({
  initial = DEFAULT_PANEL_PREFERENCES,
  children,
}: {
  initial?: PanelPreferences;
  children?: ReactNode;
}) {
  const [navRail, setNavRailState] = useState(initial.navRail);
  const [boardsFolded, setBoardsFoldedState] = useState(initial.boardsFolded ?? false);
  const setBoardsFolded = useCallback((folded: boolean) => {
    setBoardsFoldedState(folded);
    writePanelPreference("boardsFolded", folded);
  }, []);
  const [toolsFolded, setToolsFoldedState] = useState(initial.toolsFolded);
  // 사용자가 메뉴 접기를 고른 적이 없으면 화면 폭을 따라 접고 편다. 한 번 고르면 그 선택만 따른다.
  const [navRailChosen, setNavRailChosen] = useState(initial.navRailSaved ?? true);

  useLayoutEffect(() => {
    if (navRailChosen || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(AUTO_NAV_RAIL_QUERY);
    const follow = () => setNavRailState(query.matches);
    follow();
    query.addEventListener("change", follow);
    return () => query.removeEventListener("change", follow);
  }, [navRailChosen]);

  const setNavRail = useCallback((collapsed: boolean) => {
    setNavRailChosen(true);
    setNavRailState(collapsed);
    writePanelPreference("navRail", collapsed);
  }, []);

  const toggleNavRail = useCallback(() => {
    setNavRailChosen(true);
    setNavRailState((previous) => {
      const next = !previous;
      writePanelPreference("navRail", next);
      return next;
    });
  }, []);

  const setToolsFolded = useCallback((folded: boolean) => {
    setToolsFoldedState(folded);
    writePanelPreference("toolsFolded", folded);
  }, []);

  const toggleToolsFolded = useCallback(() => {
    setToolsFoldedState((previous) => {
      const next = !previous;
      writePanelPreference("toolsFolded", next);
      return next;
    });
  }, []);

  const value = useMemo<PanelPreferencesContextValue>(() => ({
    navRail,
    boardsFolded,
    setBoardsFolded,
    toolsFolded,
    setNavRail,
    toggleNavRail,
    setToolsFolded,
    toggleToolsFolded,
  }), [navRail, boardsFolded, setBoardsFolded, toolsFolded, setNavRail, toggleNavRail, setToolsFolded, toggleToolsFolded]);

  return (
    <PanelPreferencesContext.Provider value={value}>
      {children}
    </PanelPreferencesContext.Provider>
  );
}

/** Provider 밖(단독 테스트 등)에서는 null을 돌려 각 컴포넌트가 로컬 상태로 안전하게 동작하게 한다. */
export function useOptionalPanelPreferences(): PanelPreferencesContextValue | null {
  return useContext(PanelPreferencesContext);
}

/** 읽기 전용 조회(스켈레톤 등). Provider 밖이면 기본값(모두 펼침)을 돌려준다. */
export function usePanelPreferences(): PanelPreferences {
  const context = useContext(PanelPreferencesContext);
  if (!context) return DEFAULT_PANEL_PREFERENCES;
  return { boardsFolded: context.boardsFolded, navRail: context.navRail, toolsFolded: context.toolsFolded };
}
