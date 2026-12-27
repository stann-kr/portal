"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { blockBusyNavigation } from "@/lib/hooks/useBusyNavigationGuard";
import { isProgressNavigationClick, workTabNavigationClick } from "../navigation-progress";
import {
  affectsPaneCheck, deferPaneNavigation, installPaneNavigation, replayPaneNavigation,
  type PaneLeaveCheck, type PaneLeaveRequest,
} from "./pane-navigation";

type BrowserNavigation = EventTarget & { traverseTo: (key: string) => { finished: Promise<unknown> } };
type TraversalEvent = Event & {
  navigationType: string;
  destination: { sameDocument: boolean; key: string; url: string };
  hashChange: boolean;
};

type Decision = PaneLeaveRequest & {
  labels: string[];
  offersLeave: boolean;
  localNoteLeave: boolean;
  travelled?: boolean;
  retryFrom?: string;
};

export function usePaneNavigation(enabled: boolean, hasMemo: boolean, returnToMemo: (href: string) => void, focusExistingNote?: (href: string) => boolean, workspace?: {
  intercept: (request: PaneLeaveRequest) => boolean;
  supportsWorkLink: (href: string) => boolean;
  preserveReference: (request: Pick<PaneLeaveRequest, "intent" | "draftKey">) => boolean;
}) {
  const checks = useRef(new Set<PaneLeaveCheck>());
  const currentMemo = useRef(hasMemo);
  const currentWorkspace = useRef(workspace);
  useLayoutEffect(() => { currentWorkspace.current = workspace; }, [workspace]);
  useLayoutEffect(() => { currentMemo.current = hasMemo; }, [hasMemo]);
  const pending = useRef<Decision | null>(null);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [draftFailed, setDraftFailed] = useState(false);
  const [interrupted, setInterrupted] = useState(false);
  const [queuedNotification, setQueuedNotification] = useState<PaneLeaveRequest | null>(null);

  const register = useCallback((check: PaneLeaveCheck) => {
    checks.current.add(check);
    return () => { checks.current.delete(check); };
  }, []);

  const blocked = useCallback((request: Pick<PaneLeaveRequest, "intent" | "draftKey" | "scope" | "includeReference">) => {
    const { intent, draftKey, scope } = request;
    return [...checks.current].filter((check) => affectsPaneCheck(intent, currentMemo.current, check, scope,
      Boolean(currentWorkspace.current?.preserveReference(request)), request.includeReference) &&
      (draftKey === undefined || draftKey === check.draftKey) && check.blocked());
  }, []);

  const ask = useCallback((request: PaneLeaveRequest, travelled = false, retryFrom?: string) => {
    if (request.intent === "notification" && blockBusyNavigation()) {
      setQueuedNotification(request);
      return true;
    }
    if (pending.current && !travelled) {
      if (request.intent === "notification") setQueuedNotification(request);
      return true;
    }
    if (request.workOpen) {
      const handled = Boolean(currentWorkspace.current?.intercept(request));
      if (handled && request.workOpen === "foreground" && request.href) focusExistingNote?.(request.href);
      return handled;
    }
    if (request.href && request.intent !== "traverse" && focusExistingNote?.(request.href)) return true;
    if (currentWorkspace.current?.intercept(request)) return true;
    const blockedChecks = blocked(request);
    if (!blockedChecks.length) return false;
    const hasNoteCheck = blockedChecks.some((check) => check.kind === "note" || check.kind === "draft");
    const localNoteLeave = hasNoteCheck && (request.intent === "reference" || request.intent === "tab");
    const next: Decision = {
      ...request, labels: [...new Set(blockedChecks.map(({ label }) => label))], travelled, retryFrom,
      offersLeave: request.intent === "logout" || (localNoteLeave
        ? blockedChecks.every((check) => check.mayPreserveDraft?.())
        : !hasNoteCheck && request.intent !== "drafts"),
      localNoteLeave,
    };
    pending.current = next;
    setSaving(false);
    setFailed(false);
    setDraftFailed(false);
    setInterrupted(false);
    setDecision(next);
    const attempts = blockedChecks.map((check) => {
      check.flush?.();
      return check.save?.();
    });
    void Promise.allSettled(attempts).then((results) => {
      if (pending.current === next && results.some((result) => result.status === "rejected" || result.value === false)) {
        setFailed(true);
      }
    });
    return true;
  }, [blocked, focusExistingNote]);

  useEffect(() => {
    // 학생 화면도 알림 요청은 받아 둔다. 작업이 끝난 뒤 사용자가 직접 연다.
    if (!enabled) return installPaneNavigation((request) => request.intent === "notification" && ask(request));
    let lastUrl = window.location.href;
    let previousUrl = lastUrl;
    const recordLocation = (href: string) => {
      if (lastUrl === href) return;
      previousUrl = lastUrl;
      lastUrl = href;
    };
    const uninstall = installPaneNavigation(ask, recordLocation);
    const onMouseDown = (event: MouseEvent) => {
      if (workTabNavigationClick(event, window.location) !== "background") return;
      const anchor = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      // A background task preserves the original editor's focus, including
      // the browser's default link focus before the click is intercepted.
      if (anchor && currentWorkspace.current?.supportsWorkLink(anchor.pathname + anchor.search)) event.preventDefault();
    };
    const onLink = (event: MouseEvent) => {
      const anchor = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!anchor) return;
      const modified = workTabNavigationClick(event, window.location);
      const normal = isProgressNavigationClick(event, window.location);
      const workOpen = modified ?? (normal && anchor.hasAttribute("data-work-new") ? "foreground" : undefined);
      if (!normal && !workOpen) return;
      const source = anchor?.closest<HTMLElement>("[data-work-surface]")?.dataset.workSurface;
      const scope = source?.startsWith("work-") ? source as PaneLeaveCheck["side"] : undefined;
      if (!anchor || !deferPaneNavigation("route", () => { if (anchor.isConnected) anchor.click(); }, undefined, anchor.href, scope, anchor.hasAttribute("data-work-launch"), undefined, workOpen)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    let approvedDestination: string | null = null;
    const { navigation: browserNavigation } = window as Window & { navigation?: BrowserNavigation };
    const onNavigate = (nativeEvent: Event) => {
      const event = nativeEvent as TraversalEvent;
      if (!browserNavigation || event.navigationType !== "traverse" || !event.destination.sameDocument ||
          event.hashChange || !event.cancelable || !event.destination.key || approvedDestination === event.destination.url) return;
      const { key, url } = event.destination;
      if (!deferPaneNavigation("traverse", () => {
        approvedDestination = url;
        void browserNavigation.traverseTo(key).finished.catch(() => { approvedDestination = null; });
      }, undefined, url)) return;
      event.preventDefault();
    };
    const onPop = (event: PopStateEvent) => {
      const next = window.location.href;
      // Next may commit the destination before the native traversal event reaches the shell.
      const from = lastUrl === next ? previousUrl : lastUrl;
      recordLocation(next);
      if (!event.isTrusted || from.split("#")[0] === next.split("#")[0]) return;
      if (approvedDestination === next) {
        approvedDestination = null;
        return;
      }
      // A native traversal may already have committed. Preserve the memo and offer to return.
      ask({
        intent: "popstate", from: next, run: () => {}, trigger: null,
        restoreSource: () => {
          // Navigation API가 없는 브라우저에서 편집기를 교체하기 전에 출발 주소를 복구한다.
          event.stopImmediatePropagation();
          window.history.pushState(null, "", from);
          recordLocation(from);
        },
      }, true, from);
    };
    const onUnload = (event: BeforeUnloadEvent) => {
      const dirty = blocked({ intent: "unload" });
      if (!dirty.length) return;
      dirty.forEach((check) => check.flush?.());
      event.preventDefault();
      event.returnValue = "";
    };
    document.addEventListener("mousedown", onMouseDown, true);
    document.addEventListener("click", onLink, true);
    browserNavigation?.addEventListener("navigate", onNavigate);
    window.addEventListener("popstate", onPop, true);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      uninstall();
      pending.current = null;
      document.removeEventListener("mousedown", onMouseDown, true);
      document.removeEventListener("click", onLink, true);
      browserNavigation?.removeEventListener("navigate", onNavigate);
      window.removeEventListener("popstate", onPop, true);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, [ask, blocked, enabled]);

  const cancel = () => {
    const current = pending.current;
    pending.current = null;
    setDecision(null);
    setSaving(false);
    const retryFrom = current?.retryFrom;
    if (current?.travelled && retryFrom) {
      replayPaneNavigation(() => returnToMemo(retryFrom));
    } else if (current?.trigger?.isConnected) {
      requestAnimationFrame(() => current.trigger?.focus({ preventScroll: true }));
    }
  };

  const finish = (current: Decision) => {
    pending.current = null;
    setDecision(null);
    setSaving(false);
    if (current.from === window.location.href) replayPaneNavigation(current.run);
    else setInterrupted(true);
  };

  const confirm = async () => {
    const current = pending.current;
    if (!current || saving) return;
    setSaving(true);
    setFailed(false);
    setDraftFailed(false);
    try {
      const dirty = blocked(current);
      const results = await Promise.allSettled(dirty.map((check) => check.save?.()));
      if (pending.current !== current) return;
      const remaining = blocked(current);
      if (remaining.length || results.some((result) => result.status === "rejected" || result.value === false)) {
        if (current.localNoteLeave) setDecision({ ...current, offersLeave: remaining.every((check) => check.mayPreserveDraft?.()) });
        setFailed(true);
        return;
      }
      finish(current);
    } finally {
      if (!pending.current || pending.current === current) setSaving(false);
    }
  };

  const leaveWithoutSaving = async () => {
    const current = pending.current;
    if (!current || !decision?.offersLeave || saving || !failed) return;
    if (current.intent === "logout") {
      finish(current);
      return;
    }
    setSaving(true);
    setDraftFailed(false);
    try {
      const results = await Promise.all(blocked(current).map((check) => check.preserveDraft?.() ?? false));
      if (pending.current !== current) return;
      if (results.some((saved) => !saved)) {
        setDraftFailed(true);
        return;
      }
      finish(current);
    } catch {
      if (pending.current === current) setDraftFailed(true);
    } finally {
      if (!pending.current || pending.current === current) setSaving(false);
    }
  };

  const openQueuedNotification = () => {
    if (!queuedNotification) return;
    setQueuedNotification(null);
    if (!deferPaneNavigation("notification", queuedNotification.run, undefined, queuedNotification.href)) queuedNotification.run();
  };
  const preserveRevoked = (scope: PaneLeaveCheck["side"], includeReference: boolean) => {
    // 이탈을 막거나 서버 저장을 다시 시도하지 않는다. 권한이 사라지기 직전의 로컬 보관만 요청한다.
    for (const check of blocked({ intent: "tab", scope, includeReference })) {
      void Promise.resolve(check.preserveDraft?.()).catch(() => false);
    }
  };

  return {
    canPark: (scope: PaneLeaveCheck["side"]) => blocked({ intent: "tab", scope }).length === 0,
    register, preserveRevoked, decision, saving, failed, draftFailed, interrupted, queuedNotification, cancel, confirm,
    leaveWithoutSaving, openQueuedNotification, dismissNotification: () => setQueuedNotification(null),
  };
}
