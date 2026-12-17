"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ErrorText } from "@/components/ui/error-text";
import { RouteContentSlot } from "@/components/ui/route-content-slot";
import { NoteReferencePicker } from "@/components/notes/NoteReferencePicker";
import { NoteReferencePane } from "@/components/notes/NoteReferencePane";
import { listNoteReferences, readNoteReference, type NoteReferenceSource } from "@/lib/actions/noteReferences";
import { PaneHeader, REFERENCE_HEADING_ID, REFERENCE_PANE_ID } from "./PaneHeader";
import { PaneControlsContext } from "./pane-controls";
import { INITIAL_PANE_STATE, paneReducer, type PaneBinding, type PaneRequest, type PaneResult } from "./pane-state";

const REFERENCE_RECHECK_AFTER_MS = 10 * 60 * 1000;

async function loadReference(source: NoteReferenceSource, request: PaneRequest): Promise<PaneResult> {
  if (request.kind === "list") {
    const result = await listNoteReferences(source, request.cursor);
    return result.status === "ok" ? { kind: "list", page: result.data } : { kind: result.status };
  }
  const result = await readNoteReference(source, request.noteId);
  return result.status === "ok" ? { kind: "read", snapshot: result.data } : { kind: result.status };
}

export function PaneHost({ className, fallback, enabled, onCompactReference, onFoldSidebar, children }: {
  className: string;
  fallback?: ReactNode;
  enabled: boolean;
  onCompactReference?: (back: (() => void) | null) => void;
  onFoldSidebar?: () => void;
  children: ReactNode;
}) {
  const [state, dispatch] = useReducer(paneReducer, INITIAL_PANE_STATE);
  const host = useRef<HTMLDivElement>(null);
  const breakpoint = useRef<HTMLDivElement>(null);
  const primary = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const composing = useRef(false);
  const deferredOpen = useRef<{ binding: PaneBinding; button: HTMLButtonElement } | null>(null);
  const nextSequence = useRef(0);
  const queuedFocus = useRef<"primary" | "reference" | null>(null);
  const [wide, setWide] = useState(false);
  const reference = state.reference;
  const compactReference = Boolean(reference && !wide && state.selected === "reference");
  const split = Boolean(reference && wide);
  const layout = split ? "split" : compactReference ? "reference" : reference ? "primary" : "single";

  useLayoutEffect(() => {
    const element = host.current;
    const probe = breakpoint.current;
    if (!enabled || !element || !probe || typeof ResizeObserver === "undefined") return;
    // The CSS container query owns the breakpoint, including changes to the root font size.
    const observer = new ResizeObserver(() => setWide(getComputedStyle(probe).display !== "none"));
    observer.observe(element);
    observer.observe(probe);
    return () => observer.disconnect();
  }, [enabled]);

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

  const open = useCallback((binding: PaneBinding, button: HTMLButtonElement) => {
    if (composing.current) {
      deferredOpen.current = { binding, button };
      return;
    }
    trigger.current = button;
    queuedFocus.current = "reference";
    dispatch({ type: "open", binding, sequence: ++nextSequence.current });
  }, []);
  const update = useCallback((binding: PaneBinding) => dispatch({ type: "source", binding }), []);
  const unmount = useCallback((owner: string) => {
    if (deferredOpen.current?.binding.owner === owner) deferredOpen.current = null;
    composing.current = false;
    dispatch({ type: "unmount", owner });
  }, []);
  const activeOwner = reference?.binding.owner ?? null;
  const referenceVisible = split || compactReference;
  const controls = useMemo(
    () => enabled ? { activeOwner, split, referenceVisible, open, update, unmount } : null,
    [enabled, activeOwner, split, referenceVisible, open, update, unmount],
  );

  const showPrimary = useCallback(() => {
    queuedFocus.current = "primary";
    dispatch({ type: "select", selected: "primary" });
  }, []);
  const close = () => {
    queuedFocus.current = "primary";
    dispatch({ type: "close" });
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
    if (focus === "primary") trigger.current?.focus({ preventScroll: true });
  });

  const pendingRequest = reference?.result ? undefined : reference?.request;
  const requestSource = reference?.requestSource;
  const sequence = reference?.sequence;
  useEffect(() => {
    if (sequence === undefined || !pendingRequest || !requestSource) return;
    let disposed = false;
    const settle = (result: PaneResult) => {
      if (!disposed) dispatch({ type: "settle", sequence, result });
    };
    void loadReference(requestSource, pendingRequest).then(settle, () => settle({ kind: "error" }));
    return () => { disposed = true; };
  }, [sequence, pendingRequest, requestSource]);

  const hiddenAt = useRef<number | null>(null);
  const loadedRequest = reference?.result?.kind === "read" ? reference.request : null;
  useEffect(() => {
    if (!enabled) return;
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
  }, [enabled, loadedRequest]);

  const failure = reference?.result?.kind;
  const snapshot = reference?.snapshot;

  return (
    <PaneControlsContext.Provider value={controls}>
      <div ref={host} className={className}>
        {state.notice ? <p role="status" className="bg-panel px-4 py-2 text-ui">{state.notice.message}</p> : null}
        <div className="pane-host" data-pane-layout={layout}>
          {enabled ? (
            <div className="pane-width-probe" aria-hidden="true">
              <div ref={breakpoint} className="pane-breakpoint" />
            </div>
          ) : null}
          <div
            ref={primary}
            className="pane-primary"
            inert={compactReference}
            hidden={compactReference}
            onFocusCapture={() => {
              if (wide) dispatch({ type: "select", selected: "primary" });
            }}
            onCompositionStartCapture={() => { composing.current = true; }}
            onCompositionEndCapture={() => {
              composing.current = false;
              const deferred = deferredOpen.current;
              deferredOpen.current = null;
              if (deferred) open(deferred.binding, deferred.button);
            }}
          >
            <RouteContentSlot className="pane-route" fallback={fallback}>{children}</RouteContentSlot>
          </div>
          {reference ? (
            <section
              id={REFERENCE_PANE_ID}
              aria-labelledby={REFERENCE_HEADING_ID}
              className="pane-reference bg-panel"
              onFocusCapture={() => {
                if (wide) dispatch({ type: "select", selected: "reference" });
              }}
              inert={layout === "primary"}
              hidden={layout === "primary"}
            >
              <PaneHeader headingRef={heading} onBack={showPrimary} onClose={close}>
                {onFoldSidebar ? (
                  <Button type="button" variant="outline" size="sm" className="pane-fold-key" onClick={() => {
                    onFoldSidebar();
                    heading.current?.focus({ preventScroll: true });
                  }}>
                    메뉴 접고 나란히 보기
                  </Button>
                ) : null}
                {reference.request.kind === "read" ? (
                  <div className="flex flex-wrap gap-2 pt-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => request({ kind: "list", cursor: null })} className="min-h-11 md:fine-hover:min-h-8">다른 노트</Button>
                    <Button type="button" variant="outline" size="sm" aria-disabled={!reference.result} onClick={() => {
                      if (reference.result) request(reference.request, false);
                    }} className="min-h-11 aria-disabled:opacity-50 md:fine-hover:min-h-8">새로 고침</Button>
                  </div>
                ) : null}
              </PaneHeader>
              <div className="pane-reference-content">
                <div className="min-w-0" aria-busy={!reference.result}>
                  {reference.request.kind === "list" ? (
                    <NoteReferencePicker page={reference.page} pending={!reference.result}
                      onChoose={(noteId) => request({ kind: "read", noteId })}
                      onMore={() => request({ kind: "list", cursor: reference.page?.next ?? null }, false)}
                    />
                  ) : snapshot ? <NoteReferencePane key={snapshot.id} snapshot={snapshot} /> : null}
                </div>
                {!reference.result ? <p role="status" className="mt-2 text-ui text-muted-foreground">지난 노트를 불러오는 중입니다.</p> : null}
                {failure === "error" || failure === "denied" || failure === "duplicate" ? (
                  <div className="grid justify-items-start gap-2 pt-2">
                    <ErrorText role="status">{failure === "error" ? "지난 노트를 불러오지 못했습니다." : failure === "duplicate" ? "지금 편집 중인 노트입니다." : "이 노트를 열 수 없습니다. 노트 상태와 학생 범위를 확인해 주세요."}</ErrorText>
                    {failure === "error" ? <Button type="button" variant="outline" size="sm" onClick={() => request(reference.request)}>다시 시도</Button> : null}
                  </div>
                ) : null}
              </div>
            </section>
          ) : null}
        </div>
      </div>
    </PaneControlsContext.Provider>
  );
}
