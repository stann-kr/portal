"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ErrorText } from "@/components/ui/error-text";
import { RouteContentSlot } from "@/components/ui/route-content-slot";
import { DateMemoPane, type DateMemoBinding, type DateMemoTarget } from "@/components/lesson/DateMemoPane";
import { pushInApp } from "../NavigationProgress";
import { readPaneRatio, writePaneRatio } from "../panel-preferences";
import { NoteReferencePicker } from "@/components/notes/NoteReferencePicker";
import { NoteReferencePane } from "@/components/notes/NoteReferencePane";
import { NotePane } from "@/components/notes/NotePane";
import { listNoteReferences, openNoteReferenceEditor, readNoteReference, type NoteReferenceEditorSeed, type NoteReferenceSource } from "@/lib/actions/noteReferences";
import { enabledAuxiliaryPaneKinds, isAuxiliaryPaneKindEnabled, type AuxiliaryPaneOverrides } from "@/lib/pane-views";
import { PaneHeader, REFERENCE_HEADING_ID, REFERENCE_PANE_ID } from "./PaneHeader";
import { AuxiliaryPaneWorkspace } from "./AuxiliaryPaneWorkspace";
import { PaneControlsContext } from "./pane-controls";
import { INITIAL_PANE_STATE, paneReducer, type PaneBinding, type PaneRequest, type PaneResult } from "./pane-state";

import { PaneDivider } from "./PaneDivider";
import { PaneLeavePanel } from "./PaneLeavePanel";
import { PaneGuards } from "./pane-guards";
import { deferPaneNavigation, replayPaneNavigation, type PaneSide } from "./pane-navigation";
import { clampPaneRatio, INITIAL_PRIMARY_RATIO, loadMemoPaneSession, paneRatioBounds, writeMemoPaneSession, type MemoPaneSession } from "./pane-session";
import { usePaneNavigation } from "./usePaneNavigation";
import { NoteResourceOwners, noteIdFromPath } from "./resource-owners";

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

export function PaneHost({ className, fallback, enabled, actorId, noteEditingEnabled, pathname = "", onCompactReference, onFoldSidebar, paneKindOverrides, children }: {
  className: string;
  fallback?: ReactNode;
  enabled: boolean;
  actorId?: string;
  noteEditingEnabled?: boolean;
  pathname?: string;
  onCompactReference?: (back: (() => void) | null) => void;
  onFoldSidebar?: () => void;
  paneKindOverrides?: AuxiliaryPaneOverrides;
  children: ReactNode;
}) {
  const noteKindEnabled = isAuxiliaryPaneKindEnabled("note", paneKindOverrides);
  const canOpenReference = enabledAuxiliaryPaneKinds(paneKindOverrides).length > 0;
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
  const [preferredRatio, setPreferredRatio] = useState(INITIAL_PRIMARY_RATIO);
  const ratio = clampPaneRatio(preferredRatio, bounds);
  const commitRatio = (value: number) => {
    setPreferredRatio(value);
    writePaneRatio(value);
  };

  const [memo, setMemo] = useState<OpenMemo | null>(null);
  const [binding, setBinding] = useState<DateMemoBinding | null>(null);
  const [memoSelected, setMemoSelected] = useState(false);
  const [recovery, setRecovery] = useState<MemoPaneSession | null>(null);
  const attachedMemo = memo && binding && matchesMemoBinding(memo, binding) ? binding : null;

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
    setBinding(next);
    setMemo((current) => current && current.binding !== next && matchesMemoBinding(current, next) ? { ...current, binding: next } : current);
    return () => setBinding((current) => current === next ? null : current);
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
  const navigation = usePaneNavigation(enabled, Boolean(memo), pushInApp, focusExistingNote);
  const register = navigation.register;
  const primaryGuards = useMemo(() => enabled ? { side: "primary" as PaneSide, register } : null, [enabled, register]);
  const referenceGuards = useMemo(() => enabled ? { side: "reference" as PaneSide, register } : null, [enabled, register]);
  const reference = state.reference;
  const liveAttached = Boolean(editing && (
    (pathname === editing.pathname && !editing.scopeChanged) || noteIdFromPath(pathname) === editingId || pathname === revealedOnPath
  ));
  const openPane = Boolean(reference || attachedMemo || liveAttached);
  const showingReference = editing ? noteSelected : memo ? memoSelected : state.selected === "reference";
  const compactReference = openPane && !wide && showingReference;
  const split = openPane && wide;
  const layout = split ? "split" : compactReference ? "reference" : openPane ? "primary" : "single";

  useLayoutEffect(() => {
    const element = host.current;
    const probe = breakpoint.current;
    if (!enabled || !element || !probe || typeof ResizeObserver === "undefined") return;
    setPreferredRatio(readPaneRatio(INITIAL_PRIMARY_RATIO));
    // The CSS container query owns the breakpoint, including changes to the root font size.
    const observer = new ResizeObserver(() => {
      setWide(getComputedStyle(probe).display !== "none");
      setBounds(paneRatioBounds(element.clientWidth, parseFloat(getComputedStyle(document.documentElement).fontSize) || 16));
    });
    observer.observe(element);
    observer.observe(probe);
    return () => observer.disconnect();
  }, [enabled]);

  const afterComposition = useCallback((run: () => void, owner?: string) => {
    if (composing.current) deferredOpen.current = { run, owner };
    else run();
  }, []);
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
    if (!canOpenReference) return;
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
  }, [afterComposition, canOpenReference, dismissRecovery, editing, focusSecondary, guardReference, memo]);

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
    () => enabled ? { activeOwner, memoOwner, recovery, split, referenceVisible, canOpenReference, open, openMemo, bindMemo, dismissRecovery, focusMemo, update, unmount } : null,
    [enabled, activeOwner, memoOwner, recovery, split, referenceVisible, canOpenReference, open, openMemo, bindMemo, dismissRecovery, focusMemo, update, unmount],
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
  const owners = useMemo(() => enabled && (noteEditingEnabled || editingId) ? {
    secondaryId: editingId, registerPrimary, focusSecondary, openSecondaryInPrimary,
  } : null, [editingId, enabled, focusSecondary, noteEditingEnabled, openSecondaryInPrimary, registerPrimary]);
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
    if (!noteKindEnabled || sequence === undefined || !pendingRequest || !requestSource) return;
    let disposed = false;
    const settle = (result: PaneResult) => {
      if (!disposed) dispatch({ type: "settle", sequence, result });
    };
    void loadReference(requestSource, pendingRequest).then(settle, () => settle({ kind: "error" }));
    return () => { disposed = true; };
  }, [noteKindEnabled, sequence, pendingRequest, requestSource]);

  const hiddenAt = useRef<number | null>(null);
  const loadedRequest = reference?.result?.kind === "read" ? reference.request : null;
  useEffect(() => {
    if (!enabled || !noteKindEnabled) return;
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
  }, [enabled, noteKindEnabled, loadedRequest]);

  const failure = reference?.result?.kind;
  const snapshot = reference?.snapshot;
  const latestReference = useRef(reference);
  useLayoutEffect(() => {
    latestReference.current = reference;
    return () => { latestReference.current = null; };
  }, [reference]);
  const currentAttempt = editAttempt?.sequence === sequence ? editAttempt : null;
  const startEditing = async () => {
    if (!noteKindEnabled || !noteEditingEnabled || !actorId || !reference || !snapshot || reference.result?.kind !== "read") return;
    const id = snapshot.id;
    const focusPrimary = () => {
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
    if (latestReference.current !== reference) {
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
      <div ref={host} className={className}>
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
        {editing && !liveAttached ? (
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
        {memo && !attachedMemo ? (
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
        <div className="pane-host" data-pane-layout={layout} style={split ? { gridTemplateColumns: `minmax(0, ${ratio}fr) 1rem minmax(0, ${100 - ratio}fr)` } : undefined}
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
                <RouteContentSlot className="pane-route" fallback={fallback}>{children}</RouteContentSlot>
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
              {editing && actorId ? (
                <>
                  <PaneHeader headingRef={heading} onBack={showPrimary} onClose={close} title="옆 노트">
                    {onFoldSidebar ? (
                      <Button type="button" variant="outline" size="sm" className="pane-fold-key" onClick={() => {
                        onFoldSidebar();
                        heading.current?.focus({ preventScroll: true });
                      }}>
                        메뉴 접고 나란히 보기
                      </Button>
                    ) : null}
                    {liveAttached ? <div ref={setEditorStatusSlot} className="empty:hidden px-1 py-1" /> : null}
                    <div className="flex flex-wrap gap-2 pt-2">
                      <Button type="button" variant="outline" size="sm" className="min-h-11 md:fine-hover:min-h-8" onClick={chooseOtherNote}>다른 노트</Button>
                      <Button type="button" variant="outline" size="sm" className="min-h-11 md:fine-hover:min-h-8" onClick={openSecondaryInPrimary}>주 화면에서 열기</Button>
                      <Button asChild variant="ghost" size="sm" className="min-h-11 md:fine-hover:min-h-8">
                        <Link prefetch={false} href={`/dashboard/notes/${encodeURIComponent(editing.note.id)}/history`}>변경 이력</Link>
                      </Button>
                    </div>
                  </PaneHeader>
                  <div className="pane-reference-content">
                    <PaneGuards.Provider value={referenceGuards}>
                      <NotePane key={editing.note.id} note={editing.note} actorId={actorId} statusSlot={editorStatusSlot} visible={referenceVisible} />
                    </PaneGuards.Provider>
                  </div>
                </>
              ) : memo && actorId ? (
                <>
                  <PaneHeader headingRef={heading} onBack={showPrimary} onClose={close} title="날짜 메모">
                    {onFoldSidebar ? (
                      <Button type="button" variant="outline" size="sm" className="pane-fold-key" onClick={() => {
                        onFoldSidebar();
                        heading.current?.focus({ preventScroll: true });
                      }}>
                        메뉴 접고 나란히 보기
                      </Button>
                    ) : null}
                    {attachedMemo && memo.target.studentId ? (
                      <Button type="button" variant="outline" size="sm" className="mt-2 min-h-11 md:fine-hover:min-h-8" onClick={openFullMemo}>
                        메모 화면에서 열기
                      </Button>
                    ) : null}
                  </PaneHeader>
                  <div className="pane-reference-content">
                    <PaneGuards.Provider value={referenceGuards}>
                      <DateMemoPane actorId={actorId} binding={memo.binding} target={memo.target} attached={Boolean(attachedMemo)}
                        visible={referenceVisible} onTarget={onMemoTarget} reveal={revealMemo} />
                    </PaneGuards.Provider>
                  </div>
                </>
              ) : reference && canOpenReference ? (
                <AuxiliaryPaneWorkspace
                  key={reference.binding.scopeKey}
                  source={reference.binding.source}
                  headingRef={heading}
                  onBack={showPrimary}
                  onClose={close}
                  onFoldSidebar={onFoldSidebar}
                  flagOverrides={paneKindOverrides}
                  noteView={{
                    headerActions: reference.request.kind === "read" ? (
                      <div className="flex flex-wrap gap-2 pt-2">
                        <Button type="button" variant="outline" size="sm" onClick={() => request({ kind: "list", cursor: null })} className="min-h-11 md:fine-hover:min-h-8">다른 노트</Button>
                        <Button type="button" variant="outline" size="sm" aria-disabled={!reference.result} onClick={() => {
                          if (reference.result) request(reference.request, false);
                        }} className="min-h-11 aria-disabled:opacity-50 md:fine-hover:min-h-8">새로 고침</Button>
                      </div>
                    ) : null,
                    onOpenNote: (noteId) => request({ kind: "read", noteId }),
                    body: (
                      <>
                        <div className="min-w-0" aria-busy={!reference.result}>
                          {reference.request.kind === "list" ? (
                            <NoteReferencePicker page={reference.page} pending={!reference.result}
                              onChoose={(noteId) => request({ kind: "read", noteId })}
                              onMore={() => request({ kind: "list", cursor: reference.page?.next ?? null }, false)}
                            />
                          ) : snapshot ? <NoteReferencePane key={snapshot.id} snapshot={snapshot}
                            onEdit={noteKindEnabled && noteEditingEnabled && reference.result?.kind === "read" ? () => void startEditing() : undefined}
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
                      </>
                    ),
                  }}
                />
              ) : null}
            </section>
          ) : null}
        </div>
      </div>
      {navigation.decision ? <PaneLeavePanel labels={navigation.decision.labels} pending={navigation.saving} failed={navigation.failed}
        draftFailed={navigation.draftFailed} travelled={Boolean(navigation.decision.travelled)}
        logout={navigation.decision.intent === "logout"}
        offersLeave={navigation.decision.offersLeave}
        localNoteLeave={navigation.decision.localNoteLeave}
        notificationQueued={Boolean(navigation.queuedNotification)} cancel={navigation.cancel}
        onConfirm={() => void navigation.confirm()} onLeave={navigation.leaveWithoutSaving} /> : null}
    </PaneControlsContext.Provider>
  );
}
