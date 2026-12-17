"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { isProgressNavigationClick } from "../navigation-progress";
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

type Decision = PaneLeaveRequest & { labels: string[]; offersLeave: boolean; travelled?: boolean; retryFrom?: string };

export function usePaneNavigation(enabled: boolean, hasMemo: boolean, returnToMemo: (href: string) => void, focusExistingNote?: (href: string) => boolean) {
  const checks = useRef(new Set<PaneLeaveCheck>());
  const currentMemo = useRef(hasMemo);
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

  const blocked = useCallback((intent: PaneLeaveRequest["intent"], draftKey?: string) => {
    return [...checks.current].filter((check) => affectsPaneCheck(intent, currentMemo.current, check) &&
      (draftKey === undefined || draftKey === check.draftKey) && check.blocked());
  }, []);

  const ask = useCallback((request: PaneLeaveRequest, travelled = false, retryFrom?: string) => {
    if (pending.current && !travelled) {
      if (request.intent === "notification") setQueuedNotification(request);
      return true;
    }
    if (request.href && focusExistingNote?.(request.href)) return true;
    const blockedChecks = blocked(request.intent, request.draftKey);
    if (!blockedChecks.length) return false;
    const next: Decision = {
      ...request, labels: [...new Set(blockedChecks.map(({ label }) => label))], travelled, retryFrom,
      offersLeave: (request.intent !== "drafts" || travelled) && blockedChecks.every((check) => check.kind !== "note"),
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
    if (!enabled) return;
    let lastUrl = window.location.href;
    let previousUrl = lastUrl;
    const recordLocation = (href: string) => {
      if (lastUrl === href) return;
      previousUrl = lastUrl;
      lastUrl = href;
    };
    const uninstall = installPaneNavigation(ask, recordLocation);
    const onLink = (event: MouseEvent) => {
      if (!isProgressNavigationClick(event, window.location)) return;
      const anchor = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!anchor || !deferPaneNavigation("route", () => { if (anchor.isConnected) anchor.click(); }, undefined, anchor.href)) return;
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
      if (!deferPaneNavigation("route", () => {
        approvedDestination = url;
        void browserNavigation.traverseTo(key).finished.catch(() => { approvedDestination = null; });
      })) return;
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
      ask({ intent: "drafts", from: next, run: () => {}, trigger: null }, true, from);
    };
    const onUnload = (event: BeforeUnloadEvent) => {
      const dirty = blocked("drafts");
      if (!dirty.length) return;
      dirty.forEach((check) => check.flush?.());
      event.preventDefault();
      event.returnValue = "";
    };
    document.addEventListener("click", onLink, true);
    browserNavigation?.addEventListener("navigate", onNavigate);
    window.addEventListener("popstate", onPop, true);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      uninstall();
      pending.current = null;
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
      const dirty = blocked(current.intent, current.draftKey);
      await Promise.allSettled(dirty.map((check) => check.save?.()));
      if (pending.current !== current) return;
      if (blocked(current.intent, current.draftKey).length) {
        setFailed(true);
        return;
      }
      finish(current);
    } finally {
      if (!pending.current || pending.current === current) setSaving(false);
    }
  };

  const leaveWithoutSaving = () => {
    const current = pending.current;
    if (!current?.offersLeave || saving || !failed) return;
    if (current.intent !== "logout") {
      const results = blocked(current.intent, current.draftKey).map((check) => check.preserveDraft?.() ?? false);
      if (results.some((saved) => !saved)) {
        setDraftFailed(true);
        return;
      }
    }
    finish(current);
  };

  const openQueuedNotification = () => {
    if (!queuedNotification) return;
    setQueuedNotification(null);
    if (!deferPaneNavigation("notification", queuedNotification.run, undefined, queuedNotification.href)) queuedNotification.run();
  };

  return {
    register, decision, saving, failed, draftFailed, interrupted, queuedNotification, cancel, confirm,
    leaveWithoutSaving, openQueuedNotification, dismissNotification: () => setQueuedNotification(null),
  };
}
