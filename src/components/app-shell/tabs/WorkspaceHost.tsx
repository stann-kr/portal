"use client";

import { lazy, memo, Suspense, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { pushInApp, replaceInApp } from "../NavigationProgress";
import { PaneGuards } from "../panes/pane-guards";
import { deferPaneNavigation, replayPaneNavigation, type PaneLeaveCheck, type PaneLeaveRequest } from "../panes/pane-navigation";
import { RouteContentSlot } from "@/components/ui/route-content-slot";
import { RouteEntryContext, WorkRouteUnavailableContext, type WorkRoute } from "./RouteEntry";
import { TabLocationContext } from "./tab-location";
import { GUIDE_ROOT, mostRecentTab, registerTab, removeTab, RETAINED_TAB_LIMIT, sameWorkPath, workResource, type TabId, type Tabs, type WorkTab } from "./tab-state";
import { WorkTabBar } from "./WorkTabBar";

const WorkTabContent = lazy(() => import("./WorkTabContent").then((module) => ({ default: module.WorkTabContent })));
const CAPACITY = "열어 둔 작업이 많습니다. 탭을 하나 닫고 다시 열어 주세요.";

export function useWorkspace({ enabled, actorId, pathname, afterComposition, composing, onClose, ownsReference, secondaryId }: {
  enabled: boolean;
  actorId?: string;
  secondaryId?: string | null;
  pathname: string;
  afterComposition: (run: () => void) => void;
  composing: () => boolean;
  onClose: (tab: WorkTab<WorkRoute>) => void;
  ownsReference: (tab?: WorkTab<WorkRoute>) => boolean;
}) {
  const [state, setState] = useState<Tabs<WorkRoute>>({ tabs: [], active: null, visit: 0 });
  const [attached, setAttached] = useState<{ token: symbol; pathname: string; id: TabId } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [capacityPath, setCapacityPath] = useState<string | null>(null);
  const serial = useRef(0);
  const identities = useRef(new Map<string, TabId>());
  const focusTarget = useRef<string | null>(null);
  const claimFocus = useCallback((id: TabId) => {
    if (focusTarget.current !== id) return false;
    focusTarget.current = null;
    return true;
  }, []);
  const current = useRef({ state, actorId, enabled, onClose });
  const failedGuidePath = useRef<string | null>(null);
  const requested = useRef<string | null>(null);
  const closingPath = useRef<string | null>(null);
  const surfaceId = useId();
  const active = attached && sameWorkPath(pathname, attached.pathname) ? state.tabs.find((tab) => tab.id === attached.id) : undefined;

  useLayoutEffect(() => { current.current = { state, actorId, enabled, onClose }; }, [state, actorId, enabled, onClose]);
  useEffect(() => {
    if (!enabled) return;
    const sync = () => {
      const { pathname, search, hash } = window.location;
      const href = pathname + search + hash;
      setState((previous) => {
        const tab = previous.tabs.find((item) => item.id === previous.active);
        if (!tab || !sameWorkPath(pathname, tab.entry.pathname) || tab.href === href) return previous;
        return { ...previous, tabs: previous.tabs.map((item) => item === tab ? { ...tab, href } : item) };
      });
    };
    sync();
    window.addEventListener("hashchange", sync);
    window.addEventListener("portal:route-location", sync);
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("portal:route-location", sync);
    };
  }, [enabled]);

  const atCapacity = state.tabs.length >= RETAINED_TAB_LIMIT;
  const register = useCallback((entry: WorkRoute, token: symbol) => {
    const from = current.current;
    const resource = workResource(entry.pathname);
    const url = window.location;
    if (!from.enabled || from.actorId !== entry.actorId || !resource || workResource(url.pathname) !== resource ||
        !sameWorkPath(url.pathname, entry.pathname) || (closingPath.current && sameWorkPath(closingPath.current, entry.pathname)) ||
        (entry.kind === "note" && entry.data.note.id === secondaryId)) return () => {};
    const existing = from.state.tabs.find((tab) => tab.resource === resource);
    if (!existing && atCapacity) {
      setCapacityPath(entry.pathname);
      setNotice(CAPACITY);
      return () => {};
    }
    const id: TabId = existing?.id ?? identities.current.get(resource) ?? `work-${++serial.current}`;
    identities.current.set(resource, id);
    const href = url.pathname + url.search + url.hash;
    const title = entry.kind === "note" ? entry.data.note.title.trim() || "노트" : "가이드";
    setState((before) => {
      const previous = before.tabs.find((tab) => tab.resource === resource);
      // A cache replay must neither roll the same screen back nor replace a live note seed.
      const stale = previous && previous.entry.pathname === entry.pathname && previous.entry.readAt > entry.readAt;
      const confirmed = stale ? previous.entry : entry;
      return registerTab(before, { id, resource, href, title: previous?.title ?? title, entry: confirmed });
    });
    if (entry.kind === "guide") failedGuidePath.current = null;
    setAttached({ token, id, pathname: entry.pathname });
    setCapacityPath(null);
    requested.current = null;
    setNotice(null);
    return () => setAttached((previous) => previous?.token === token ? null : previous);
  }, [atCapacity, secondaryId]);

  const unavailable = useCallback((pathname: string) => {
    const { enabled, state, onClose } = current.current;
    if (!enabled) return;
    const resource = workResource(pathname);
    if (resource === "guide") {
      failedGuidePath.current = pathname;
      return;
    }
    const tab = state.tabs.find((item) => item.resource === resource);
    if (!tab) return;
    onClose(tab);
    identities.current.delete(tab.resource);
    setState((previous) => removeTab(previous, tab.id));
    setAttached((previous) => previous?.id === tab.id ? null : previous);
  }, []);

  const titleChanged = useCallback((id: string, title: string) => {
    setState((previous) => {
      const tab = previous.tabs.find((item) => item.id === id);
      if (!tab || tab.title === title) return previous;
      return { ...previous, tabs: previous.tabs.map((item) => item === tab ? { ...tab, title } : item) };
    });
  }, []);
  const select = (id: string, href?: string, focus = false) => {
    const tab = current.current.state.tabs.find((item) => item.id === id);
    if (!tab) return;
    const target = href ?? tab.href;
    afterComposition(() => {
      if (requested.current === target || (active?.id === id &&
          window.location.pathname + window.location.search + window.location.hash === target)) return;
      requested.current = target;
      focusTarget.current = focus ? id : null;
      replaceInApp(target);
    });
  };
  useLayoutEffect(() => {
    // A redirect or a route error is also a completed navigation to this address.
    requested.current = null;
    if (closingPath.current && !sameWorkPath(pathname, closingPath.current)) closingPath.current = null;
  }, [pathname]);
  const close = (id: string) => {
    const tab = current.current.state.tabs.find((item) => item.id === id);
    if (!tab) return;
    const run = () => {
      if (id === active?.id) closingPath.current = pathname;
      onClose(tab);
      identities.current.delete(tab.resource);
      setState((previous) => removeTab(previous, id));
      setNotice(null);
      if (id !== active?.id) {
        requestAnimationFrame(() => {
          if (document.activeElement !== document.body) return;
          const desktop = document.querySelector<HTMLButtonElement>('.work-tabs-desktop [aria-current="page"]');
          const target = desktop?.getClientRects().length ? desktop : document.querySelector<HTMLButtonElement>("[data-work-mobile-trigger]");
          target?.focus({ preventScroll: true });
        });
        return;
      }
      const next = mostRecentTab(current.current.state.tabs, id);
      focusTarget.current = next?.id ?? null;
      replaceInApp(next?.href ?? "/dashboard/admin");
    };
    afterComposition(() => {
      if (!deferPaneNavigation("tab", run, undefined, undefined, tab.id, undefined, ownsReference(tab))) run();
    });
  };
  const intercept = (request: PaneLeaveRequest) => {
    if (!enabled || !request.href || (request.intent !== "route" && request.intent !== "notification")) return false;
    const url = new URL(request.href, window.location.href);
    if (url.origin !== window.location.origin) return false;
    const resource = workResource(url.pathname);
    if (!resource) {
      if (!active || !composing()) return false;
      afterComposition(() => replayPaneNavigation(request.run));
      return true;
    }
    const existing = current.current.state.tabs.find((tab) => tab.resource === resource);
    if (!existing && current.current.state.tabs.length >= RETAINED_TAB_LIMIT) {
      setNotice(CAPACITY);
      return true;
    }
    if (existing && (resource !== "guide" || request.launch || url.pathname === GUIDE_ROOT && active?.resource !== "guide")) {
      // A repeated sidebar launch returns to the same guide chapter. A note deep link may
      // explicitly carry a quote, a body focus request, or a block anchor.
      const followAnchor = resource !== "guide" && (url.hash || url.searchParams.has("focus") || url.searchParams.has("guideQuote"));
      if (request.launch) window.dispatchEvent(new Event("portal:work-launch"));
      const recoverGuide = resource === "guide" && url.pathname === GUIDE_ROOT &&
        failedGuidePath.current !== null &&
        sameWorkPath(new URL(existing.href, url.origin).pathname, failedGuidePath.current);
      select(existing.id, followAnchor || recoverGuide ? url.pathname + url.search + url.hash : undefined);
      return true;
    }
    if (composing()) {
      afterComposition(() => replayPaneNavigation(() => pushInApp(url.pathname + url.search + url.hash)));
      return true;
    }
    return false;
  };

  return {
    active, state, capacityBlocked: atCapacity && capacityPath !== null && sameWorkPath(pathname, capacityPath), register: enabled ? register : null, surfaceId, select, close, notice, intercept, titleChanged, claimFocus, unavailable,
    preserveReference: (request: Pick<PaneLeaveRequest, "intent" | "draftKey">) =>
      (request.intent === "route" || request.intent === "notification" || request.intent === "traverse" || request.intent === "popstate") &&
      Boolean(ownsReference(active)),
  };
}

type Workspace = ReturnType<typeof useWorkspace>;

export function WorkspaceBar({ workspace, mobileSlot }: { workspace: Workspace; mobileSlot?: HTMLDivElement | null }) {
  return <WorkTabBar
    tabs={workspace.state.tabs} active={workspace.active?.id ?? null} id={workspace.surfaceId}
    select={(id, keyboard) => workspace.select(id, undefined, keyboard)} close={workspace.close} notice={workspace.notice} mobileSlot={mobileSlot}
  />;
}

/** The router slot is a sibling of all retained bodies. Errors and loading stay in that slot. */
export function WorkspaceHost({ workspace, register, fallback, children, primary, duplicate }: {
  workspace: Workspace;
  duplicate?: ReactNode;
  register: (check: PaneLeaveCheck) => () => void;
  fallback?: ReactNode;
  children: ReactNode;
  primary: { current: HTMLDivElement | null };
}) {
  const active = workspace.active?.id;
  const currentId = useRef<TabId | undefined>(active);
  const lastFocus = useRef(new Map<TabId, HTMLElement>());
  const { claimFocus, surfaceId } = workspace;
  const activeTitle = workspace.active?.title;
  const activePath = workspace.active?.entry.pathname;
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
  useLayoutEffect(() => {
    currentId.current = active;
    const saved = active ? scrolls.current.get(active) : undefined;
    if (active) {
      window.scrollTo(0, saved?.window ?? 0);
      primary.current?.scrollTo(0, saved?.pane ?? 0);
      if (claimFocus(active)) {
        const previous = lastFocus.current.get(active);
        const surface = document.getElementById(`${surfaceId}-${active}`);
        const focus = previous?.isConnected && !previous.closest("[hidden], [inert]") ? previous : surface;
        focus?.focus({ preventScroll: true });
      }
    }
  }, [active, claimFocus, primary, surfaceId]);
  const rememberFocus = useCallback((id: TabId, element: HTMLElement) => { lastFocus.current.set(id, element); }, []);
  useEffect(() => {
    const ids = new Set(workspace.state.tabs.map((tab) => tab.id));
    for (const id of scrolls.current.keys()) if (!ids.has(id)) scrolls.current.delete(id);
    for (const id of lastFocus.current.keys()) if (!ids.has(id)) lastFocus.current.delete(id);
  }, [workspace.state.tabs]);
  useEffect(() => {
    if (!active) return;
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
  }, [active, primary]);

  return (
    <RouteEntryContext.Provider value={workspace.register}>
      <WorkRouteUnavailableContext.Provider value={workspace.unavailable}>
        <div className="work-tab-route" hidden={Boolean(active) || workspace.capacityBlocked}
          inert={Boolean(active) || workspace.capacityBlocked}>
          {duplicate ? (
            <><div hidden>{children}</div>{duplicate}</>
          ) : <RouteContentSlot className="pane-route" fallback={fallback}>{children}</RouteContentSlot>}
        </div>
        {workspace.capacityBlocked ? <p className="bg-panel p-6 text-ui">작업 탭을 닫으면 이 화면을 열 수 있습니다.</p> : null}
        {workspace.state.tabs.map((tab) => (
          <WorkSurface key={tab.id} id={workspace.surfaceId} tab={tab} active={active === tab.id}
            currentId={currentId} rememberFocus={rememberFocus} register={register} rename={workspace.titleChanged} fallback={fallback} />
        ))}
      </WorkRouteUnavailableContext.Provider>
    </RouteEntryContext.Provider>
  );
}

const WorkSurface = memo(function WorkSurface({ id, tab, active, currentId, register, rename, fallback, rememberFocus }: {
  id: string;
  rememberFocus: (id: TabId, element: HTMLElement) => void;
  tab: WorkTab<WorkRoute>;
  active: boolean;
  currentId: { current: TabId | undefined };
  register: (check: PaneLeaveCheck) => () => void;
  rename: (id: string, title: string) => void;
  fallback?: ReactNode;
}) {
  const tabId = tab.id;
  const pathname = tab.entry.pathname;
  const isCurrent = useCallback(() => currentId.current === tabId && sameWorkPath(window.location.pathname, pathname), [currentId, tabId, pathname]);
  const renameTab = useCallback((title: string) => rename(tabId, title), [rename, tabId]);
  const location = useMemo(() => ({ tabId, href: tab.href, active, isCurrent, rename: renameTab }),
    [active, isCurrent, renameTab, tab.href, tabId]);
  const guards = useMemo(() => ({ side: tabId, register }), [register, tabId]);
  return (
    <section id={`${id}-${tabId}`} aria-label={tab.title} hidden={!active} inert={!active} className="work-tab-screen" tabIndex={-1}
      onFocusCapture={(event) => { if (event.target instanceof HTMLElement) rememberFocus(tabId, event.target); }}>
      <TabLocationContext.Provider value={location}>
        <PaneGuards.Provider value={guards}>
          <Suspense fallback={active ? fallback : null}>
            <WorkTabContent route={tab.entry} />
          </Suspense>
        </PaneGuards.Provider>
      </TabLocationContext.Provider>
    </section>
  );
});
