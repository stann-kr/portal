/**
 * @file src/components/app-shell/panel-preferences.ts
 * @description 왼쪽 아이콘 레일·커뮤니티 게시판·오른쪽 수업 도구 접기의
 * 기기별 1비트 쿠키 읽기·쓰기와 임시/수동 접기 우선순위 계산.
 * 식별자·메모·권한 정보는 싣지 않으며, 쿠키 저장이 막혀도 현재 탭 메모리에 선호를 남긴다.
 */

import { currentStudentViewId } from "@/lib/student-view";
export const NAV_RAIL_COOKIE = "portal-nav-rail";
export const BOARDS_FOLD_COOKIE = "portal-boards-fold";
export const TOOLS_FOLD_COOKIE = "portal-tools-fold";

export const PANE_RATIO_COOKIE = "portal-pane-ratio";

export type PanelCookieName = typeof NAV_RAIL_COOKIE | typeof TOOLS_FOLD_COOKIE | typeof BOARDS_FOLD_COOKIE;
export type PanelPreferenceKey = "navRail" | "toolsFolded" | "boardsFolded";

export type PanelPreferences = {
  /** true면 넓은 화면(md 이상) 왼쪽 메뉴를 64px 아이콘 레일로 접는다. */
  navRail: boolean;
  /** true면 넓은 화면(xl 이상) 오른쪽 수업 도구를 0px로 접는다. */
  toolsFolded: boolean;
  boardsFolded?: boolean;
  /** false면 이 기기에 저장된 메뉴 접기 선택이 없다. 이때만 본문 폭으로 기본 접힘을 정한다. 없으면 저장된 것으로 본다. */
  navRailSaved?: boolean;
};

/**
 * 저장된 선택이 없을 때 메뉴를 아이콘 레일로 접는 화면 폭. 펼친 메뉴(240px)를 뺀 본문이 61rem(976px)보다 좁으면 접는다.
 * 좁은 화면(48rem 미만)은 메뉴 서랍이라 해당하지 않는다.
 */
export const AUTO_NAV_RAIL_QUERY = "(min-width: 48rem) and (max-width: 1215.98px)";

/** 180일. 명시적으로 토글할 때만 갱신한다. */
export const PANEL_COOKIE_MAX_AGE = 60 * 60 * 24 * 180;

export const DEFAULT_PANEL_PREFERENCES: PanelPreferences = {
  navRail: false,
  toolsFolded: false,
  boardsFolded: false,
};

const COOKIE_BY_KEY: Record<PanelPreferenceKey, PanelCookieName> = {
  navRail: NAV_RAIL_COOKIE,
  toolsFolded: TOOLS_FOLD_COOKIE,
  boardsFolded: BOARDS_FOLD_COOKIE,
};

type CookieStoreLike = {
  get(name: string): { value: string } | undefined;
};

type CookieDocumentLike = {
  cookie: string;
};

/** 0/1만 유효한 값으로 받고, 없거나 잘못된 값은 null(= 기본값 사용)로 돌린다. */
export function parsePanelCookieFlag(value: string | null | undefined): boolean | null {
  if (value === "1") return true;
  if (value === "0") return false;
  return null;
}

/** `document.cookie` 또는 Cookie 헤더 문자열에서 해당 쿠키 값을 읽는다. 잘못된 값은 기본값(false). */
export function readPanelCookie(cookieHeader: string | null | undefined, name: PanelCookieName): boolean {
  if (!cookieHeader) return false;
  let matched: boolean | null = null;
  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() !== name) continue;
    matched = parsePanelCookieFlag(part.slice(separator + 1).trim());
  }
  return matched ?? false;
}

/** 서버 `cookies()`에서 패널 선호를 읽는다. 없거나 잘못된 값은 기본값(펼침)이다. */
export function readPanelPreferences(store: CookieStoreLike | null | undefined): PanelPreferences {
  if (!store) return { ...DEFAULT_PANEL_PREFERENCES };
  const navRail = parsePanelCookieFlag(store.get(NAV_RAIL_COOKIE)?.value);
  return {
    navRail: navRail ?? false,
    navRailSaved: navRail !== null,
    boardsFolded: parsePanelCookieFlag(store.get(BOARDS_FOLD_COOKIE)?.value) ?? false,
    toolsFolded: parsePanelCookieFlag(store.get(TOOLS_FOLD_COOKIE)?.value) ?? false,
  };
}

/** `document.cookie`에 쓰는 문자열. host 전용, Path=/, SameSite=Lax, HTTPS면 Secure, 180일. */
export function serializePanelCookie(
  name: PanelCookieName,
  collapsed: boolean,
  { secure = false }: { secure?: boolean } = {},
): string {
  return `${name}=${collapsed ? "1" : "0"}; Max-Age=${PANEL_COOKIE_MAX_AGE}; Path=/; SameSite=Lax${secure ? "; Secure" : ""}`;
}

/** 쿠키 쓰기가 차단되거나 예외가 나도 현재 탭에서 선택한 상태를 잃지 않도록 메모리에 보관한다. */
const tabMemory: Partial<PanelPreferences> = {};

export function readTabPanelPreference(key: PanelPreferenceKey, fallback = false): boolean {
  return tabMemory[key] ?? fallback;
}

export function resetTabPanelPreferences(): void {
  delete tabMemory.navRail;
  delete tabMemory.toolsFolded;
  delete tabMemory.boardsFolded;
}

/**
 * 패널 선호를 현재 탭 메모리에 기록하고, 가능하면 기기 쿠키에도 저장한다.
 * 쿠키가 차단되었거나 쓰기 예외가 나도 예외를 던지지 않고 탭 메모리는 유지하며 `persisted: false`를 돌려준다.
 */
export function writePanelPreference(
  key: PanelPreferenceKey,
  collapsed: boolean,
  options: {
    target?: CookieDocumentLike | null;
    secure?: boolean;
  } = {},
): { persisted: boolean; value: boolean } {
  tabMemory[key] = collapsed;
  // 학생 시선 탭의 선택은 이 탭에서만 쓴다(cookie는 다른 탭의 다음 화면까지 바꾼다).
  if (currentStudentViewId() !== null) return { persisted: false, value: collapsed };
  const cookieName = COOKIE_BY_KEY[key];
  const target = options.target !== undefined
    ? options.target
    : (typeof document !== "undefined" ? document : null);
  if (!target) return { persisted: false, value: collapsed };

  const secure = options.secure ?? (typeof window !== "undefined" && window.location?.protocol === "https:");
  const serialized = serializePanelCookie(cookieName, collapsed, { secure });
  try {
    target.cookie = serialized;
    const current = readPanelCookieRaw(target.cookie, cookieName);
    return { persisted: current === collapsed, value: collapsed };
  } catch {
    return { persisted: false, value: collapsed };
  }
}

function readPanelCookieRaw(cookieHeader: string | null | undefined, name: PanelCookieName): boolean | null {
  if (!cookieHeader) return null;
  let matched: boolean | null = null;
  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() !== name) continue;
    matched = parsePanelCookieFlag(part.slice(separator + 1).trim());
  }
  return matched;
}

/**
 * 넓은 화면 왼쪽 메뉴의 수동 선호와 임시 접기(분할 제안 등) 상태.
 * - 임시 접기는 저장된 선호를 바꾸지 않으며 해제 시 원래 선호로 돌아간다.
 * - 임시 접기 중 사용자가 직접 토글하면 수동 선택이 우선하고 임시 상태를 비운다.
 */
export type NavRailState = {
  savedCollapsed: boolean;
  temporaryCollapsed: boolean;
};

export function createNavRailState(savedCollapsed: boolean): NavRailState {
  return { savedCollapsed, temporaryCollapsed: false };
}

export function isNavRailCollapsed(state: NavRailState): boolean {
  return state.savedCollapsed || state.temporaryCollapsed;
}

export function applyTemporaryNavRail(state: NavRailState): NavRailState {
  if (state.savedCollapsed) return state;
  return { savedCollapsed: false, temporaryCollapsed: true };
}

export function clearTemporaryNavRail(state: NavRailState): NavRailState {
  if (!state.temporaryCollapsed) return state;
  return { savedCollapsed: state.savedCollapsed, temporaryCollapsed: false };
}

export function toggleManualNavRail(state: NavRailState): NavRailState {
  const next = !isNavRailCollapsed(state);
  return { savedCollapsed: next, temporaryCollapsed: false };
}

let tabPaneRatio: number | undefined;

export function readPaneRatio(fallback: number): number {
  if (tabPaneRatio !== undefined) return tabPaneRatio;
  try {
    const value = document.cookie.split(";").find((part) => part.trim().startsWith(`${PANE_RATIO_COOKIE}=`));
    const ratio = Number(value?.split("=")[1]);
    return ratio > 0 && ratio < 100 ? ratio : fallback;
  } catch {
    return fallback;
  }
}

export function writePaneRatio(ratio: number) {
  tabPaneRatio = ratio;
  if (currentStudentViewId() !== null) return;
  try {
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${PANE_RATIO_COOKIE}=${ratio.toFixed(2)}; Max-Age=${PANEL_COOKIE_MAX_AGE}; Path=/; SameSite=Lax${secure}`;
  } catch {
    // Keep the explicit preference for this tab when cookies are unavailable.
  }
}
