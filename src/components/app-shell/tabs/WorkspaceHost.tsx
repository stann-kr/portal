"use client";

import { useCommunityMember } from "@/components/app-shell/CommunityMember";
import { lazy, memo, Suspense, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { pushInApp, replaceInApp } from "../NavigationProgress";
import { PaneGuards } from "../panes/pane-guards";
import { PaneDivider } from "../panes/PaneDivider";
import { Button } from "@/components/ui/button";
import { KEY_GHOST_CLASS } from "@/components/ui/plate";
import { cn } from "@/lib/utils";
import { clampPaneRatio, type workPaneRatioBounds } from "../panes/pane-ratio";
import { deferPaneNavigation, replayPaneNavigation, type PaneLeaveCheck, type PaneLeaveRequest } from "../panes/pane-navigation";
import { RouteContentSlot } from "@/components/ui/route-content-slot";
import { deleteNoteReferenceSearch, noteReferenceSearch } from "@/lib/work-note-links";
import { RouteEntryContext, StandaloneWorkHomeContext, WorkRouteErrorContext, WorkRouteUnavailableContext, type WorkRoute } from "./RouteEntry";
import { TabLocationContext, useWorkRefresh } from "./tab-location";
import { GUIDE_ROOT, isWorkNote, mostRecentTab, moveHomeSection, moveTab, OPEN_TAB_LIMIT, pinTab, registerTab, removeTab, replaceWorkPane, RETAINED_TAB_LIMIT, sameHome, sameWorkPath, tabHistory, tabTraversalIndex, WORK_HOME, workDropLayout, workDropReason, workResource, type WorkDropDestination, type TabId, type Tabs, type WorkPair, type WorkTab } from "./tab-state";
import type { AppRole } from "../navigation";
import { WorkTabBar, type WorkMenuActions } from "./WorkTabBar";
import { convertLegacyMemoSession, describeWorkSession, loadWorkSession, mergeWorkSession, reloadNavigation, resumeEnabled, saveWorkSession, setResumeEnabled, type WorkSession } from "./tab-session";
import { restorableWorkRoute } from "./work-route-registry";

const WorkTabContent = lazy(() => import("./WorkTabContent").then((module) => ({ default: module.WorkTabContent })));
const UNAVAILABLE = "접근할 수 없는 작업";
function workStudentId(resource: string, entry?: WorkRoute | null) {
  return /^(?:student|new-note|day-memo):(.+)$/u.exec(resource)?.[1] ?? entry?.studentId;
}

/** 같은 작업이라도 링크가 편집 대상을 지정하면 해당 탭의 저장부터 확인한다. */
function changesTabTarget(tab: WorkTab<WorkRoute>, url: URL) {
  const before = new URL(tab.href, url.origin);
  const pathChanged = !sameWorkPath(url.pathname, before.pathname);
  if (tab.resource === "memo-board" || tab.resource.startsWith("day-memo:")) {
    return pathChanged || url.search !== before.search;
  }
  if (tab.resource === "home:calendar" || tab.resource === "home:assignments") return false;
  if (tab.resource.startsWith("student:")) {
    return pathChanged || ["tab", "memoDate", "compose"].some((key) => url.searchParams.get(key) !== before.searchParams.get(key));
  }
  // 지난 노트 저장본과 편집기는 한 탭을 공유한다.
  return tab.resource.startsWith("note:") && pathChanged;
}

function linkedHref(tab: WorkTab<WorkRoute>, url: URL) {
  const resource = tab.resource;
  // 작성 중인 노트의 날짜·저장 위치와 인용은 별도 검사에서만 변경한다.
  if (resource.startsWith("new-note:")) return undefined;
  const has = (...keys: string[]) => keys.some((key) => url.searchParams.has(key));
  const targeted = url.hash || has("focus", "guideQuote", "compose") ||
    (resource === "guide" && !sameWorkPath(url.pathname, GUIDE_ROOT)) ||
    (resource === "memo-board" && has("student", "date")) || resource.startsWith("day-memo:") ||
    // 고른 게시판·필터·학생 칸이 주소에 있으면 이미 열린 탭도 그곳으로 옮긴다. 값이 없는 메뉴 링크는 보던 곳을 그대로 연다.
    (resource === "community" && has("boardType", "category", "q")) || (resource === "qna" && has("qnaStatus", "qnaStudent", "qnaQuery")) ||
    (resource.startsWith("student:") && (has("memoDate") || url.pathname.endsWith("/notes") ||
      !["overview", null].includes(url.searchParams.get("tab")))) ||
    (resource === "admin:schedule" && has("student", "date", "item", "preset")) ||
    (resource === "home:calendar" && has("date", "item", "preset", "view")) ||
    (resource === "home:assignments" && has("task")) || (resource === "home:today" && has("notice"));
  return targeted ? url.pathname + url.search + url.hash : undefined;
}

type NavigationIntent =
  | { kind: "replace"; id: TabId; source: WorkTab<WorkRoute>["resource"]; bodyVersion: number; resource: WorkTab<WorkRoute>["resource"]; from: string }
  | { kind: "restore"; id: TabId; resource: WorkTab<WorkRoute>["resource"]; from: string }
  | { kind: "beside"; id: TabId; href: string };

/** 화면 안 전환은 주소가 먼저 바뀐다. 탭이 따라오는 렌더 사이에도 홈 본문을 숨기지 않는다. */
function shownTab(tabs: Tabs<WorkRoute>["tabs"], id: TabId, resource: WorkTab<WorkRoute>["resource"] | null) {
  return tabs.find((tab) => tab.id === id && (tab.resource === resource ||
    sameHome(tab.resource, resource) && !tabs.some((item) => item.resource === resource)));
}

/** 홈 탭은 같은 ID로 구역을 옮기므로, 다른 구역을 보는 탭의 ID를 다시 쓰지 않는다. */
function knownId(identities: ReadonlyMap<string, TabId>, resource: string, tabs: Tabs<WorkRoute>["tabs"]) {
  const id = identities.get(resource);
  return id && !tabs.some((tab) => tab.id === id && tab.resource !== resource) ? id : undefined;
}

const WORK_HISTORY_STATE = "portalWorkHistory";
type BrowserWorkHistory = { actorId: string | undefined; id: TabId; href: string; index: number };

function browserHistoryIndex(tab: WorkTab<WorkRoute>, href: string, actorId?: string) {
  const marker = window.history.state?.[WORK_HISTORY_STATE] as BrowserWorkHistory | undefined;
  const hint = marker?.actorId === actorId && marker?.id === tab.id && marker.href === href ? marker.index : undefined;
  return tabTraversalIndex(tab, href, hint);
}

const CAPACITY = "열어 둔 작업이 많습니다. 탭을 하나 닫고 다시 열어 주세요.";

export function useWorkspace({ role = "admin", guideClosed = false, enabled, splitEnabled, documentsEnabled, memosEnabled, adminEnabled, actorId, pathname, search = "", afterComposition, composing, onClose, preserveRevoked, canPark, ownsReference, secondaryId }: {
  role?: AppRole;
  /** 가이드가 열리지 않은 학생이다. */
  guideClosed?: boolean;
  enabled: boolean;
  splitEnabled?: boolean;
  documentsEnabled?: boolean;
  memosEnabled?: boolean;
  adminEnabled?: boolean;
  search?: string;
  actorId?: string;
  secondaryId?: string | null;
  pathname: string;
  afterComposition: (run: () => void) => void;
  composing: () => boolean;
  onClose: (tab: WorkTab<WorkRoute>) => void;
  preserveRevoked: (tab: WorkTab<WorkRoute>) => void;
  canPark: (tab: WorkTab<WorkRoute>) => boolean;
  ownsReference: (tab?: WorkTab<WorkRoute>) => boolean;
}) {
  const { refresh } = useRouter();
  const [state, setState] = useState<Tabs<WorkRoute>>({ tabs: [], active: null, visit: 0 });
  const [pair, setPair] = useState<WorkPair | null>(null);
  const [preferredRatio, setPreferredRatio] = useState(50);
  const [sessionReady, setSessionReady] = useState(false);
  const [standaloneHome, setStandaloneHome] = useState(false);
  const homeBeside = useRef<string | null>(null);
  const [resume, setResume] = useState<WorkSession | null>(null);
  const [keepRecent, setKeepRecent] = useState(false);
  const sessionOwner = useRef<string | null>(null);
  const persisted = useRef("");
  const restorePair = useRef<{ active: TabId; partner: TabId; phase: "ready" | "loading" } | null>(null);
  const restoreSelection = useRef<TabId | null>(null);
  const navigationIntent = useRef<NavigationIntent | null>(null);
  const [lessonTab, setLessonTab] = useState<TabId | null>(null);
  const assignedLesson = useRef(false);
  const removeLessonTab = useCallback((id: TabId, tabs: Tabs<WorkRoute>["tabs"]) => {
    setLessonTab((previous) => previous === id ? null : previous);
    if (!tabs.some((tab) => tab.id !== id && isWorkNote(tab.resource))) assignedLesson.current = false;
  }, []);
  const home = WORK_HOME[role];
  const member = useCommunityMember();
  const flags = useMemo(() => ({ role, member, guideClosed, documents: documentsEnabled, memos: memosEnabled, admin: adminEnabled }),
    [role, member, guideClosed, documentsEnabled, memosEnabled, adminEnabled]);
  const resourceAt = useCallback((href: string) => workResource(href, flags), [flags]);
  const routeHref = search ? `${pathname}?${search}` : pathname;
  const routeResource = resourceAt(routeHref);
  const [attached, setAttached] = useState<{ token: symbol; pathname: string; id: TabId } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [draftTargetMismatch, setDraftTargetMismatch] = useState<TabId | null>(null);
  const [recent, setRecent] = useState<{ href: string; title: string; studentId?: string }[]>([]);
  const [capacityPath, setCapacityPath] = useState<string | null>(null);
  const [failedPath, setFailedPath] = useState<string | null>(null);
  const deniedPath = useRef<string | null>(null);
  const [parkingOptions, setParkingOptions] = useState<WorkTab<WorkRoute>[]>([]);
  const [sourcePreview, setSourcePreview] = useState<{ tabId: TabId; path: string } | null>(null);
  const pendingParking = useRef<{ entry: WorkRoute; token: symbol; intent: NavigationIntent | null } | null>(null);
  const parkingApproved = useRef<TabId | null>(null);
  const serial = useRef(0);
  const enrolled = useRef<{ readAt: number; ids: Set<string> } | null>(null);
  const studentAccess = useRef(new Map<string, { readAt: number; allowed: boolean }>());
  const studentAllowed = useCallback((studentId?: string) => {
    if (!studentId) return true;
    const roster = enrolled.current;
    const access = studentAccess.current.get(studentId);
    if (access && (!roster || access.readAt >= roster.readAt)) return access.allowed;
    return !roster || roster.ids.has(studentId);
  }, []);
  const identities = useRef(new Map<string, TabId>());
  const focusTarget = useRef<string | null>(null);
  const claimFocus = useCallback((id: TabId) => {
    if (focusTarget.current !== id) return false;
    focusTarget.current = null;
    return true;
  }, []);
  const current = useRef({ state, pair, actorId, enabled, onClose, preserveRevoked, canPark, composing });
  const failedGuidePath = useRef<string | null>(null);
  const requested = useRef<string | null>(null);
  const repeatedGuideAnchor = useRef<string | null>(null);
  const requestedSource = useRef<{ tabId: TabId; path: string } | null>(null);
  const historyNavigation = useRef<{ id: TabId; index: number; href: string } | null>(null);
  // One navigation owns one intent. Only a capacity retry of the same server
  // entry may retain it after registration has consumed it.
  const beginNavigation = useCallback((intent: NavigationIntent | null) => {
    navigationIntent.current = intent;
    pendingParking.current = null;
    parkingApproved.current = null;
  }, []);
  const endNavigation = useCallback(() => {
    beginNavigation(null);
    repeatedGuideAnchor.current = null;
    requested.current = null;
    requestedSource.current = null;
    historyNavigation.current = null;
    setSourcePreview(null);
    setCapacityPath(null);
    setParkingOptions([]);
  }, [beginNavigation]);
  const closingPath = useRef<string | null>(null);
  const surfaceId = useId();
  const active = useMemo(() => attached && sameWorkPath(pathname, attached.pathname) ? shownTab(state.tabs, attached.id, routeResource) : undefined,
    [attached, pathname, routeResource, state.tabs]);

  useLayoutEffect(() => { current.current = { state, pair, actorId, enabled, onClose, preserveRevoked, canPark, composing }; }, [state, pair, actorId, enabled, onClose, preserveRevoked, canPark, composing]);
  useLayoutEffect(() => {
    const attachedTab = attached && sameWorkPath(pathname, attached.pathname) ? state.tabs.find((tab) => tab.id === attached.id) : undefined;
    if (!attached || !attachedTab?.entry || !routeResource || attachedTab.resource === routeResource || !sameHome(attachedTab.resource, routeResource) ||
        navigationIntent.current || pendingParking.current) return;
    const href = window.location.pathname + window.location.search + window.location.hash;
    if (resourceAt(href) !== routeResource) return;
    const { id } = attachedTab;
    const navigation = historyNavigation.current;
    historyNavigation.current = null;
    const marker = window.history.state?.[WORK_HISTORY_STATE] as BrowserWorkHistory | undefined;
    const index = navigation?.id === id && navigation.href === href ? navigation.index
      : marker?.actorId === actorId && marker?.id === id && marker.href === href ? marker.index : undefined;
    const title = restorableWorkRoute(href, flags)?.label ?? attachedTab.title;
    setState((previous) => moveHomeSection(previous, id, { resource: routeResource, href, title }, index));
    const open = state.tabs.find((tab) => tab.resource === routeResource);
    if (open?.entry) {
      setAttached((previous) => previous?.token === attached.token ? { ...previous, id: open.id } : previous);
      setPair((previous) => previous?.includes(id) ? replaceWorkPane(previous, id, open.id) : previous);
    } else if (open) setPair((previous) => previous?.includes(open.id) ? null : previous);
  }, [actorId, attached, flags, pathname, resourceAt, routeResource, state.tabs]);
  useLayoutEffect(() => {
    if (!standaloneHome || state.tabs.length === 0) return;
    const intent = navigationIntent.current;
    // A foreground launch away from the inbox is already moving to its new
    // task. Leave the inbox body in place until that entry commits.
    if (routeResource === home.resource && intent?.kind === "restore" && intent.resource !== routeResource) return;
    if (closingPath.current && resourceAt(closingPath.current) === home.resource) closingPath.current = null;
    setStandaloneHome(false);
  }, [home, resourceAt, routeResource, standaloneHome, state.tabs.length]);
  useLayoutEffect(() => {
    if (!active?.history || state.tabs.length !== 1) return;
    const href = window.location.pathname + window.location.search + window.location.hash;
    if (active.href !== href) return;
    const marker: BrowserWorkHistory = { actorId, id: active.id, href, index: active.history.index };
    const currentState = window.history.state;
    if (currentState !== null && typeof currentState !== "object") return;
    const previous = currentState?.[WORK_HISTORY_STATE] as BrowserWorkHistory | undefined;
    if (previous?.actorId === marker.actorId && previous?.id === marker.id && previous.href === href && previous.index === marker.index) return;
    window.history.replaceState({ ...currentState, [WORK_HISTORY_STATE]: marker }, "", window.location.href);
  }, [active, actorId, state.tabs.length]);
  const restore = useCallback((session: WorkSession, resumeFromHome = false, automatic = false) => {
    const items = session.tabs.flatMap(({ href, pinned }) => {
      const route = restorableWorkRoute(href, flags);
      if (!route) return [];
      const id = knownId(identities.current, route.resource, current.current.state.tabs) ?? `work-${++serial.current}` as TabId;
      identities.current.set(route.resource, id);
      return [{ ...route, id, pinned }];
    });
    const original = items[session.active];
    const actualHref = window.location.pathname + window.location.search;
    const actualResource = resourceAt(actualHref);
    const actualRoute = restorableWorkRoute(actualHref, flags);
    // A reload can already have committed a server redirect before the host is
    // hydrated. Keep the authorized destination and retire the old descriptor.
    const redirected = automatic && original && actualRoute && original.resource !== actualRoute.resource ? original : null;
    const destination = redirected && actualRoute ? items.find((item) => item.resource === actualRoute.resource) ?? {
      ...actualRoute, id: knownId(identities.current, actualRoute.resource, current.current.state.tabs) ?? `work-${++serial.current}` as TabId, pinned: redirected.pinned,
    } : null;
    if (redirected && destination) {
      identities.current.delete(redirected.resource);
      identities.current.set(destination.resource, destination.id);
    }
    const layout = destination ? items.map((item) => item === redirected ? destination : item) : items;
    const descriptors = destination && items.includes(destination) ? items.filter((item) => item !== redirected) : layout;
    const savedActive = layout[session.active];
    const useSavedActive = savedActive && (savedActive.resource === actualResource || resumeFromHome && actualResource === home.resource);
    setState((previous) => {
      const merged = mergeWorkSession(previous, descriptors);
      return { ...merged, tabs: merged.tabs.map((tab) => {
        const denied = Boolean(automatic && tab.entry?.restoreUnavailable || !studentAllowed(workStudentId(tab.resource, tab.entry))) &&
          descriptors.some((item) => item.resource === tab.resource);
        return denied ? { ...tab, title: UNAVAILABLE, entry: null, unavailable: true, restored: true, parked: false } : tab;
      }) };
    });
    setPreferredRatio(session.ratio);
    if (useSavedActive && savedActive.resource !== actualResource) restoreSelection.current = savedActive.id;
    if (splitEnabled && useSavedActive && session.pair) {
      const left = layout[session.pair[0]];
      const right = layout[session.pair[1]];
      if (left && right && left.id !== right.id && (documentsEnabled || !isWorkNote(left.resource) || !isWorkNote(right.resource))) {
        setPair([left.id, right.id]);
        restorePair.current = { active: savedActive.id, partner: left.id === savedActive.id ? right.id : left.id, phase: "ready" };
      }
    }
  }, [documentsEnabled, flags, home, resourceAt, splitEnabled, studentAllowed]);
  useLayoutEffect(() => {
    if (!enabled || !actorId || sessionOwner.current === actorId) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled || sessionOwner.current === actorId) return;
      sessionOwner.current = actorId;
      setKeepRecent(resumeEnabled(actorId));
      const saved = reloadNavigation() ? loadWorkSession(actorId, flags) : null;
      const converted = convertLegacyMemoSession(saved, actorId, window.location.pathname + window.location.search, flags);
      if (converted) restore(converted, false, Boolean(saved));
      else setResume(loadWorkSession(actorId, flags, true));
      setSessionReady(true);
    });
    return () => { cancelled = true; };
  }, [actorId, enabled, flags, restore]);
  useEffect(() => {
    if (!enabled || !actorId || !sessionReady) return;
    const session = describeWorkSession(actorId, state, pair, preferredRatio, flags);
    const signature = session ? JSON.stringify({ ...session, touchedAt: 0 }) : "";
    if (signature !== persisted.current) {
      persisted.current = signature;
      saveWorkSession(session, actorId, keepRecent && !resume && !document.hidden);
    }
  }, [actorId, enabled, flags, keepRecent, pair, preferredRatio, resume, sessionReady, state]);
  const acceptResume = () => {
    if (!resume) return;
    const atHome = window.location.pathname === home.href && home.searches.includes(window.location.search);
    if (atHome) {
      closingPath.current = null;
      setStandaloneHome(false);
    }
    restore(resume, atHome);
    setResume(null);
  };
  const dismissResume = () => {
    setResume(null);
    if (actorId) saveWorkSession(describeWorkSession(actorId, state, pair, preferredRatio, flags), actorId, keepRecent);
  };
  const toggleResume = () => {
    if (!actorId) return;
    const next = !keepRecent;
    setResumeEnabled(actorId, next);
    setKeepRecent(next);
    if (!next) setResume(null);
    else saveWorkSession(describeWorkSession(actorId, state, pair, preferredRatio, flags), actorId, !resume);
  };
  useEffect(() => {
    if (!enabled) return;
    const sync = () => {
      const { pathname, search, hash } = window.location;
      const href = pathname + search + hash;
      setState((previous) => {
        const tab = previous.tabs.find((item) => item.id === previous.active);
        if (!tab?.entry || !sameWorkPath(pathname, tab.entry.pathname) || resourceAt(href) !== tab.resource || tab.href === href) return previous;
        const navigation = historyNavigation.current;
        const marker = window.history.state?.[WORK_HISTORY_STATE] as BrowserWorkHistory | undefined;
        const markedIndex = marker?.actorId === actorId && marker?.id === tab.id && marker.href === href &&
          tab.history?.hrefs[marker.index] === href ? marker.index : undefined;
        const index = markedIndex ?? (navigation?.id === tab.id && navigation.href === href ? navigation.index : undefined);
        return { ...previous, tabs: previous.tabs.map((item) => item === tab ? { ...tab, href, history: tabHistory(tab, href, index) } : item) };
      });
    };
    sync();
    window.addEventListener("hashchange", sync);
    window.addEventListener("portal:route-location", sync);
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("portal:route-location", sync);
    };
  }, [actorId, enabled, resourceAt]);

  const register = useCallback((entry: WorkRoute, token: symbol) => {
    const from = current.current;
    const url = window.location;
    const served = resourceAt(entry.search ? `${entry.pathname}?${entry.search}` : entry.pathname);
    // 학생 홈은 서버를 거치지 않고 구역을 바꾸므로, 앞 구역 주소로 받은 본문도 지금 주소의 구역으로 등록한다.
    const homeAddress = sameHome(served, resourceAt(url.pathname + url.search));
    const resource = homeAddress ? resourceAt(url.pathname + url.search) : served;
    const query = new URLSearchParams(url.search);
    query.sort();
    const referenceSearch = entry.kind === "note" ? entry.referenceSearch : undefined;
    const sourceQuery = referenceSearch ? noteReferenceSearch(query) : "";
    if (!from.enabled || from.actorId !== entry.actorId || !resource || resourceAt(url.pathname + url.search) !== resource ||
        (!homeAddress && entry.search !== undefined && entry.search !== query.toString()) ||
        (sourceQuery && sourceQuery !== referenceSearch) ||
        !sameWorkPath(url.pathname, entry.pathname) || (closingPath.current && resourceAt(closingPath.current) === resource && sameWorkPath(closingPath.current.split("?")[0]!, entry.pathname)) ||
        (entry.kind === "note" && entry.data.note.id === secondaryId)) return () => {};
    const pending = pendingParking.current;
    const intent = pending?.entry === entry && pending.token === token ? pending.intent : navigationIntent.current;
    navigationIntent.current = null;
    const restoring = intent?.kind === "restore" ? intent : null;
    const incoming = url.pathname + url.search;
    const existing = from.state.tabs.find((tab) => tab.resource === resource);
    const requestedTab = restoring && from.state.tabs.find((tab) => tab.id === restoring.id && (tab.restored || tab.parked) && !tab.entry);
    const requestedStudent = requestedTab ? workStudentId(requestedTab.resource) : undefined;
    // A redirect can return to the departure URL. A new roster or the matching
    // canonical student page can confirm that the old student path is obsolete.
    const studentRoute = /^(student|archived-student|member-student):(.+)$/u.exec(resource);
    const sameAccount = (key: string) => studentRoute && key !== resource &&
      /^(?:student|archived-student|member-student):(.+)$/u.exec(key)?.[1] === studentRoute[2];
    const changedStudentRoute = requestedTab && sameAccount(requestedTab.resource);
    const departedStudent = requestedStudent && entry.kind === "page" && entry.activeStudentIds && !entry.activeStudentIds.includes(requestedStudent);
    const sameAddressRedirect = existing?.entry && entry.readAt > existing.entry.readAt && (changedStudentRoute || departedStudent);
    const redirected = restoring && restoring.resource !== resource && (incoming !== restoring.from || sameAddressRedirect) ? requestedTab || undefined : undefined;
    const replacing = intent?.kind === "replace" ? intent : null;
    const sole = from.state.tabs.length === 1 ? from.state.tabs[0] : undefined;
    const requestedHref = url.pathname + url.search + url.hash;
    // A browser without the Navigation API can commit the old address before
    // the popstate handler. Reuse the sole work only when its body can leave.
    const historical = !intent && sole?.entry && sole.id === from.state.active &&
      browserHistoryIndex(sole, requestedHref, from.actorId) !== undefined && !from.composing() && from.canPark(sole) ? sole : undefined;
    const homeTab = homeAddress && !existing && !intent
      ? from.state.tabs.find((tab) => tab.id === from.state.active && tab.entry && sameHome(tab.resource, resource)) : undefined;
    const replacement = homeTab ?? (!existing ? replacing && (resource === replacing.resource || incoming !== replacing.from)
      ? from.state.tabs.find((tab) => tab.id === replacing.id && tab.resource === replacing.source &&
        (tab.bodyVersion ?? 0) === replacing.bodyVersion && tab.resource !== resource)
      : historical : undefined);
    const keepsBody = sameHome(replacement?.resource, resource);
    if (entry.kind === "page" && entry.activeStudentIds && (!enrolled.current || entry.readAt > enrolled.current.readAt)) {
      enrolled.current = { readAt: entry.readAt, ids: new Set(entry.activeStudentIds) };
    }
    if (studentRoute) {
      const studentId = studentRoute[2]!;
      const previous = studentAccess.current.get(studentId);
      const allowed = studentRoute[1] === "student";
      if (!previous || entry.readAt > previous.readAt || (entry.readAt === previous.readAt && !allowed)) {
        studentAccess.current.set(studentId, { readAt: entry.readAt, allowed });
      }
    }
    const invalid = from.state.tabs.filter((tab) => tab !== redirected && tab !== replacement && (tab.entry || tab.restored) &&
      (!studentAllowed(workStudentId(tab.resource, tab.entry)) ||
        (sameAccount(tab.resource) && (studentRoute?.[1] !== "student" || studentAllowed(studentRoute[2])))));
    const revoked = new Set(invalid.map(({ id }) => id));
    if (revoked.size) {
      for (const tab of invalid) {
        from.preserveRevoked(tab);
        from.onClose(tab);
      }
      if (from.state.tabs.some((tab) => revoked.has(tab.id) && isWorkNote(tab.resource))) {
        setLessonTab((previous) => previous && revoked.has(previous) ? null : previous);
        if (!from.state.tabs.some((tab) => !revoked.has(tab.id) && tab.entry && isWorkNote(tab.resource))) {
          assignedLesson.current = false;
        }
      }
      setState((previous) => ({ ...previous, tabs: previous.tabs.map((tab) => revoked.has(tab.id)
        ? { id: tab.id, resource: tab.resource, href: tab.href.split(/[?#]/u)[0]!, title: UNAVAILABLE,
          visited: tab.visited, entry: null, unavailable: true, restored: tab.restored }
        : tab) }));
      setRecent((previous) => previous.filter((item) => studentAllowed(item.studentId)));
    }
    const inaccessible = !studentAllowed(workStudentId(resource, entry)) || Boolean((existing?.restored || redirected?.restored) && entry.restoreUnavailable);
    const release = () => {
      if (pendingParking.current?.token === token) pendingParking.current = null;
      setAttached((previous) => previous?.token === token ? null : previous);
    };
    const retained = from.state.tabs.filter((tab) => tab !== replacement && tab.entry !== null && !revoked.has(tab.id));
    const needsRoom = !inaccessible && retained.length >= RETAINED_TAB_LIMIT && !existing?.entry;
    const obsolete = !existing && !redirected && !replacement && from.state.tabs.length >= OPEN_TAB_LIMIT ? from.state.tabs.find((tab) => tab.unavailable) : undefined;
    const full = !existing && !redirected && !replacement && from.state.tabs.length >= OPEN_TAB_LIMIT && !obsolete;
    const options = needsRoom && !full ? retained.filter((tab) => !tab.pinned && !from.pair?.includes(tab.id) &&
      (tab.resource === "guide" || tab.resource === "community" || tab.resource === "qna") && from.canPark(tab))
      .sort((a, b) => a.visited - b.visited) : [];
    const parked = options.find((tab) => tab.id === parkingApproved.current);
    parkingApproved.current = null;
    if (full || (needsRoom && !parked)) {
      pendingParking.current = { entry, token, intent };
      setCapacityPath(entry.pathname);
      setParkingOptions(options);
      setNotice(options.length ? null : CAPACITY);
      return release;
    }
    const id: TabId = existing?.id ?? redirected?.id ?? replacement?.id ?? knownId(identities.current, resource, from.state.tabs) ?? `work-${++serial.current}`;
    if (redirected) {
      identities.current.delete(redirected.resource);
      if (focusTarget.current === redirected.id) focusTarget.current = id;
      const pending = restorePair.current;
      if (pending) {
        const activeId = pending.active === redirected.id ? id : pending.active;
        const partnerId = pending.partner === redirected.id ? id : pending.partner;
        restorePair.current = activeId === partnerId ? null : { ...pending, active: activeId, partner: partnerId };
      }
    }
    if (replacement) {
      identities.current.delete(replacement.resource);
      if (!keepsBody) {
        from.onClose(replacement);
        removeLessonTab(replacement.id, from.state.tabs);
        setDraftTargetMismatch((previous) => previous === replacement.id ? null : previous);
        focusTarget.current = id;
      }
    }
    identities.current.set(resource, id);
    if (obsolete) {
      identities.current.delete(obsolete.resource);
      setPair((previous) => previous?.includes(obsolete.id) ? null : previous);
    }
    if (!inaccessible && documentsEnabled && (entry.kind === "note" || resource.startsWith("new-note:")) && !assignedLesson.current) {
      assignedLesson.current = true;
      setLessonTab(id);
    }
    const incomingHref = url.pathname + url.search + url.hash;
    let href = incomingHref;
    if (sourceQuery) {
      const canonical = new URL(url.href);
      deleteNoteReferenceSearch(canonical.searchParams);
      href = canonical.pathname + canonical.search + canonical.hash;
      window.history.replaceState(null, "", href);
    }
    const title = inaccessible ? UNAVAILABLE : entry.kind === "note" ? entry.data.note.title.trim() || "노트" : entry.kind === "page" ? homeAddress && restorableWorkRoute(incomingHref, flags)?.label || entry.title : "가이드";
    const history = historyNavigation.current;
    const historicalTab = replacement ?? existing;
    const marker = window.history.state?.[WORK_HISTORY_STATE] as BrowserWorkHistory | undefined;
    const recordedHistory = historicalTab && !intent && sole?.id === historicalTab.id &&
      (replacement || marker?.id === historicalTab.id && marker.href === href)
      ? browserHistoryIndex(historicalTab, href, from.actorId) : undefined;
    const historyIndex = history?.id === id && history.href === href
      ? historicalTab && marker?.actorId === from.actorId && marker?.id === id && marker.href === href &&
        historicalTab.history?.hrefs[marker.index] === href ? marker.index : history.index
      : recordedHistory;
    const source = requestedSource.current?.path === entry.pathname ? requestedSource.current.tabId : from.state.active;
    requestedSource.current = null;
    setSourcePreview(null);
    historyNavigation.current = null;
    const launch = intent?.kind === "beside" ? intent : null;
    if (launch) focusTarget.current = id;
    if (splitEnabled) setPair((previous) => {
      let next = previous;
      if (launch?.href === incomingHref && launch.id !== id && from.state.tabs.some((tab) => tab.id === launch.id)) {
        const other = previous?.find((item) => item !== launch.id);
        next = previous?.includes(launch.id) && other ? replaceWorkPane(previous, other, id) : [launch.id, id];
      } else if (redirected && previous?.includes(redirected.id) && redirected.id !== id) {
        next = previous.includes(id) ? null : replaceWorkPane(previous, redirected.id, id);
      } else if (previous && source && !previous.includes(id)) {
        next = replaceWorkPane(previous, source, id);
      }
      // A replacement can keep the same tab ID while changing its document type.
      // Validate the resulting pair, including redirects and explicit launches.
      if (!documentsEnabled && next?.every((member) => {
        const key = member === id ? resource : from.state.tabs.find((tab) => tab.id === member)?.resource;
        return key !== undefined && isWorkNote(key);
      })) return null;
      return next;
    });
    setState((before) => {
      const previous = before.tabs.find((tab) => tab.resource === resource);
      // A cache replay must neither roll the same screen back nor replace a live note seed.
      const prior = previous?.entry;
      const stale = prior && !revoked.has(id) && prior.pathname === entry.pathname && prior.search === entry.search && prior.readAt > entry.readAt;
      const promoted = prior?.kind === "page" && prior.promotedNote && entry.kind === "note" && prior.promotedNote === entry.data.note.id;
      const confirmed = stale ? prior : promoted ? { ...prior, studentId: entry.studentId } : entry;
      const keepTitle = entry.kind !== "page" || resource.startsWith("new-note:") || resource.startsWith("guide-edit:") || stale;
      let available = obsolete ? removeTab(before, obsolete.id) : before;
      if (redirected) {
        available = existing ? removeTab(available, redirected.id) : { ...available, tabs: available.tabs.map((tab) => tab.id === redirected.id
          ? { id, resource, href, title, pinned: tab.pinned, visited: tab.visited, entry: null } : tab) };
      }
      if (replacement) available = { ...available, tabs: available.tabs.map((tab) => tab.id === replacement.id
        ? { id, resource, href: tab.href, title, pinned: tab.pinned, visited: tab.visited, entry: null,
          history: tab.history ?? { hrefs: [tab.href], index: 0 }, bodyVersion: (tab.bodyVersion ?? 0) + (keepsBody ? 0 : 1) } : tab) };
      const next = registerTab(available, { id, resource, href, title: keepTitle && !inaccessible && !previous?.unavailable && !previous?.restored ? previous?.title ?? title : title,
        entry: inaccessible ? null : confirmed, unavailable: inaccessible, restored: Boolean(inaccessible && (existing?.restored || redirected?.restored)),
        referenceEditor: !inaccessible && (previous?.referenceEditor || Boolean(referenceSearch)) }, historyIndex);
      return parked ? { ...next, tabs: next.tabs.map((tab) => tab.id === parked.id ? { ...tab, parked: true, entry: null } : tab) } : next;
    });
    setStandaloneHome(false);
    if (entry.kind === "guide") failedGuidePath.current = null;
    setRecent((previous) => previous.some((item) => resourceAt(item.href) === resource)
      ? previous.filter((item) => resourceAt(item.href) !== resource) : previous);
    setAttached({ token, id, pathname: entry.pathname });
    setCapacityPath(null);
    setFailedPath(null);
    setParkingOptions([]);
    pendingParking.current = null;
    requested.current = null;
    setNotice(null);
    return release;
  }, [documentsEnabled, flags, removeLessonTab, resourceAt, secondaryId, splitEnabled, studentAllowed]);

  // A close, permission change, or split change can free space while the same
  // server entry is still mounted behind the capacity message.
  useLayoutEffect(() => {
    const pending = pendingParking.current;
    if (pending && sameWorkPath(pathname, pending.entry.pathname)) register(pending.entry, pending.token);
  }, [pathname, register, state.tabs, pair]);

  // 셸이 가이드가 닫힌 것을 알면 이미 연 가이드 본문도 바로 내린다. 다시 열리면 그 탭을 골라 새로 읽는다.
  const [guideWasClosed, setGuideWasClosed] = useState(guideClosed);
  if (guideWasClosed !== guideClosed) {
    setGuideWasClosed(guideClosed);
    if (guideClosed) setState((previous) => ({ ...previous, tabs: previous.tabs.map((tab) => tab.resource === "guide"
      ? { ...tab, entry: null, title: UNAVAILABLE, unavailable: true, parked: false } : tab) }));
  }
  const unavailable = useCallback((pathname: string, revoked = false) => {
    const { enabled, state, onClose } = current.current;
    if (!enabled) return;
    deniedPath.current = pathname;
    setFailedPath(pathname);
    endNavigation();
    setNotice(null);
    const resource = resourceAt(pathname + window.location.search);
    // 열어 둔 가이드 장이 회수되면(그 주소가 404) 남은 본문을 내린다. 없는 다른 장을 누른 것이면 보던 장은 둔다.
    const restored = state.tabs.find((item) => item.resource === resource && (item.restored || revoked ||
      resource === "guide" && item.entry && sameWorkPath(item.entry.pathname, pathname)));
    if (restored) {
      deniedPath.current = null;
      setState((previous) => ({ ...previous, active: restored.id, tabs: previous.tabs.map((tab) => tab.id === restored.id
        ? { ...tab, entry: null, title: UNAVAILABLE, unavailable: true, parked: false } : tab) }));
      setAttached({ token: Symbol(), pathname, id: restored.id });
      setFailedPath(null);
      if (resource === "guide") failedGuidePath.current = pathname;
      return;
    }
    if (resource === "guide") {
      failedGuidePath.current = pathname;
      return;
    }
    const tab = state.tabs.find((item) => item.resource === resource);
    if (!tab) return;
    onClose(tab);
    identities.current.delete(tab.resource);
    setDraftTargetMismatch((previous) => previous === tab.id ? null : previous);
    setState((previous) => removeTab(previous, tab.id));
    setPair((previous) => previous?.includes(tab.id) ? null : previous);
    removeLessonTab(tab.id, state.tabs);
    setAttached((previous) => previous?.id === tab.id ? null : previous);
  }, [endNavigation, removeLessonTab, resourceAt]);
  useLayoutEffect(() => {
    if (failedPath && deniedPath.current === failedPath && sameWorkPath(failedPath, pathname) && state.tabs.some((tab) => tab.restored && tab.resource === routeResource)) {
      unavailable(pathname);
    }
  }, [failedPath, pathname, routeResource, state.tabs, unavailable]);

  const promoteNote = useCallback((id: TabId, noteId: string, href: string, grouped: boolean) => {
    const from = current.current.state;
    const tab = from.tabs.find((item) => item.id === id);
    if (!tab?.resource.startsWith("new-note:") || tab.entry?.kind !== "page") return;
    const target = new URL(href, window.location.origin);
    const resource = `note:${noteId}` as const;
    if (resourceAt(target.pathname) !== resource) return;
    const duplicate = from.tabs.find((item) => item.resource === resource && item.id !== id);
    const entry = { ...tab.entry, pathname: target.pathname, promotedNote: noteId, search: undefined,
      studentId: grouped ? undefined : workStudentId(tab.resource, tab.entry) };
    identities.current.delete(tab.resource);
    identities.current.set(resource, id);
    setDraftTargetMismatch((previous) => previous === id ? null : previous);
    setState((previous) => ({
      ...previous,
      active: previous.active === duplicate?.id ? id : previous.active,
      tabs: previous.tabs.filter((item) => item.id !== duplicate?.id)
        .map((item) => item.id === id ? { ...item, href, resource, entry, history: { hrefs: [href], index: 0 } } : item),
    }));
    if (duplicate) {
      current.current.onClose(duplicate);
      setPair((previous) => previous?.includes(duplicate.id)
        ? previous.includes(id) ? null : replaceWorkPane(previous, duplicate.id, id) : previous);
      setLessonTab((previous) => previous === duplicate.id ? id : previous);
      setAttached((previous) => previous?.id === duplicate.id ? { ...previous, id } : previous);
    }
    if (from.active === id && sameWorkPath(window.location.pathname, tab.entry.pathname)) {
      setAttached((previous) => previous?.id === id ? { ...previous, pathname: target.pathname } : previous);
      window.history.replaceState(null, "", href);
    }
  }, [resourceAt]);

  const finishDraft = useCallback((id: TabId, href: string, title: string) => {
    const from = current.current.state;
    const draft = from.tabs.find((tab) => tab.id === id);
    const result = draft?.resource === "new-post" ? "post:" : draft?.resource === "new-question" ? "thread:"
      : draft?.resource === "new-survey" || draft?.resource.startsWith("survey-edit:") ? "survey:"
      : draft?.resource.startsWith("analysis:") ? "submission:" : null;
    const url = new URL(href, window.location.href);
    const resource = resourceAt(url.pathname + url.search);
    if (!draft || !result || !resource?.startsWith(result) || url.origin !== window.location.origin) return;
    const existing = from.tabs.find((tab) => tab.resource === resource);
    identities.current.delete(draft.resource);
    if (!existing) identities.current.set(resource, id);
    setState((previous) => existing ? removeTab(previous, id) : {
      ...previous,
      tabs: previous.tabs.map((tab) => tab.id === id ? {
        ...tab, href, title, resource, entry: null, parked: true, history: { hrefs: [href], index: 0 },
      } : tab),
    });
    if (existing) setPair((previous) => previous?.includes(id)
      ? previous.includes(existing.id) ? null : replaceWorkPane(previous, id, existing.id) : previous);
    if (existing && (result === "submission:" || result === "survey:") && from.active !== id) {
      // 고친 분석·설문이 열려 있던 상세에 남지 않게 한다. 보는 중이면 바로, 아니면 다음에 고를 때 새로 받는다.
      if (from.active === existing.id) refresh();
      else if (current.current.canPark(existing)) setState((previous) => ({ ...previous, tabs: previous.tabs.map((tab) =>
        tab.id === existing.id ? { ...tab, entry: null, parked: true } : tab) }));
    }
    if (from.active === id && draft.entry && sameWorkPath(window.location.pathname, draft.entry.pathname)) replaceInApp(href);
  }, [refresh, resourceAt]);

  const titleChanged = useCallback((id: string, title: string) => {
    setState((previous) => {
      const tab = previous.tabs.find((item) => item.id === id);
      if (!tab || tab.title === title) return previous;
      return { ...previous, tabs: previous.tabs.map((item) => item === tab ? { ...tab, title } : item) };
    });
  }, []);
  const updateHref = useCallback((id: TabId, href: string, mode: "push" | "replace") => {
    const from = current.current.state;
    const tab = from.tabs.find((item) => item.id === id);
    const target = new URL(href, window.location.href);
    if (!tab || tab.href === href || target.origin !== window.location.origin || resourceAt(href) !== tab.resource) return;
    const ownsAddress = from.active === id && resourceAt(window.location.pathname + window.location.search) === tab.resource;
    setState((previous) => ({
      ...previous,
      tabs: previous.tabs.map((item) => {
        if (item.id !== id) return item;
        const history = mode === "replace" && item.history ? {
          ...item.history,
          hrefs: item.history.hrefs.map((entry, index) => index === item.history?.index ? href : entry),
        } : tabHistory(item, href);
        return { ...item, href, history };
      }),
    }));
    if (ownsAddress) window.history[mode === "push" ? "pushState" : "replaceState"](null, "", href);
    // A click in the other visible pane may have requested an older address in capture.
    if (!ownsAddress && requested.current === tab.href) {
      requested.current = href;
      replaceInApp(href);
    }
  }, [resourceAt]);
  const chooseLesson = useCallback((id: TabId) => {
    if (lessonTab === id) return;
    const previous = current.current.state.tabs.find((tab) => tab.id === lessonTab);
    setLessonTab(id);
    if (previous) setNotice(`‘${previous.title}’의 타이머와 메모는 그 노트에 남습니다.`);
  }, [lessonTab]);
  // 단순 탭 선택은 스크롤을 유지한다. 다른 작업에서 같은 문단을 다시 요청한 경우에만 강조를 반복한다.
  useEffect(() => {
    if (active?.href !== repeatedGuideAnchor.current) return;
    repeatedGuideAnchor.current = null;
    window.dispatchEvent(new Event("portal:work-anchor"));
  }, [active]);
  const select = (id: string, href?: string, focus = false, sourceId?: TabId, historyIndex?: number) => {
    const tab = current.current.state.tabs.find((item) => item.id === id);
    if (!tab) return;
    if (restorePair.current && id !== restorePair.current.active && id !== restorePair.current.partner) restorePair.current = null;
    const target = href ?? tab.href;
    afterComposition(() => {
      if (active?.id === id && window.location.pathname + window.location.search + window.location.hash === target) {
        endNavigation();
        return;
      }
      if (requested.current === target) return;
      if (tab.resource === home.resource) {
        closingPath.current = null;
        setStandaloneHome(false);
      }
      endNavigation();
      beginNavigation(tab.restored || tab.parked
        ? { kind: "restore", id: tab.id, resource: tab.resource, from: window.location.pathname + window.location.search }
        : null);
      requested.current = target;
      if (tab.resource === "guide" && href === tab.href && href.includes("#")) repeatedGuideAnchor.current = href;
      if (sourceId) {
        const origin = { tabId: sourceId, path: new URL(target, window.location.origin).pathname };
        requestedSource.current = origin;
        setSourcePreview(origin);
      }
      if (historyIndex !== undefined) historyNavigation.current = { id: tab.id, index: historyIndex, href: target };
      focusTarget.current = focus ? id : null;
      replaceInApp(target);
    });
  };
  const visitExisting = (tab: WorkTab<WorkRoute>, href: string | undefined, run: () => void) => {
    afterComposition(() => {
      if (href && href !== tab.href && changesTabTarget(tab, new URL(href, window.location.origin)) &&
          deferPaneNavigation("tab", run, undefined, href, tab.id, undefined, ownsReference(tab))) return;
      run();
    });
  };
  const openWork = (href: string, mode: "background" | "foreground", sourceId?: string) => {
    const target = new URL(href, window.location.href);
    const resource = target.origin === window.location.origin ? resourceAt(target.pathname + target.search) : null;
    if (!enabled || !resource) return false;
    if (secondaryId && resource === `note:${secondaryId}`) return true;
    const from = current.current.state;
    const existing = from.tabs.find((tab) => tab.resource === resource);
    if (existing) {
      if (mode === "foreground") {
        const source = !current.current.pair?.includes(existing.id) ? from.tabs.find((tab) => tab.id === sourceId) : undefined;
        const destination = linkedHref(existing, target);
        visitExisting(existing, destination, () => select(existing.id, destination, true, source?.id));
      }
      return true;
    }
    const obsolete = from.tabs.length >= OPEN_TAB_LIMIT ? from.tabs.find((tab) => tab.unavailable) : undefined;
    if (from.tabs.length >= OPEN_TAB_LIMIT && !obsolete) { setNotice(CAPACITY); return true; }
    const path = target.pathname + target.search + target.hash;
    const label = restorableWorkRoute(path, flags)?.label ?? "새 작업";
    const id: TabId = `work-${++serial.current}`;
    identities.current.set(resource, id);
    if (obsolete) {
      identities.current.delete(obsolete.resource);
      setPair((previous) => previous?.includes(obsolete.id) ? null : previous);
    }
    setState((previous) => {
      const available = obsolete ? removeTab(previous, obsolete.id) : previous;
      const added = registerTab(available, { id, resource, href: path, title: label, entry: null });
      return { ...added, active: available.active, visit: available.visit, tabs: added.tabs.map((tab) => tab.id === id ? { ...tab, parked: true, visited: 0 } : tab) };
    });
    if (mode === "foreground") afterComposition(() => {
      if (resource === home.resource) {
        closingPath.current = null;
        setStandaloneHome(false);
      }
      endNavigation();
      restorePair.current = null;
      beginNavigation({ kind: "restore", id, resource, from: window.location.pathname + window.location.search });
      const source = from.tabs.find((tab) => tab.id === sourceId);
      if (source) {
        const origin = { tabId: source.id, path: target.pathname };
        requestedSource.current = origin;
        setSourcePreview(origin);
      }
      requested.current = path;
      focusTarget.current = id;
      replayPaneNavigation(() => pushInApp(path));
    });
    return true;
  };
  const navigateCurrent = (tab: WorkTab<WorkRoute>, resource: WorkTab<WorkRoute>["resource"], href: string, run: () => void, historyIndex?: number) => {
    const navigate = () => {
      endNavigation();
      restorePair.current = null;
      beginNavigation({ kind: "replace", id: tab.id, source: tab.resource, bodyVersion: tab.bodyVersion ?? 0, resource,
        from: window.location.pathname + window.location.search });
      historyNavigation.current = historyIndex === undefined ? null : { id: tab.id, index: historyIndex, href };
      const origin = { tabId: tab.id, path: new URL(href, window.location.origin).pathname };
      requestedSource.current = origin;
      setSourcePreview(origin);
      replayPaneNavigation(run);
    };
    afterComposition(() => {
      if (!deferPaneNavigation("tab", navigate, undefined, href, tab.id, undefined, ownsReference(tab))) navigate();
    });
  };
  useEffect(() => {
    const id = restoreSelection.current;
    if (!id || !state.tabs.some((tab) => tab.id === id) || !active) return;
    restoreSelection.current = null;
    select(id);
  });
  const cancelPendingPair = () => { restorePair.current = null; };
  const loadVisibleRestoredPair = (wide: boolean, measured: boolean) => {
    const pending = restorePair.current;
    if (pending?.phase === "ready" && measured && !wide && sessionReady) cancelPendingPair();
    if (!wide || !pending || !active || !pair?.includes(pending.active) || !pair.includes(pending.partner)) return;
    const partner = state.tabs.find((tab) => tab.id === pending.partner);
    if (pending.phase === "ready" && active.id === pending.active && partner?.restored && !partner.unavailable) {
      pending.phase = "loading";
      select(partner.id);
    } else if (pending.phase === "loading" && (active.id === pending.partner || partner?.unavailable)) {
      restorePair.current = null;
      select(pending.active);
    } else if (pending.phase === "ready" && (partner?.entry || partner?.unavailable)) {
      restorePair.current = null;
    }
  };
  const routeError = useCallback((path: string) => {
    deniedPath.current = null;
    setFailedPath(path);
    endNavigation();
    // A temporary error leaves the descriptor parked for an explicit retry.
    restorePair.current = null;
  }, [endNavigation]);
  useLayoutEffect(() => {
    // A redirect or a route error is also a completed navigation to this address.
    requested.current = null;
    if (closingPath.current && (!sameWorkPath(pathname, closingPath.current.split("?")[0]!) ||
      resourceAt(closingPath.current) !== routeResource)) closingPath.current = null;
  }, [pathname, resourceAt, routeHref, routeResource]);
  const close = (id: string, unpin = false) => {
    const tab = current.current.state.tabs.find((item) => item.id === id);
    if (!tab || (tab.pinned && !unpin)) return;
    const run = () => {
      if (navigationIntent.current?.id === id || pendingParking.current?.intent?.id === id) endNavigation();
      if (id === active?.id) closingPath.current = tab.href.split("#")[0]!;
      onClose(tab);
      identities.current.delete(tab.resource);
      setDraftTargetMismatch((previous) => previous === tab.id ? null : previous);
      removeLessonTab(tab.id, current.current.state.tabs);
      const closedPath = restorableWorkRoute(tab.href, flags)?.href;
      if (!tab.unavailable && closedPath) setRecent((previous) => [{ href: closedPath, title: tab.title, studentId: workStudentId(tab.resource, tab.entry) }, ...previous.filter((item) => item.href !== closedPath)].slice(0, 5));
      setState((previous) => removeTab(previous, id));
      const sibling = current.current.pair?.find((item) => item !== id);
      const partner = current.current.pair?.includes(tab.id) ? current.current.state.tabs.find((item) => item.id === sibling) : undefined;
      setPair((previous) => previous?.includes(tab.id) ? null : previous);
      setNotice(null);
      if (id !== active?.id) {
        requestAnimationFrame(() => {
          if (document.activeElement !== document.body) return;
          const desktop = document.querySelector<HTMLButtonElement>('.work-tabs-desktop [aria-current="page"]') ??
            document.querySelector<HTMLButtonElement>(".work-tabs-desktop [data-work-select]");
          const mobile = document.querySelector<HTMLButtonElement>("[data-work-mobile-trigger]");
          const target = desktop?.getClientRects().length ? desktop : mobile?.getClientRects().length ? mobile :
            document.querySelector<HTMLElement>(".work-tab-screen[data-work-active]:not([hidden])") ?? document.getElementById("portal-primary-pane");
          target?.focus({ preventScroll: true });
        });
        return;
      }
      const next = partner ?? mostRecentTab(current.current.state.tabs, id);
      if (next) select(next.id, undefined, true);
      else {
        // The authorized work inbox is the landing page outside the tab strip.
        setStandaloneHome(true);
        if (tab.resource !== home.resource) replaceInApp(home.href);
        requestAnimationFrame(() => {
          if (document.activeElement === document.body) document.getElementById("portal-primary-pane")?.focus({ preventScroll: true });
        });
      }
    };
    afterComposition(() => {
      if (!deferPaneNavigation("tab", run, undefined, undefined, tab.id, undefined, ownsReference(tab))) run();
    });
  };
  const prepareTraversal = (tab: WorkTab<WorkRoute>, href: string, resource: WorkTab<WorkRoute>["resource"]) => {
    const index = browserHistoryIndex(tab, href, actorId);
    if (tab.resource !== resource && !sameHome(tab.resource, resource)) beginNavigation({ kind: "replace", id: tab.id, source: tab.resource,
      bodyVersion: tab.bodyVersion ?? 0, resource, from: tab.href });
    if (index !== undefined) historyNavigation.current = { id: tab.id, href, index };
  };
  const intercept = (request: PaneLeaveRequest) => {
    if (!enabled) return false;
    if (request.intent === "popstate") {
      const href = window.location.pathname + window.location.search + window.location.hash;
      const resource = resourceAt(href);
      const destination = current.current.state.tabs.find((tab) => tab.resource === resource);
      if (request.restoreSource && destination?.entry && changesTabTarget(destination, new URL(window.location.href)) &&
          !current.current.canPark(destination)) {
        const index = browserHistoryIndex(destination, href, actorId);
        request.restoreSource();
        visitExisting(destination, href, () => select(destination.id, href, true, undefined, index));
        return true;
      }
      const currentTab = current.current.state.tabs.length === 1 ? current.current.state.tabs[0] : undefined;
      if (resource && currentTab?.entry && currentTab.href !== href && currentTab.id === current.current.state.active &&
          (sameHome(currentTab.resource, resource) || !composing() && current.current.canPark(currentTab))) {
        if (navigationIntent.current?.kind !== "replace" || navigationIntent.current.resource !== resource) {
          endNavigation();
          prepareTraversal(currentTab, href, resource);
        }
      } else endNavigation();
      return false;
    }
    if (!request.href || (request.intent !== "route" && request.intent !== "notification" && request.intent !== "traverse")) return false;
    const url = new URL(request.href, window.location.href);
    if (url.origin !== window.location.origin) return false;
    const resource = resourceAt(url.pathname + url.search);
    if (request.workOpen) return openWork(url.href, request.workOpen, request.scope);
    if (navigationIntent.current?.kind === "restore" && navigationIntent.current.resource !== resource) restorePair.current = null;
    endNavigation();
    const source = request.scope ?? request.trigger?.closest<HTMLElement>("[data-work-surface]")?.dataset.workSurface;
    const sourceTab = source ? state.tabs.find((tab) => tab.id === source) : active;
    const existing = current.current.state.tabs.find((tab) => tab.resource === resource);
    const targetChanges = existing && changesTabTarget(existing, url);
    if (request.intent === "traverse") {
      if (resource && active && state.tabs.length === 1) {
        const href = url.pathname + url.search + url.hash;
        const run = () => { prepareTraversal(active, href, resource); replayPaneNavigation(request.run); };
        const guarded = () => (targetChanges || active.resource !== resource && !sameHome(active.resource, resource)) &&
          deferPaneNavigation("tab", run, undefined, url.href, active.id, undefined, ownsReference(active));
        if (composing()) {
          afterComposition(() => { if (!guarded()) run(); });
          return true;
        }
        if (guarded()) return true;
        prepareTraversal(active, href, resource);
        return false;
      }
      return Boolean(existing && targetChanges &&
        deferPaneNavigation("tab", request.run, undefined, url.href, existing.id, undefined, ownsReference(existing)));
    }
    if (resource && !existing && sourceTab?.entry && sameHome(sourceTab.resource, resource)) {
      // 보는 탭이면 navigateWithinPage가 주소만 바꾸고 탭이 따라간다. 옆 칸이면 그 칸을 고르며 옮긴다.
      if (sourceTab.id === active?.id) return false;
      const href = url.pathname + url.search + url.hash;
      const title = restorableWorkRoute(href, flags)?.label ?? sourceTab.title;
      afterComposition(() => {
        setState((previous) => ({ ...moveHomeSection({ ...previous, active: sourceTab.id }, sourceTab.id, { resource, href, title }), active: previous.active }));
        select(sourceTab.id, href, true);
      });
      return true;
    }
    if (!resource) {
      if (!active || !composing()) return false;
      afterComposition(() => replayPaneNavigation(request.run));
      return true;
    }
    const rememberSource = (targetPath: string) => {
      if (!sourceTab || !source) return;
      const origin = { tabId: sourceTab.id, path: targetPath };
      requestedSource.current = origin;
      setSourcePreview(origin);
    };
    if (!existing && !sourceTab && current.current.state.tabs.length >= OPEN_TAB_LIMIT && !current.current.state.tabs.some((tab) => tab.unavailable)) {
      setNotice(CAPACITY);
      return true;
    }
    if (existing && resource.startsWith("new-note:")) {
      const currentDraft = new URL(existing.href, url.origin);
      const changesTarget = (url.searchParams.get("space") === "group") !== (currentDraft.searchParams.get("space") === "group") ||
        (url.searchParams.get("date") ?? "") !== (currentDraft.searchParams.get("date") ?? "");
      setDraftTargetMismatch(changesTarget ? existing.id : null);
      const quote = url.searchParams.get("guideQuote");
      if (quote && !changesTarget) currentDraft.searchParams.set("guideQuote", quote);
      select(existing.id, currentDraft.pathname + currentDraft.search + currentDraft.hash);
      return true;
    }
    const internal = sourceTab?.resource === resource && !request.launch;
    if (documentsEnabled && resource === "guide") {
      const pageId = url.pathname.slice(GUIDE_ROOT.length + 1);
      const edit = state.tabs.find((tab) => tab.entry && tab.resource.startsWith("guide-edit:") &&
        sameWorkPath(`${GUIDE_ROOT}/${encodeURIComponent(tab.resource.slice("guide-edit:".length))}`, url.pathname));
      if (edit && pageId) {
        if (sourceTab?.id !== edit.id) { select(edit.id, undefined, true); return true; }
        const run = () => {
          onClose(edit);
          identities.current.delete(edit.resource);
          setState((previous) => removeTab(previous, edit.id));
          setAttached((previous) => previous?.id === edit.id ? null : previous);
          setPair((previous) => previous?.includes(edit.id) ? null : previous);
          replayPaneNavigation(request.run);
        };
        if (!deferPaneNavigation("tab", run, undefined, url.href, edit.id)) run();
        return true;
      }
    }
    if (internal && request.intent !== "notification" && targetChanges && existing &&
        deferPaneNavigation("tab", request.run, undefined, url.href, existing.id, undefined, ownsReference(existing))) return true;
    if (existing && (!internal || request.intent === "notification")) {
      if (request.launch) window.dispatchEvent(new Event("portal:work-launch"));
      const recoverGuide = resource === "guide" && url.pathname === GUIDE_ROOT &&
        failedGuidePath.current !== null &&
        sameWorkPath(new URL(existing.href, url.origin).pathname, failedGuidePath.current);
      if (url.hash && url.href === window.location.href && (resource === "guide" || request.intent === "notification")) {
        window.dispatchEvent(new Event("portal:work-anchor"));
      } else {
        const target = request.intent === "notification" || recoverGuide ? url.pathname + url.search + url.hash : linkedHref(existing, url);
        visitExisting(existing, target, () => select(existing.id, target, false, source && !pair?.includes(existing.id) ? sourceTab?.id : undefined));
      }
      return true;
    }
    if (sourceTab && sourceTab.resource !== resource) {
      navigateCurrent(sourceTab, resource, url.pathname + url.search + url.hash, request.run);
      return true;
    }
    rememberSource(url.pathname);
    if (composing()) {
      afterComposition(() => replayPaneNavigation(() => pushInApp(url.pathname + url.search + url.hash)));
      return true;
    }
    return false;
  };

  const openBeside = (id: string, wide: boolean, sourceId?: TabId, href?: string) => {
    const target = state.tabs.find((tab) => tab.id === id);
    if (!target) return;
    const source = sourceId ? state.tabs.find((tab) => tab.id === sourceId) : active;
    if (!source || source.id === target.id || !wide || (!documentsEnabled && isWorkNote(source.resource) && isWorkNote(target.resource))) {
      if (active?.id !== target.id || href) select(id, href);
      if (!wide) setNotice("이 너비에서는 작업 목록으로 전환합니다.");
      return;
    }
    afterComposition(() => {
      if (pair?.includes(target.id) && pair.includes(source.id)) { select(target.id, href, true); return; }
      setPair(pair?.includes(source.id) ? replaceWorkPane(pair, pair.find((item) => item !== source.id)!, target.id) : [source.id, target.id]);
      select(id, href, true);
    });
  };
  const dropTab = (id: TabId, destination: WorkDropDestination) => {
    if (!splitEnabled) return;
    afterComposition(() => {
      const latest = current.current;
      const activeTab = latest.state.tabs.find((tab) => tab.id === latest.state.active);
      if (!activeTab || resourceAt(window.location.pathname + window.location.search) !== activeTab.resource) return;
      const layout = workDropLayout(latest.state, latest.pair, id, destination, Boolean(documentsEnabled));
      if (!layout) return;
      restorePair.current = null;
      setPair(layout.pair);
      if (layout.select) select(layout.select, undefined, true);
    });
  };
  const travel = (direction: -1 | 1) => {
    if (!active?.history) return;
    const index = active.history.index + direction;
    const href = active.history.hrefs[index];
    if (!href) return;
    const resource = resourceAt(href);
    if (resource && resource !== active.resource) {
      const existing = state.tabs.find((tab) => tab.resource === resource);
      if (existing) {
        const target = linkedHref(existing, new URL(href, window.location.origin));
        visitExisting(existing, target, () => select(existing.id, target, true));
        return;
      }
      if (sameHome(active.resource, resource)) {
        endNavigation();
        historyNavigation.current = { id: active.id, index, href };
        window.history.replaceState(null, "", href);
        return;
      }
      navigateCurrent(active, resource, href, () => replaceInApp(href), index);
      return;
    }
    visitExisting(active, href, () => select(active.id, href, true, undefined, index));
  };
  const launchBeside = (href: string, wide: boolean, sourceId?: TabId) => {
    // 작업이 아닌 주소는 이탈 확인을 거치는 일반 이동에 맡긴다.
    if (!enabled || !resourceAt(href)) return;
    const existing = state.tabs.find((tab) => tab.resource === resourceAt(href));
    if (existing) {
      const target = linkedHref(existing, new URL(href, window.location.origin));
      visitExisting(existing, target, () => openBeside(existing.id, wide, sourceId, target));
      return;
    }
    if (state.tabs.length >= OPEN_TAB_LIMIT && !state.tabs.some((tab) => tab.unavailable)) { setNotice(CAPACITY); return; }
    if (!active && standaloneHome && wide && splitEnabled) {
      // 탭 없는 첫 화면은 먼저 작업으로 등록하고, 등록된 칸 옆에 연다.
      afterComposition(() => {
        closingPath.current = null;
        homeBeside.current = href;
        setStandaloneHome(false);
      });
      return;
    }
    afterComposition(() => {
      const from = sourceId ?? active?.id;
      endNavigation();
      restorePair.current = null;
      if (from && wide) beginNavigation({ kind: "beside", id: from, href });
      replayPaneNavigation(() => pushInApp(href));
    });
  };
  useEffect(() => {
    const href = homeBeside.current;
    if (!href || !active) return;
    homeBeside.current = null;
    if (active.resource === home.resource) launchBeside(href, true, active.id);
  });
  const approveParking = (id: TabId) => {
    const pending = pendingParking.current;
    if (!pending) return;
    parkingApproved.current = id;
    register(pending.entry, pending.token);
  };

  const restoreReady = !enabled || !actorId || sessionReady;
  return {
    active, state, pair: splitEnabled ? pair : null, splitEnabled: Boolean(splitEnabled), openBeside, dropTab, launchBeside, openWork, travel, parkingOptions, approveParking, recent,
    preferredRatio, setPreferredRatio, loadVisibleRestoredPair, cancelPendingPair, resume, keepRecent, acceptResume, toggleResume, dismissResume,
    restoreReady,
    showWorkTabs: enabled && restoreReady && state.tabs.length > 1,
    role, standaloneHome: standaloneHome && routeResource === home.resource,
    pendingResource: active ? null : routeResource,
    guideClosed, documentsEnabled, memosEnabled, adminEnabled, lessonTab, chooseLesson, promoteNote, finishDraft, updateHref,
    pendingSource: sourcePreview?.path === pathname ? sourcePreview.tabId : state.active,
    failed: failedPath !== null && sameWorkPath(pathname, failedPath),
    swap: () => setPair((previous) => previous ? [previous[1], previous[0]] : null), stopSplit: () => { restorePair.current = null; setPair(null); },
    pin: (id: string) => setState((previous) => pinTab(previous, id)),
    move: (id: string, target: string) => setState((previous) => moveTab(previous, id, target)),
    capacityBlocked: capacityPath !== null && sameWorkPath(pathname, capacityPath), register: enabled ? register : null, surfaceId, select, close,
    notice: active?.id === draftTargetMismatch
      ? `${role === "admin" ? "이 학생의 작성" : "작성"} 중인 노트가 있습니다. 탭에서 날짜와 저장 위치를 확인해 주세요.`
      : notice,
    intercept, supportsWorkLink: (href: string) => enabled && Boolean(resourceAt(href)), titleChanged, claimFocus, unavailable, routeError,
    preserveReference: (request: Pick<PaneLeaveRequest, "intent" | "draftKey">) =>
      (request.intent === "route" || request.intent === "notification" || request.intent === "traverse" || request.intent === "popstate") &&
      Boolean(ownsReference(active)),
  };
}

type Workspace = ReturnType<typeof useWorkspace>;

export function WorkspaceBar({ workspace, mobileSlot, canSplit, onFoldForSplit, onWorkMenu }: {
  workspace: Workspace; mobileSlot?: HTMLDivElement | null; canSplit: boolean; onFoldForSplit?: () => void;
  onWorkMenu?: (actions: WorkMenuActions | null) => void;
}) {
  if (!workspace.restoreReady) return null;
  return <>
    {workspace.resume?.tabs.length ? <div className="flex flex-wrap items-center gap-2 bg-panel px-3 py-2 text-ui">
      <button type="button" className={cn(KEY_GHOST_CLASS, "min-h-11 px-3 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring")} onClick={workspace.acceptResume}>이전 작업 탭 {workspace.resume.tabs.length}개 다시 열기</button>
      <button type="button" className={cn(KEY_GHOST_CLASS, "min-h-11 px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring")} onClick={workspace.dismissResume}>지금은 열지 않기</button>
    </div> : null}
    <WorkTabBar showBar={workspace.showWorkTabs} onWorkMenu={onWorkMenu}
      tabs={workspace.state.tabs} active={workspace.active?.id ?? null} id={workspace.surfaceId}
      documentsEnabled={workspace.documentsEnabled} memosEnabled={workspace.memosEnabled} adminEnabled={workspace.adminEnabled}
      role={workspace.role} guideHidden={workspace.guideClosed} currentResource={workspace.pendingResource}
      select={(id, keyboard) => { workspace.cancelPendingPair(); workspace.select(id, undefined, keyboard); }} close={workspace.close} mobileSlot={mobileSlot}
      pair={workspace.pair} canSplit={canSplit} splitEnabled={workspace.splitEnabled} dropTab={workspace.dropTab}
      canDropTab={(id, destination) => Boolean(workDropLayout(workspace.state, workspace.pair, id, destination, Boolean(workspace.documentsEnabled)))}
      dropReason={(id, zone) => workDropReason(workspace.state, workspace.pair, id, zone, Boolean(workspace.documentsEnabled))} beside={(id) => workspace.openBeside(id, canSplit)}
      swap={workspace.swap} stopSplit={workspace.stopSplit} pin={workspace.pin} move={workspace.move} travel={workspace.travel}
      open={(href, beside) => beside ? workspace.launchBeside(href, canSplit) : workspace.openWork(href, "foreground")} recent={workspace.recent} onFoldForSplit={onFoldForSplit}
      keepRecent={workspace.keepRecent} onToggleRecent={workspace.toggleResume}
    />
    {workspace.notice ? <p role="status" className="bg-panel px-4 py-2 text-ui">{workspace.notice}</p> : null}
  </>;
}

/** The router slot is a sibling of all retained bodies. Errors and loading stay in that slot. */
export function WorkspaceHost({ workspace, register, fallback, children, primary, duplicate, splitBounds, canSplit, splitMeasured }: {
  workspace: Workspace;
  duplicate?: ReactNode;
  register: (check: PaneLeaveCheck) => () => void;
  fallback?: ReactNode;
  children: ReactNode;
  primary: { current: HTMLDivElement | null };
  splitBounds: ReturnType<typeof workPaneRatioBounds>;
  canSplit: boolean;
  splitMeasured: boolean;
}) {
  const active = workspace.active?.id;
  const pair = canSplit && !workspace.failed && !workspace.capacityBlocked && workspace.pair &&
    (active ? workspace.pair.includes(active) : workspace.pendingResource !== null) ? workspace.pair : null;
  const pairedResource = pair && workspace.state.tabs.some((tab) => pair.includes(tab.id) && tab.resource === workspace.pendingResource);
  const pendingPosition = !active && pair && !pairedResource ? (pair[0] === workspace.pendingSource ? "left" : "right") : undefined;
  const previousPair = useRef<WorkPair | null>(null);
  const surfaceNavigation = useRef({ pair, active, select: workspace.select });
  useLayoutEffect(() => { surfaceNavigation.current = { pair, active, select: workspace.select }; });
  const { preferredRatio, setPreferredRatio } = workspace;
  const ratio = clampPaneRatio(preferredRatio, splitBounds);
  useEffect(() => { workspace.loadVisibleRestoredPair(canSplit, splitMeasured); });
  const splitScrolls = useRef(new Map<TabId, number>());
  const currentId = useRef<TabId | undefined>(active);
  const activeVersion = workspace.active?.bodyVersion ?? 0;
  const previousVersion = useRef(activeVersion);
  const previousBar = useRef(workspace.showWorkTabs);
  const isCurrentSurface = useCallback((id: TabId, pathname: string) =>
    currentId.current === id && sameWorkPath(window.location.pathname, pathname), []);
  const lastFocus = useRef(new Map<TabId, HTMLElement>());
  const { claimFocus, surfaceId } = workspace;
  const activeTitle = workspace.active?.title;
  const activePath = workspace.active?.entry?.pathname ?? (workspace.active?.unavailable ? workspace.active.href.split(/[?#]/u)[0] : undefined);
  useEffect(() => {
    if (!activeTitle || !activePath) return;
    const title = `${activeTitle} | Portal - Stann`;
    const sync = () => {
      if (sameWorkPath(window.location.pathname, activePath) && document.title !== title) document.title = title;
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [activePath, activeTitle]);
  const scrolls = useRef(new Map<TabId, { window: number; pane: number }>());
  // 같은 탭에서 본문이 바뀌면(다음 레슨 등) 앞 본문에서 보던 높이와 초점을 물려받지 않는다.
  // 새 본문을 불러오는 동안에는 활성 탭이 비므로 탭마다 따로 견준다. 가이드는 모든 쪽이 한 작업이라 쪽 번호도 함께 본다.
  const bodies = useRef(new Map<TabId, string>());
  useLayoutEffect(() => {
    const seen = bodies.current;
    const next = new Map<TabId, string>();
    for (const tab of workspace.state.tabs) {
      // 대기로 보낸 작업은 돌아왔을 때 보던 자리를 이어야 하므로 마지막 본문을 그대로 둔다.
      if (!tab.entry && seen.has(tab.id)) {
        next.set(tab.id, seen.get(tab.id)!);
        continue;
      }
      const page = tab.entry?.kind === "guide" ? tab.entry.data.article?.reader.page.id : undefined;
      next.set(tab.id, `${tab.bodyVersion ?? 0}:${page ?? ""}`);
    }
    for (const [id, body] of next) {
      if ((seen.get(id) ?? body) === body) continue;
      scrolls.current.delete(id);
      splitScrolls.current.delete(id);
      lastFocus.current.delete(id);
      // 미리 받아 둔 쪽은 불러오는 화면 없이 바로 바뀌어, 활성 탭이 그대로여도 여기서 맨 위로 올린다.
      if (pair?.includes(id)) document.getElementById(`${surfaceId}-${id}`)?.scrollTo(0, 0);
      else if (id === active) window.scrollTo(0, 0);
    }
    bodies.current = next;
  }, [active, pair, surfaceId, workspace.state.tabs]);
  useLayoutEffect(() => {
    const sameBody = currentId.current === active && previousVersion.current === activeVersion;
    const barChanged = previousBar.current !== workspace.showWorkTabs;
    previousBar.current = workspace.showWorkTabs;
    currentId.current = active;
    previousVersion.current = activeVersion;
    const wasSplit = previousPair.current;
    previousPair.current = pair;
    const saved = active ? scrolls.current.get(active) : undefined;
    if (active) {
      if (!pair) {
        let top = wasSplit ? splitScrolls.current.get(active) ?? saved?.window ?? 0 : saved?.window ?? 0;
        if (sameBody && !wasSplit && barChanged && top > 0) {
          const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
          if (window.innerWidth >= 48 * rem) top = Math.max(0, top + (workspace.showWorkTabs ? 1 : -1) * 2.75 * rem);
        }
        window.scrollTo(0, top);
        primary.current?.scrollTo(0, saved?.pane ?? 0);
      }
      if (claimFocus(active)) {
        const previous = lastFocus.current.get(active);
        const surface = document.getElementById(`${surfaceId}-${active}`);
        const focus = previous?.isConnected && !previous.closest("[hidden], [inert]") ? previous : surface;
        focus?.focus({ preventScroll: true });
      }
    }
  }, [active, activeVersion, claimFocus, pair, primary, surfaceId, workspace.showWorkTabs]);
  const rememberFocus = useCallback((id: TabId, element: HTMLElement) => { lastFocus.current.set(id, element); }, []);
  useEffect(() => {
    const ids = new Set(workspace.state.tabs.map((tab) => tab.id));
    for (const id of scrolls.current.keys()) if (!ids.has(id)) scrolls.current.delete(id);
    for (const id of splitScrolls.current.keys()) if (!ids.has(id)) splitScrolls.current.delete(id);
    for (const id of lastFocus.current.keys()) if (!ids.has(id)) lastFocus.current.delete(id);
  }, [workspace.state.tabs]);
  useEffect(() => {
    if (!active || pair) return;
    const pane = primary.current;
    const capture = () => {
      if (currentId.current === active) scrolls.current.set(active, { window: window.scrollY, pane: pane?.scrollTop ?? 0 });
    };
    window.addEventListener("scroll", capture, { passive: true });
    pane?.addEventListener("scroll", capture, { passive: true });
    return () => {
      window.removeEventListener("scroll", capture);
      pane?.removeEventListener("scroll", capture);
    };
  }, [active, pair, primary]);

  useLayoutEffect(() => {
    if (!pair) return;
    for (const id of pair) {
      const surface = document.getElementById(`${surfaceId}-${id}`);
      if (surface) surface.scrollTop = splitScrolls.current.get(id) ?? scrolls.current.get(id)?.window ?? 0;
    }
  }, [pair, surfaceId]);
  const focusSurface = useCallback((id: TabId) => {
    const current = surfaceNavigation.current;
    if (current.pair?.includes(id) && current.active !== id) current.select(id);
  }, []);
  const activate = useCallback((id: TabId) => surfaceNavigation.current.select(id, undefined, true), []);
  const captureScroll = useCallback((id: TabId, top: number) => {
    if (surfaceNavigation.current.pair?.includes(id)) splitScrolls.current.set(id, top);
  }, []);
  const left = workspace.state.tabs.find((tab) => tab.id === pair?.[0]);
  const right = workspace.state.tabs.find((tab) => tab.id === pair?.[1]);
  // The later-opened note is the additional lane. Swapping columns or changing
  // the lesson target does not move the first note to that lane.
  const additionalNote = workspace.documentsEnabled && left && right && isWorkNote(left.resource) && isWorkNote(right.resource)
    ? Number(left.id.slice("work-".length)) > Number(right.id.slice("work-".length)) ? left.id : right.id
    : null;

  return (
    <RouteEntryContext.Provider value={workspace.register}>
      <WorkRouteUnavailableContext.Provider value={workspace.unavailable}>
      <WorkRouteErrorContext.Provider value={workspace.routeError}>
        <div className={pair ? "work-split" : "work-surfaces"} data-work-split={pair ? "" : undefined} data-work-drop-body={surfaceId}
          onPointerDownCapture={workspace.cancelPendingPair} onKeyDownCapture={workspace.cancelPendingPair} onInputCapture={workspace.cancelPendingPair} onCompositionStartCapture={workspace.cancelPendingPair}
          style={pair ? { gridTemplateColumns: `minmax(0, ${ratio}fr) 1rem minmax(0, ${100 - ratio}fr)` } : undefined}>
        {!workspace.restoreReady ? fallback : null}
        <div className="work-tab-route" hidden={!workspace.restoreReady || Boolean(active) || Boolean(pairedResource) || workspace.capacityBlocked}
          inert={!workspace.restoreReady || Boolean(active) || Boolean(pairedResource) || workspace.capacityBlocked} data-work-position={pendingPosition}>
          <StandaloneWorkHomeContext.Provider value={workspace.standaloneHome}>
            {duplicate ? (
              <><div hidden>{children}</div>{duplicate}</>
            ) : <RouteContentSlot className="pane-route" fallback={fallback}>{children}</RouteContentSlot>}
          </StandaloneWorkHomeContext.Provider>
        </div>
        {workspace.capacityBlocked ? <div className="grid justify-items-start gap-2 bg-panel p-6 text-ui">
          <p>작업을 하나 정리하면 이 화면을 열 수 있습니다.</p>
          {workspace.parkingOptions.map((tab) => <Button key={tab.id} type="button" variant="outline" onClick={() => workspace.approveParking(tab.id)}>
            {tab.title} 대기로 보내고 열기
          </Button>)}
        </div> : null}
        {workspace.restoreReady && workspace.state.tabs.map((tab) => {
          const position = pair?.[0] === tab.id ? "left" : pair?.[1] === tab.id ? "right" : undefined;
          const guidePageId = tab.entry?.kind === "guide" ? tab.entry.data.article?.reader.page.id : undefined;
          const guideEditor = guidePageId ? workspace.state.tabs.find((item) => item.entry && item.resource === `guide-edit:${guidePageId}`) : undefined;
          return tab.entry ? (
          <WorkSurface key={`${tab.id}:${tab.bodyVersion ?? 0}`} id={workspace.surfaceId} tab={tab} active={active === tab.id}
            entry={tab.entry}
            visible={active === tab.id || (position !== undefined && pendingPosition !== position)} position={position}
            isCurrentSurface={isCurrentSurface} focusSurface={focusSurface} rememberFocus={rememberFocus} register={register} rename={workspace.titleChanged} fallback={fallback}
            activate={activate} updateHref={workspace.updateHref} documentEditing={workspace.documentsEnabled} lessonSelected={workspace.lessonTab === tab.id}
            lessonTools={workspace.role === "admin"} chooseLesson={workspace.chooseLesson} promoteNote={workspace.promoteNote} finishDraft={workspace.finishDraft}
            guideEditor={guideEditor?.id}
            additionalNote={tab.id === additionalNote}
            captureScroll={captureScroll} />
        ) : tab.unavailable ? <section key={tab.id} id={`${workspace.surfaceId}-${tab.id}`} aria-label={tab.title}
          hidden={active !== tab.id && (!position || pendingPosition === position)} data-work-position={position}
          data-work-active={active === tab.id ? "" : undefined}
          className="work-tab-screen p-6" tabIndex={-1}>
          <p role="status">{UNAVAILABLE}입니다. 수강 상태와 권한을 확인해 주세요.</p>
          <Button type="button" className="mt-3" variant="outline" onClick={() => workspace.close(tab.id, tab.pinned)}>
            {tab.pinned ? "고정 해제 후 닫기" : "탭 닫기"}
          </Button>
        </section> : <section key={tab.id} id={`${workspace.surfaceId}-${tab.id}`} aria-label={tab.title}
          hidden={!position || pendingPosition === position || (!tab.parked && !/^(?:post|thread):/u.test(tab.resource))} data-work-position={position}
          className="work-tab-screen">
          {position && tab.parked ? <div className="grid justify-items-start gap-2 bg-panel p-6 text-ui" role="status">
            <p>작업을 다시 불러옵니다.</p>
            <Button type="button" variant="outline" onClick={() => activate(tab.id)}>다시 불러오기</Button>
          </div> : position && /^(?:post|thread):/u.test(tab.resource) ? <div className="grid justify-items-start gap-2 bg-panel p-6 text-ui">
            <p>{tab.resource.startsWith("post:") ? "게시물을" : "질문을"} 등록했습니다.</p>
            <Button type="button" onClick={() => activate(tab.id)}>{tab.resource.startsWith("post:") ? "게시물 열기" : "질문 열기"}</Button>
          </div> : null}
        </section>;
        })}
        {left && right ? <PaneDivider ratio={ratio} bounds={splitBounds} onPreview={setPreferredRatio} onCommit={setPreferredRatio}
          leftId={`${surfaceId}-${left.id}`} left={left.title} right={right.title} /> : null}
        </div>
      </WorkRouteErrorContext.Provider>
      </WorkRouteUnavailableContext.Provider>
    </RouteEntryContext.Provider>
  );
}

const WorkSurface = memo(function WorkSurface({ id, tab, entry, active, visible, position, isCurrentSurface, register, rename, fallback, rememberFocus, focusSurface, captureScroll, activate, updateHref, documentEditing, lessonTools, lessonSelected, chooseLesson, promoteNote, finishDraft, guideEditor, additionalNote }: {
  id: string;
  rememberFocus: (id: TabId, element: HTMLElement) => void;
  tab: WorkTab<WorkRoute>;
  entry: WorkRoute;
  active: boolean;
  visible: boolean;
  position?: "left" | "right";
  focusSurface: (id: TabId) => void;
  captureScroll: (id: TabId, top: number) => void;
  isCurrentSurface: (id: TabId, pathname: string) => boolean;
  register: (check: PaneLeaveCheck) => () => void;
  rename: (id: string, title: string) => void;
  activate: (id: TabId) => void;
  updateHref: (id: TabId, href: string, mode: "push" | "replace") => void;
  documentEditing?: boolean;
  /** 주 수업 노트는 관리자만 고른다. */
  lessonTools: boolean;
  lessonSelected: boolean;
  chooseLesson: (id: TabId) => void;
  promoteNote: (id: TabId, noteId: string, href: string, grouped: boolean) => void;
  finishDraft: (id: TabId, href: string, title: string) => void;
  guideEditor?: TabId;
  additionalNote?: boolean;
  fallback?: ReactNode;
}) {
  const tabId = tab.id;
  const pathname = entry.pathname;
  const region = useRef<HTMLElement>(null);
  useEffect(() => {
    const node = region.current;
    if (!active || entry.kind !== "page" || !node) return;
    const hash = new URL(tab.href, window.location.origin).hash.slice(1);
    if (!hash) return;
    let id: string;
    try { id = decodeURIComponent(hash); } catch { return; }
    const showAnchor = () => {
      const target = Array.from(node.querySelectorAll<HTMLElement>("[id], [data-work-anchor]"))
        .find((element) => element.id === id || element.dataset.workAnchor === id);
      if (!target) return false;
      target.scrollIntoView?.({ block: "start" });
      return true;
    };
    window.addEventListener("portal:work-anchor", showAnchor);
    if (showAnchor()) return () => window.removeEventListener("portal:work-anchor", showAnchor);
    const observer = new MutationObserver(() => { if (showAnchor()) observer.disconnect(); });
    observer.observe(node, { childList: true, subtree: true });
    return () => { observer.disconnect(); window.removeEventListener("portal:work-anchor", showAnchor); };
  }, [active, entry.kind, tab.href]);
  const isCurrent = useCallback(() => isCurrentSurface(tabId, pathname), [isCurrentSurface, tabId, pathname]);
  const requestRefresh = useWorkRefresh(active, isCurrent);
  const promote = useCallback((noteId: string, href: string, grouped: boolean) => promoteNote(tabId, noteId, href, grouped), [promoteNote, tabId]);
  const finish = useCallback((href: string, title: string) => finishDraft(tabId, href, title), [finishDraft, tabId]);
  const renameTab = useCallback((title: string) => rename(tabId, title), [rename, tabId]);
  const updateLocation = useCallback((href: string, mode: "push" | "replace") => updateHref(tabId, href, mode), [tabId, updateHref]);
  const noteTab = isWorkNote(tab.resource);
  const location = useMemo(() => ({
    tabId, href: tab.href, active, visit: tab.visited, visible, split: position !== undefined, updateHref: updateLocation,
    isCurrent, requestRefresh, rename: renameTab, documentEditing,
    activate: () => activate(tabId),
    noteLesson: lessonTools && documentEditing && noteTab ? { selected: lessonSelected, select: () => { chooseLesson(tabId); activate(tabId); } } : undefined,
    promoteNote: promote, additionalNote: tab.referenceEditor || additionalNote,
    finishDraft: documentEditing ? finish : undefined,
  }), [active, visible, position, updateLocation, isCurrent, requestRefresh, renameTab, tab.href, tab.referenceEditor, tab.visited, tabId, activate, documentEditing, lessonTools, noteTab, lessonSelected, chooseLesson, promote, finish, additionalNote]);
  const guards = useMemo(() => ({ side: tabId, register }), [register, tabId]);
  return (
    <section ref={region} id={`${id}-${tabId}`} aria-label={tab.title} hidden={!visible} inert={!visible} className="work-tab-screen" tabIndex={-1}
      data-work-surface={tabId} data-work-position={position} data-work-active={active ? "" : undefined}
      onScroll={(event) => captureScroll(tabId, event.currentTarget.scrollTop)}
      onClickCapture={(event) => { if (event.target instanceof Element && !event.target.closest("a[href]")) focusSurface(tabId); }}
      onFocusCapture={(event) => {
        if (event.target instanceof HTMLElement) {
          rememberFocus(tabId, event.target);
          if (!event.target.closest("a[href]")) focusSurface(tabId);
        }
      }}>
      <TabLocationContext.Provider value={location}>
        <PaneGuards.Provider value={guards}>
          <Suspense fallback={visible ? fallback : null}>
            {guideEditor ? <div className="grid justify-items-start gap-3 px-5 py-6">
              <p role="status">이 가이드 장을 작업 탭에서 편집 중입니다.</p>
              <Button type="button" size="sm" onClick={() => activate(guideEditor)}>편집 중인 곳으로</Button>
            </div> : <WorkTabContent route={entry} />}
          </Suspense>
        </PaneGuards.Provider>
      </TabLocationContext.Provider>
    </section>
  );
});
