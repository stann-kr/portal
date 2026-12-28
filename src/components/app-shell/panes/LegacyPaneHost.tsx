"use client";

import { NoteMountBudget, NoteMountBudgetContext } from "../tabs/note-mount-budget";
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import Link from "@/components/ui/app-link";
import { Button } from "@/components/ui/button";
import { ErrorText } from "@/components/ui/error-text";
import { RouteContentSlot } from "@/components/ui/route-content-slot";
import { DateMemoPane, type DateMemoBinding, type DateMemoTarget } from "@/components/lesson/DateMemoPane";
import { pushInApp } from "../NavigationProgress";
import { readPaneRatio, writePaneRatio } from "../panel-preferences";
import { NoteReferencePicker } from "@/components/notes/NoteReferencePicker";
import { NoteReferencePane } from "@/components/notes/NoteReferencePane";
import { CollabEditorPending } from "@/components/editor/CollabEditorPending";
import { listNoteReferences, openNoteReferenceEditor, readNoteReference, type NoteReferenceEditorSeed, type NoteReferenceSource } from "@/lib/actions/noteReferences";
import { PaneHeader, REFERENCE_HEADING_ID, REFERENCE_PANE_ID } from "./PaneHeader";
import { PaneControlsContext } from "./pane-controls";
import { INITIAL_PANE_STATE, paneReducer, type PaneBinding, type PaneRequest, type PaneResult } from "./pane-state";

import { PaneDivider } from "./PaneDivider";
import { PaneLeavePanel } from "./PaneLeavePanel";
import { PaneGuards } from "./pane-guards";
import { deferPaneNavigation, replayPaneNavigation, type PaneSide } from "./pane-navigation";
import { loadMemoPaneSession, writeMemoPaneSession, type MemoPaneSession } from "./pane-session";
import { clampPaneRatio, INITIAL_PRIMARY_RATIO, paneRatioBounds, workPaneRatioBounds } from "./pane-ratio";
import { usePaneNavigation } from "./usePaneNavigation";
import { NoteResourceOwners, noteIdFromPath } from "./resource-owners";
import { WorkspaceBar, WorkspaceHost, useWorkspace } from "../tabs/WorkspaceHost";
import type { WorkRoute } from "../tabs/RouteEntry";
import type { WorkMenuActions } from "../tabs/WorkTabBar";
import type { WorkTab } from "../tabs/tab-state";
import type { AppRole } from "../navigation";

// 옆 노트 편집기는 관리자가 "옆에 열기"를 누를 때만 필요하다. 셸 JS에서 편집기 전체를 빼 따로 내려받는다.
const NotePane = lazy(() => import("@/components/notes/NotePane").then((module) => ({ default: module.NotePane })));

type OpenMemo = { binding: DateMemoBinding; target: DateMemoTarget };
type EditingNote = { binding: PaneBinding; note: NoteReferenceEditorSeed; anchor: string; pathname: string; scopeChanged?: boolean };
type EditAttempt = { sequence: number; status: "opening" | "error" };

function sameNoteSource(first: NoteReferenceSource, second: NoteReferenceSource): boolean {
  if (first.kind === "note") return second.kind === "note" && first.noteId === second.noteId;
  return second.kind === "new" && first.studentId === second.studentId && first.groupId === second.groupId;
}

function matchesMemoBinding(memo: OpenMemo, binding: DateMemoBinding) {
  const sameDraft = memo.binding.instance === binding.instance && "newNoteStudentId" in memo.binding.context;
  return memo.binding.context.groupId === binding.context.groupId &&
    (memo.binding.anchor === binding.anchor || sameDraft) &&
    (!memo.target.studentId || binding.members.some((member) => member.studentId === memo.target.studentId));
}

const REFERENCE_RECHECK_AFTER_MS = 10 * 60 * 1000;

async function loadReference(source: NoteReferenceSource, request: PaneRequest): Promise<PaneResult> {
  if (request.kind === "list") {
    const result = await listNoteReferences(source, request.cursor);
    return result.status === "ok" ? { kind: "list", page: result.data } : { kind: result.status };
  }
  const result = await readNoteReference(source, request.noteId);
  return result.status === "ok" ? { kind: "read", snapshot: result.data } : { kind: result.status };
}

export type PaneHostProps = {
  role?: AppRole;
  guideHidden?: boolean;
  className: string;
  fallback?: ReactNode;
  enabled: boolean;
  actorId?: string;
  noteEditingEnabled?: boolean;
  workTabsEnabled?: boolean;
  workSplitEnabled?: boolean;
  workDocumentsEnabled?: boolean;
  workMemosEnabled?: boolean;
  adminWorkspaceEnabled?: boolean;
  search?: string;
  workTabSlot?: HTMLDivElement | null;
  pathname?: string;
  onCompactReference?: (back: (() => void) | null) => void;
  onFoldSidebar?: () => void;
  onWorkMenu?: (actions: WorkMenuActions | null) => void;
  children: ReactNode;
};

export function LegacyPaneHost({ className, fallback, enabled, actorId, noteEditingEnabled, workTabsEnabled, workSplitEnabled, workDocumentsEnabled, workMemosEnabled, adminWorkspaceEnabled, workTabSlot, pathname = "", search = "", onCompactReference, onFoldSidebar, onWorkMenu, children }: PaneHostProps) {
  const [noteBudget] = useState(() => new NoteMountBudget());
  const [state, dispatch] = useReducer(paneReducer, INITIAL_PANE_STATE);
  const host = useRef<HTMLDivElement>(null);
  const breakpoint = useRef<HTMLDivElement>(null);
  const primary = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const composing = useRef(false);
  const deferredOpen = useRef<{ owner?: string; run: () => void } | null>(null);
  const nextSequence = useRef(0);
  const queuedFocus = useRef<"primary" | "reference" | null>(null);
  const primaryNotes = useRef(new Map<string, Set<() => void>>());
  const [editing, setEditing] = useState<EditingNote | null>(null);
  const [noteSelected, setNoteSelected] = useState(true);
  const [revealedOnPath, setRevealedOnPath] = useState<string | null>(null);
  const [editorStatusSlot, setEditorStatusSlot] = useState<HTMLDivElement | null>(null);
  const [editAttempt, setEditAttempt] = useState<EditAttempt | null>(null);
  const registerPrimary = useCallback((id: string, focus: () => void) => {
    const owners = primaryNotes.current.get(id) ?? new Set<() => void>();
    primaryNotes.current.set(id, owners);
    owners.add(focus);
    return () => {
      owners.delete(focus);
      if (owners.size === 0) primaryNotes.current.delete(id);
    };
  }, []);
  const [wide, setWide] = useState(false);
  const [bounds, setBounds] = useState(() => paneRatioBounds(0, 16));
  const [measuredSplitBounds, setSplitBounds] = useState<ReturnType<typeof workPaneRatioBounds> | null>(null);
  const splitBounds = measuredSplitBounds ?? workPaneRatioBounds(0, 16);
  const [splitFitsFolded, setSplitFitsFolded] = useState(false);
  const [preferredRatio, setPreferredRatio] = useState(INITIAL_PRIMARY_RATIO);
  const ratio = clampPaneRatio(preferredRatio, bounds);
  const commitRatio = (value: number) => {
    setPreferredRatio(value);
    writePaneRatio(value);
  };

  const [memo, setMemo] = useState<OpenMemo | null>(null);
  const [bindings, setBindings] = useState<ReadonlyMap<string, DateMemoBinding>>(() => new Map());
  const [memoSelected, setMemoSelected] = useState(false);
  const [recovery, setRecovery] = useState<MemoPaneSession | null>(null);
  const binding = memo ? bindings.get(memo.binding.owner) : undefined;
  const attachedMemo = memo && binding && matchesMemoBinding(memo, binding) &&
    (!workTabsEnabled || pathname === binding.anchor) ? binding : null;

  useEffect(() => {
    if (!actorId) return;
    if (!enabled) {
      writeMemoPaneSession(null);
      return;
    }
    const read = () => setRecovery(loadMemoPaneSession(actorId));
    const frame = requestAnimationFrame(read);
    return () => cancelAnimationFrame(frame);
  }, [enabled, actorId]);
  const dismissRecovery = useCallback(() => {
    setRecovery(null);
    writeMemoPaneSession(null);
  }, []);
  const bindMemo = useCallback((next: DateMemoBinding) => {
    setBindings((previous) => new Map(previous).set(next.owner, next));
    setMemo((current) => current && current.binding !== next && matchesMemoBinding(current, next) ? { ...current, binding: next } : current);
    return () => setBindings((previous) => {
      if (previous.get(next.owner) !== next) return previous;
      const remaining = new Map(previous);
      remaining.delete(next.owner);
      return remaining;
    });
  }, []);

  useEffect(() => {
    if (!actorId || !memo?.target.studentId) return;
    writeMemoPaneSession({
      version: 1, actorId, anchor: memo.binding.anchor, studentId: memo.target.studentId,
      date: memo.target.date, touchedAt: Date.now(),
    });
  }, [actorId, memo]);

  const focusSecondary = useCallback(() => {
    setRevealedOnPath(window.location.pathname);
    setNoteSelected(true);
    queuedFocus.current = "reference";
    if (!heading.current?.closest("[hidden]")) heading.current?.focus({ preventScroll: true });
  }, []);
  const editingId = editing?.note.id ?? null;
  const liveId = useRef(editingId);
  useLayoutEffect(() => { liveId.current = editingId; }, [editingId]);
  const focusExistingNote = useCallback((href: string) => {
    const target = new URL(href, window.location.href);
    if (!liveId.current || target.origin !== window.location.origin || noteIdFromPath(target.pathname) !== liveId.current) return false;
    focusSecondary();
    return true;
  }, [focusSecondary]);
  const afterComposition = useCallback((run: () => void, owner?: string) => {
    if (composing.current) deferredOpen.current = { run, owner };
    else run();
  }, []);
  const reference = state.reference;
  const referenceSource = editing?.binding.source ?? reference?.binding.source ?? memo?.binding.context;
  const referenceNoteId = referenceSource && "noteId" in referenceSource ? referenceSource.noteId : null;
  const ownsReference = (tab?: WorkTab<WorkRoute>) => Boolean(referenceNoteId && tab?.resource === `note:${referenceNoteId}`);
  const canPark = useRef<(tab: WorkTab<WorkRoute>) => boolean>(() => false);
  const preserveRevoked = useRef<(tab: WorkTab<WorkRoute>) => void>(() => {});
  const workspace = useWorkspace({
    enabled: Boolean(enabled && workTabsEnabled), splitEnabled: workSplitEnabled, actorId, pathname, afterComposition, secondaryId: editingId,
    documentsEnabled: workDocumentsEnabled, memosEnabled: workMemosEnabled, adminEnabled: adminWorkspaceEnabled, search,
    canPark: (tab) => canPark.current(tab),
    preserveRevoked: (tab) => preserveRevoked.current(tab),
    composing: () => composing.current,
    ownsReference: (tab) => Boolean(referenceNoteId && (
      ownsReference(tab) || tab === undefined && noteIdFromPath(pathname) === referenceNoteId
    )),
    onClose: (tab) => {
      if (!ownsReference(tab)) return;
      if (memo) dismissRecovery();
      setMemo(null);
      setEditing(null);
      setRevealedOnPath(null);
      dispatch({ type: "close" });
    },
  });
  const retainingReference = Boolean(workTabsEnabled && referenceNoteId &&
    workspace.state.tabs.some((tab) => tab.resource === `note:${referenceNoteId}`));
  const secondaryRoute = Boolean(workTabsEnabled && editingId && noteIdFromPath(pathname) === editingId);
  const referenceForeground = !retainingReference || ownsReference(workspace.active) || pathname === revealedOnPath || secondaryRoute;
  const navigation = usePaneNavigation(enabled, Boolean(memo), pushInApp, focusExistingNote, workTabsEnabled ? {
    intercept: workspace.intercept,
    supportsWorkLink: workspace.supportsWorkLink,
    preserveReference: (request) => workspace.preserveReference(request) ||
      (retainingReference && (request.intent === "traverse" || request.intent === "popstate")),
  } : undefined);
  const register = navigation.register;
  useLayoutEffect(() => {
    canPark.current = (tab) => !ownsReference(tab) && navigation.canPark(tab.id);
    preserveRevoked.current = (tab) => navigation.preserveRevoked(tab.id, ownsReference(tab));
  });
  const primaryGuards = useMemo(() => enabled ? { side: "primary" as PaneSide, register } : null, [enabled, register]);
  const referenceGuards = useMemo(() => enabled ? { side: "reference" as PaneSide, register } : null, [enabled, register]);
  const liveAttached = Boolean(editing && (
    (pathname === editing.pathname && !editing.scopeChanged) || noteIdFromPath(pathname) === editingId || pathname === revealedOnPath
  ));
  const openPane = referenceForeground && Boolean(reference || attachedMemo || liveAttached);
  const showingReference = editing ? noteSelected : memo ? memoSelected : state.selected === "reference";
  const compactReference = openPane && !wide && showingReference;
  const split = openPane && wide;
  const canWorkSplit = !openPane && !secondaryRoute && splitBounds.available > 0;
  const workspaceRef = useRef(workspace);
  useLayoutEffect(() => { workspaceRef.current = workspace; }, [workspace]);
  const openWorkBeside = useCallback((href: string, source?: import("../tabs/tab-state").TabId) => {
    workspaceRef.current.launchBeside(href, canWorkSplit && Boolean(workSplitEnabled), source);
  }, [canWorkSplit, workSplitEnabled]);
  const workSplit = Boolean(canWorkSplit && workspace.pair && !workspace.failed && !workspace.capacityBlocked &&
    (workspace.active ? workspace.pair.includes(workspace.active.id) : workspace.pendingResource));
  const layout = split ? "split" : compactReference ? "reference" : openPane ? "primary" : "single";


  useLayoutEffect(() => {
    const element = host.current;
    const probe = breakpoint.current;
    if (!enabled || !element || !probe || typeof ResizeObserver === "undefined") return;
    setPreferredRatio(readPaneRatio(INITIAL_PRIMARY_RATIO));
    // The CSS container query owns the breakpoint, including changes to the root font size.
    const observer = new ResizeObserver(() => {
      setWide(getComputedStyle(probe).display !== "none");
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      setBounds(paneRatioBounds(element.clientWidth, rem));
      setSplitBounds(workPaneRatioBounds(element.clientWidth, rem));
      setSplitFitsFolded(workPaneRatioBounds(element.clientWidth + 11 * rem, rem).available > 0);
    });
    observer.observe(element);
    observer.observe(probe);
    return () => observer.disconnect();
  }, [enabled]);

  const guardReference = useCallback((run: () => void) => {
    if (!deferPaneNavigation("reference", run)) run();
  }, []);

  const scroll = useRef({ layout: "single", top: 0 });
  useLayoutEffect(() => {
    if (!enabled) return;
    const last = scroll.current;
    if (last.layout !== layout) {
      const wasSplit = last.layout === "split";
      if (layout === "split" && primary.current) primary.current.scrollTop = last.top;
      if (layout === "single" || layout === "primary") {
        if ((wasSplit || last.layout === "reference") && trigger.current?.isConnected) window.scrollTo(0, last.top);
      }
    }
    scroll.current.layout = layout;
    const node = primary.current;
    const capture = () => {
      if (layout === "split" && node) scroll.current.top = node.scrollTop;
      if (layout === "single" || layout === "primary") scroll.current.top = window.scrollY;
    };
    capture();
    window.addEventListener("scroll", capture, { passive: true });
    node?.addEventListener("scroll", capture, { passive: true });
    return () => {
      window.removeEventListener("scroll", capture);
      node?.removeEventListener("scroll", capture);
    };
  }, [enabled, layout]);

  const open = useCallback((source: PaneBinding, button: HTMLButtonElement) => {
    afterComposition(() => {
      if (editing && editing.binding.scopeKey === source.scopeKey && sameNoteSource(editing.binding.source, source.source)) {
        trigger.current = button;
        focusSecondary();
        return;
      }
      guardReference(() => {
        if (!button.isConnected) return;
        if (memo) dismissRecovery();
        setMemo(null);
        setEditing(null);
        setRevealedOnPath(null);
        trigger.current = button;
        queuedFocus.current = "reference";
        dispatch({ type: "open", binding: source, sequence: ++nextSequence.current });
      });
    }, source.owner);
  }, [afterComposition, dismissRecovery, editing, focusSecondary, guardReference, memo]);

  const openMemo = useCallback((next: DateMemoBinding, button: HTMLButtonElement, restored?: MemoPaneSession) => {
    const focus = () => {
      trigger.current = button;
      queuedFocus.current = "reference";
      setMemoSelected(true);
      heading.current?.focus({ preventScroll: true });
    };
    afterComposition(() => {
      if (memo && attachedMemo?.owner === next.owner) { focus(); return; }
      guardReference(() => {
        if (!button.isConnected) return;
        dismissRecovery();
        setEditing(null);
        setRevealedOnPath(null);
        dispatch({ type: "close" });
        setMemo({
          binding: next,
          target: { studentId: restored?.studentId ?? (next.context.groupId ? null : next.members[0]?.studentId ?? null), date: restored?.date ?? next.date },
        });
        focus();
      });
    }, next.owner);
  }, [afterComposition, attachedMemo, dismissRecovery, guardReference, memo]);
  const update = useCallback((source: PaneBinding) => {
    dispatch({ type: "source", binding: source });
    setRevealedOnPath(null);
    setEditing((current) => {
      if (!current) return current;
      if (current.binding.scopeKey === source.scopeKey && sameNoteSource(current.binding.source, source.source)) {
        return { ...current, binding: source, scopeChanged: false };
      }
      if (current.binding.owner !== source.owner) return current;
      if (current.binding.scopeKey !== source.scopeKey) return { ...current, scopeChanged: true };
      if (current.binding.source.kind !== "new" || source.source.kind !== "note") return current;
      // 첫 저장은 주 편집기를 그대로 두고 주소만 바꾼다. 돌아갈 주소도 실제 노트로 맞춘다.
      const { pathname, search } = window.location;
      return { ...current, binding: source, pathname, anchor: pathname + search };
    });
  }, []);
  const unmount = useCallback((owner: string) => {
    if (deferredOpen.current?.owner === owner) deferredOpen.current = null;
    composing.current = false;
    dispatch({ type: "unmount", owner });
  }, []);
  const activeOwner = reference?.binding.owner ?? (liveAttached ? editing?.binding.owner : null) ?? null;
  const memoOwner = attachedMemo?.owner ?? null;
  const referenceVisible = split || compactReference;
  const focusMemo = useCallback((studentId: string, date: string) => {
    if (!attachedMemo || memo?.target.studentId !== studentId || memo.target.date !== date) return false;
    afterComposition(() => {
      setMemoSelected(true);
      requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
    });
    return true;
  }, [afterComposition, attachedMemo, memo]);
  const controls = useMemo(
    () => enabled ? { activeOwner, memoOwner, recovery, split: split || workSplit, referenceVisible, open, openMemo, bindMemo, dismissRecovery, focusMemo, update, unmount,
      workReferences: workDocumentsEnabled, workMemos: workMemosEnabled, workBesideEnabled: workSplitEnabled, openWorkBeside } : null,
    [enabled, activeOwner, memoOwner, recovery, split, workSplit, referenceVisible, open, openMemo, bindMemo, dismissRecovery, focusMemo, update, unmount, workDocumentsEnabled, workMemosEnabled, workSplitEnabled, openWorkBeside],
  );

  const showPrimary = useCallback(() => {
    afterComposition(() => {
      queuedFocus.current = "primary";
      setMemoSelected(false);
      setNoteSelected(false);
      dispatch({ type: "select", selected: "primary" });
    });
  }, [afterComposition]);
  const revealMemo = useCallback(() => {
    afterComposition(() => setMemoSelected(true));
  }, [afterComposition]);
  const close = () => afterComposition(() => guardReference(() => {
    queuedFocus.current = "primary";
    if (memo) dismissRecovery();
    setMemo(null);
    setEditing(null);
    setRevealedOnPath(null);
    dispatch({ type: "close" });
  }));
  const openSecondaryInPrimary = useCallback(() => {
    if (!editingId) return;
    afterComposition(() => guardReference(() => {
      setEditing(null);
      setRevealedOnPath(null);
      queuedFocus.current = "primary";
      const path = `/dashboard/notes/${encodeURIComponent(editingId)}`;
      if (noteIdFromPath(window.location.pathname) !== editingId) replayPaneNavigation(() => pushInApp(path));
    }));
  }, [afterComposition, editingId, guardReference]);
  const workNoteIds = useMemo(() => new Set(workspace.state.tabs.flatMap((tab) =>
    tab.resource.startsWith("note:") ? [tab.resource.slice(5)] : [])), [workspace.state.tabs]);
  const focusWorkNote = useCallback((id: string) => {
    const instance = workspaceRef.current;
    const tab = instance.state.tabs.find((tab) => tab.resource === `note:${id}`);
    if (tab) instance.select(tab.id);
  }, []);
  const owners = useMemo(() => enabled && (noteEditingEnabled || editingId || workTabsEnabled) ? {
    secondaryId: editingId, registerPrimary, focusSecondary, openSecondaryInPrimary,
    workNotes: workNoteIds, focusWorkNote,
  } : null, [editingId, enabled, focusSecondary, focusWorkNote, noteEditingEnabled, openSecondaryInPrimary, registerPrimary, workNoteIds, workTabsEnabled]);
  const chooseOtherNote = () => {
    if (!editing) return;
    afterComposition(() => guardReference(() => {
      setEditing(null);
      setRevealedOnPath(null);
      queuedFocus.current = "reference";
      dispatch({ type: "open", binding: editing.binding, sequence: ++nextSequence.current });
    }));
  };
  const onMemoTarget = (target: DateMemoTarget) => {
    if (!memo || (target.studentId === memo.target.studentId && target.date === memo.target.date)) return;
    afterComposition(() => guardReference(() => setMemo({ ...memo, target })));
  };
  const openFullMemo = () => {
    if (!memo?.target.studentId) return;
    const query = new URLSearchParams({ date: memo.target.date, student: memo.target.studentId });
    const run = () => {
      dismissRecovery();
      setMemo(null);
      replayPaneNavigation(() => pushInApp(`/dashboard/admin/memos?${query}`));
    };
    afterComposition(() => { if (!deferPaneNavigation("route", run)) run(); });
  };
  const finishComposition = () => {
    composing.current = false;
    const deferred = deferredOpen.current;
    deferredOpen.current = null;
    deferred?.run();
  };
  const request = (next: PaneRequest, focusHeading = true) => {
    if (focusHeading) queuedFocus.current = "reference";
    dispatch({ type: "request", request: next, sequence: ++nextSequence.current });
  };

  useLayoutEffect(() => {
    onCompactReference?.(compactReference ? showPrimary : null);
    return () => onCompactReference?.(null);
  }, [compactReference, onCompactReference, showPrimary]);

  useLayoutEffect(() => {
    const focus = queuedFocus.current;
    queuedFocus.current = null;
    if (focus === "reference") heading.current?.focus({ preventScroll: true });
    if (focus === "primary") {
      const button = trigger.current?.isConnected ? trigger.current : primary.current;
      button?.focus({ preventScroll: true });
    }
  });

  const pendingRequest = reference?.result ? undefined : reference?.request;
  const requestSource = reference?.requestSource;
  const sequence = reference?.sequence;
  useEffect(() => {
    if (!referenceForeground || sequence === undefined || !pendingRequest || !requestSource) return;
    let disposed = false;
    const settle = (result: PaneResult) => {
      if (!disposed) dispatch({ type: "settle", sequence, result });
    };
    void loadReference(requestSource, pendingRequest).then(settle, () => settle({ kind: "error" }));
    return () => { disposed = true; };
  }, [sequence, pendingRequest, requestSource, referenceForeground]);

  const hiddenAt = useRef<number | null>(null);
  const loadedRequest = reference?.result?.kind === "read" ? reference.request : null;
  useEffect(() => {
    if (!enabled || !referenceForeground) return;
    const checkReferenceOnReturn = () => {
      if (document.hidden) {
        hiddenAt.current = Date.now();
        return;
      }
      const before = hiddenAt.current;
      hiddenAt.current = null;
      if (before !== null && Date.now() - before >= REFERENCE_RECHECK_AFTER_MS && loadedRequest) {
        dispatch({ type: "request", request: loadedRequest, sequence: ++nextSequence.current });
      }
    };
    document.addEventListener("visibilitychange", checkReferenceOnReturn);
    return () => document.removeEventListener("visibilitychange", checkReferenceOnReturn);
  }, [enabled, loadedRequest, referenceForeground]);

  const failure = reference?.result?.kind;
  const snapshot = reference?.snapshot;
  const latestReference = useRef(reference);
  useLayoutEffect(() => {
    latestReference.current = reference;
    return () => { latestReference.current = null; };
  }, [reference]);
  const currentAttempt = editAttempt?.sequence === sequence ? editAttempt : null;
  const startEditing = async () => {
    if (!noteEditingEnabled || !actorId || !reference || !snapshot || reference.result?.kind !== "read") return;
    const id = snapshot.id;
    const focusPrimary = () => {
      const latest = workspaceRef.current;
      const tab = latest.state.tabs.find((tab) => tab.resource === `note:${id}`);
      if (tab && latest.active?.id !== tab.id) {
        latest.select(tab.id);
        return true;
      }
      const focus = primaryNotes.current.get(id)?.values().next().value;
      if (!focus) return false;
      showPrimary();
      requestAnimationFrame(focus);
      return true;
    };
    if (focusPrimary()) return;
    setEditAttempt({ sequence: reference.sequence, status: "opening" });
    let result;
    try {
      result = await openNoteReferenceEditor(reference.binding.source, id);
    } catch {
      if (latestReference.current === reference) setEditAttempt({ sequence: reference.sequence, status: "error" });
      return;
    }
    if (latestReference.current !== reference || workTabsEnabled && window.location.pathname !== pathname) {
      setEditAttempt((attempt) => attempt?.sequence === reference.sequence ? null : attempt);
      return;
    }
    setEditAttempt(null);
    if (result.status !== "ok") {
      dispatch({ type: "rejectEditor", sequence: reference.sequence, reason: result.status });
      return;
    }
    if (focusPrimary()) return;
    setEditing({ binding: reference.binding, note: result.data, pathname, anchor: window.location.pathname + window.location.search });
    setNoteSelected(true);
    queuedFocus.current = "reference";
    dispatch({ type: "close" });
  };

  return (
    <PaneControlsContext.Provider value={controls}>
      <NoteMountBudgetContext.Provider value={workTabsEnabled ? noteBudget : null}>
      <div ref={host} className={className}>
        {workTabsEnabled ? <WorkspaceBar onWorkMenu={onWorkMenu} workspace={workspace} mobileSlot={workTabSlot} canSplit={canWorkSplit}
          onFoldForSplit={!openPane && !canWorkSplit && splitFitsFolded ? onFoldSidebar : undefined} /> : null}
        {navigation.interrupted ? (
          <p role="status" className="bg-panel px-4 py-2 text-ui">저장 중 주소가 바뀌었습니다. 다시 이동해 주세요.</p>
        ) : null}
        {navigation.queuedNotification && !navigation.decision ? (
          <div className="flex flex-wrap items-center gap-2 bg-panel px-4 py-2 text-ui">
            <span role="status">열지 않은 알림이 있습니다.</span>
            <Button type="button" variant="outline" size="sm" onClick={navigation.openQueuedNotification}>알림 화면 열기</Button>
            <Button type="button" variant="ghost" size="sm" onClick={navigation.dismissNotification}>알림 이동 닫기</Button>
          </div>
        ) : null}
        {state.notice ? <p role="status" className="bg-panel px-4 py-2 text-ui">{state.notice.message}</p> : null}
        {editing && !liveAttached && !retainingReference ? (
          <div className="flex flex-wrap items-center gap-2 bg-panel px-4 py-2 text-ui">
            <span>옆 노트 작업이 열려 있습니다.</span>
            <div ref={setEditorStatusSlot} className="empty:hidden" />
            <Button type="button" variant="outline" size="sm" onClick={() => {
              if (pathname === editing.pathname) focusSecondary();
              else pushInApp(editing.anchor);
            }}>기존 작업으로 돌아가기</Button>
            <Button type="button" variant="ghost" size="sm" onClick={close}>옆 노트 닫기</Button>
          </div>
        ) : null}
        {memo && !attachedMemo && !retainingReference ? (
          <div className="flex flex-wrap items-center gap-2 bg-panel px-4 py-2 text-ui">
            <span>옆 메모 작업이 열려 있습니다.</span>
            <Button type="button" variant="outline" size="sm" onClick={() => {
              const original = memo.binding;
              const groupQuery = original.context.groupId && "newNoteStudentId" in original.context ? "?space=group" : "";
              pushInApp(original.anchor + groupQuery);
            }}>기존 작업으로 돌아가기</Button>
            <Button type="button" variant="ghost" size="sm" onClick={close}>날짜 메모 닫기</Button>
          </div>
        ) : null}
        <div className="pane-host" data-pane-layout={layout} data-work-tabs={workspace.showWorkTabs ? (workTabSlot ? "topbar" : "row") : undefined} style={split ? { gridTemplateColumns: `minmax(0, ${ratio}fr) 1rem minmax(0, ${100 - ratio}fr)` } : undefined}
          onCompositionStartCapture={() => { composing.current = true; }} onCompositionEndCapture={finishComposition}>
          {enabled ? (
            <div className="pane-width-probe" aria-hidden="true">
              <div ref={breakpoint} className="pane-breakpoint" />
            </div>
          ) : null}
          <div
            ref={primary}
            id="portal-primary-pane"
            tabIndex={-1}
            className="pane-primary"
            inert={compactReference}
            hidden={compactReference}
            onFocusCapture={() => {
              if (wide) {
                setMemoSelected(false);
                setNoteSelected(false);
                dispatch({ type: "select", selected: "primary" });
              }
            }}
          >
            <PaneGuards.Provider value={primaryGuards}>
              <NoteResourceOwners.Provider value={owners}>
                {workTabsEnabled ? (
                  <WorkspaceHost workspace={workspace} register={register} fallback={fallback} primary={primary}
                    splitBounds={splitBounds} splitMeasured={measuredSplitBounds !== null} canSplit={canWorkSplit}
                    duplicate={secondaryRoute ? (
                      <div className="grid justify-items-start gap-2 bg-panel p-4">
                        <p role="status">옆 칸에서 이 노트를 편집 중입니다.</p>
                        <Button type="button" size="sm" onClick={focusSecondary}>편집 중인 곳으로</Button>
                        <Button type="button" size="sm" variant="outline" onClick={openSecondaryInPrimary}>주 화면에서 열기</Button>
                      </div>
                    ) : null}>
                    {children}
                  </WorkspaceHost>
                ) : <RouteContentSlot className="pane-route" fallback={fallback}>{children}</RouteContentSlot>}
              </NoteResourceOwners.Provider>
            </PaneGuards.Provider>
          </div>
          {split ? <PaneDivider ratio={ratio} bounds={bounds} onPreview={setPreferredRatio} onCommit={commitRatio} /> : null}
          {reference || ((memo || editing) && actorId) ? (
            <section
              id={REFERENCE_PANE_ID}
              aria-labelledby={REFERENCE_HEADING_ID}
              className="pane-reference bg-panel"
              onFocusCapture={() => {
                if (wide) {
                  setMemoSelected(true);
                  setNoteSelected(true);
                  dispatch({ type: "select", selected: "reference" });
                }
              }}
              inert={!referenceVisible}
              hidden={!referenceVisible}
            >
              <PaneHeader headingRef={heading} onBack={showPrimary} onClose={close} title={editing ? "옆 노트" : memo ? "날짜 메모" : "지난 노트"}>
                {onFoldSidebar ? (
                  <Button type="button" variant="outline" size="sm" className="pane-fold-key" onClick={() => {
                    onFoldSidebar();
                    heading.current?.focus({ preventScroll: true });
                  }}>
                    메뉴 접고 나란히 보기
                  </Button>
                ) : null}
                {attachedMemo && memo?.target.studentId ? (
                  <Button type="button" variant="outline" size="sm" className="mt-2 min-h-11 md:fine-hover:min-h-8" onClick={openFullMemo}>
                    메모 화면에서 열기
                  </Button>
                ) : null}
                {reference?.request.kind === "read" ? (
                  <div className="flex flex-wrap gap-2 pt-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => request({ kind: "list", cursor: null })} className="min-h-11 md:fine-hover:min-h-8">다른 노트</Button>
                    <Button type="button" variant="outline" size="sm" aria-disabled={!reference.result} onClick={() => {
                      if (reference.result) request(reference.request, false);
                    }} className="min-h-11 aria-disabled:opacity-50 md:fine-hover:min-h-8">새로 고침</Button>
                  </div>
                ) : null}
                {editing ? (
                  <>
                    {liveAttached ? <div ref={setEditorStatusSlot} className="empty:hidden px-1 py-1" /> : null}
                    <div className="flex flex-wrap gap-2 pt-2">
                      <Button type="button" variant="outline" size="sm" className="min-h-11 md:fine-hover:min-h-8" onClick={chooseOtherNote}>다른 노트</Button>
                      <Button type="button" variant="outline" size="sm" className="min-h-11 md:fine-hover:min-h-8" onClick={openSecondaryInPrimary}>주 화면에서 열기</Button>
                      <Button asChild variant="ghost" size="sm" className="min-h-11 md:fine-hover:min-h-8">
                        <Link prefetch={false} href={`/dashboard/notes/${encodeURIComponent(editing.note.id)}/history`}>변경 이력</Link>
                      </Button>
                    </div>
                  </>
                ) : null}
              </PaneHeader>
              {editing && actorId ? (
                <div className="pane-reference-content">
                  <PaneGuards.Provider value={referenceGuards}>
                    <Suspense fallback={<CollabEditorPending variant="page" />}>
                      <NotePane key={editing.note.id} note={editing.note} actorId={actorId} statusSlot={editorStatusSlot} visible={referenceVisible} background={workTabsEnabled && (!referenceForeground || !liveAttached)} />
                    </Suspense>
                  </PaneGuards.Provider>
                </div>
              ) : memo && actorId ? (
                <div className="pane-reference-content">
                  <PaneGuards.Provider value={referenceGuards}>
                    <DateMemoPane actorId={actorId} binding={memo.binding} target={memo.target} attached={Boolean(attachedMemo)}
                      visible={referenceVisible} onTarget={onMemoTarget} reveal={revealMemo} />
                  </PaneGuards.Provider>
                </div>
              ) : reference ? (
              <div className="pane-reference-content">
                <div className="min-w-0" aria-busy={!reference.result}>
                  {reference.request.kind === "list" ? (
                    <NoteReferencePicker page={reference.page} pending={!reference.result}
                      onChoose={(noteId) => request({ kind: "read", noteId })}
                      onMore={() => request({ kind: "list", cursor: reference.page?.next ?? null }, false)}
                    />
                  ) : snapshot ? <NoteReferencePane key={snapshot.id} snapshot={snapshot}
                    onEdit={noteEditingEnabled && reference.result?.kind === "read" ? () => void startEditing() : undefined}
                    editPending={currentAttempt?.status === "opening"} /> : null}
                </div>
                {currentAttempt?.status === "error" ? (
                  <ErrorText role="status" className="pb-2">편집 권한을 확인하지 못했습니다. 다시 시도해 주세요.</ErrorText>
                ) : null}
                {!reference.result ? <p role="status" className="mt-2 text-ui text-muted-foreground">지난 노트를 불러오는 중입니다.</p> : null}
                {failure === "error" || failure === "denied" || failure === "duplicate" ? (
                  <div className="grid justify-items-start gap-2 pt-2">
                    <ErrorText role="status">{failure === "error" ? "지난 노트를 불러오지 못했습니다." : failure === "duplicate" ? "지금 편집 중인 노트입니다." : "이 노트를 열 수 없습니다. 노트 상태와 학생 범위를 확인해 주세요."}</ErrorText>
                    {failure === "error" ? <Button type="button" variant="outline" size="sm" onClick={() => request(reference.request)}>다시 시도</Button> : null}
                  </div>
                ) : null}
              </div>
              ) : null}
            </section>
          ) : null}
        </div>
      </div>
      {navigation.decision ? <PaneLeavePanel labels={navigation.decision.labels} pending={navigation.saving} failed={navigation.failed}
        draftFailed={navigation.draftFailed} travelled={Boolean(navigation.decision.travelled)}
        logout={navigation.decision.intent === "logout"} closing={navigation.decision.intent === "tab" && !navigation.decision.href}
        offersLeave={navigation.decision.offersLeave}
        localNoteLeave={navigation.decision.localNoteLeave}
        localNoteMove={navigation.decision.intent === "tab" && Boolean(navigation.decision.href)}
        notificationQueued={Boolean(navigation.queuedNotification)} cancel={navigation.cancel}
        onConfirm={() => void navigation.confirm()} onLeave={navigation.leaveWithoutSaving} /> : null}
      </NoteMountBudgetContext.Provider>
    </PaneControlsContext.Provider>
  );
}
