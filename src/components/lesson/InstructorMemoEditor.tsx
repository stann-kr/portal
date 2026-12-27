"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import dynamic from "next/dynamic";
import { History } from "lucide-react";
import { DraftStatus } from "@/components/editor/DraftStatus";
import { AutosaveStatus, type AutosaveStatusKind } from "@/components/editor/AutosaveStatus";
import { RichTextContent } from "@/components/editor/RichTextContent";
import type { EditorImageUploader } from "@/components/editor/useEditorImageUpload";
import { Button } from "@/components/ui/button";
import {
  getInstructorMemo,
  getInstructorMemoRevisions,
  saveInstructorMemoAction,
  type InstructorMemoRevisionItem,
  type InstructorMemoScope,
  type InstructorMemoSnapshot,
} from "@/lib/actions/instructorMemos";
import { assertFormDraftSourceOwnerMayPersist, createDocumentDraftKey, createImmutableFormDraftRecoveryKey, serializeFormDraft } from "@/lib/form-draft";
import { useTabLocation } from "@/components/app-shell/tabs/tab-location";
import { useBusyNavigationGuard } from "@/lib/hooks/useBusyNavigationGuard";
import { useDocumentAutosave } from "@/lib/hooks/useDocumentAutosave";
import { useFormDraft } from "@/lib/hooks/useFormDraft";
import { formatKst } from "@/lib/kst-format";
import { memoScopeKey, previewMemoInput, publishMemoEditorState, useMemoEditorOwner } from "./MemoEditorOwner";
import { usePaneLeaveCheck } from "@/components/app-shell/panes/pane-guards";
import { isRichTextEmpty } from "@/lib/rich-text";

const FullEditor = dynamic(
  () => import("@/components/editor/FullEditor").then((module) => ({ default: module.FullEditor })),
  { ssr: false },
);

/** 메모는 학생 자료와 섞이지 않게 이미지를 받지 않는다(이미지 정리 규칙이 노트 기준이다). */
const MEMO_IMAGE_UPLOADER: EditorImageUploader = {
  upload: async () => {
    throw new Error("수업 메모에는 이미지를 넣을 수 없습니다.");
  },
  abandon: () => {},
};

const SAVED_TIME: Intl.DateTimeFormatOptions = { timeZone: "Asia/Seoul", hour: "numeric", minute: "2-digit" };
const REVISION_TIME: Intl.DateTimeFormatOptions = {
  timeZone: "Asia/Seoul",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
};

type MemoDraft = { html: string; baseVersion: number; forceNewRevision?: true };

function sameContent(left: string, right: string): boolean {
  return left === right || (isRichTextEmpty(left) && isRichTextEmpty(right));
}

export type MemoEditorActivity = "idle" | "saving" | "conflict" | "error";

export type MemoEditorControl = {
  flush: () => { dirty: boolean; blocked: boolean };
  save: () => Promise<boolean>;
  snapshot: () => InstructorMemoSnapshot;
  apply: (snapshot: InstructorMemoSnapshot, notifyPeers?: boolean) => void;
};

type MemoEditorProps = {
  scope: InstructorMemoScope;
  initial: InstructorMemoSnapshot;
  actorId: string;
  label: string;
  placeholder: string;
  visible?: boolean;
  minHeight?: string;
  onSaved?: (memo: InstructorMemoSnapshot) => void;
  controlRef?: RefObject<MemoEditorControl | null>;
  paused?: boolean;
  background?: boolean;
  insertEnabled?: boolean;
  reveal?: () => void;
  beforeRevealPeer?: () => void;
  onActivity?: (activity: MemoEditorActivity) => void;
  onReady?: (ready: boolean) => void;
};

export function InstructorMemoEditor(props: MemoEditorProps) {
  const root = useRef<HTMLDivElement>(null);
  const tab = useTabLocation();
  const ownerKey = JSON.stringify([props.actorId, memoScopeKey(props.scope)]);
  const { state, ownsEditor } = useMemoEditorOwner(ownerKey, root, () => {
    if (tab && !tab.active) tab.activate?.();
    props.reveal?.();
  });
  const initial = state.saved && state.saved.version >= props.initial.version ? state.saved : props.initial;
  return (
    <div ref={root} tabIndex={-1} data-private-memo-editor="" data-memo-scope={memoScopeKey(props.scope)} data-memo-label={props.label}>
      {ownsEditor ? (
        <OwnedMemoEditor key={ownerKey} {...props} initial={initial} ownerKey={ownerKey} />
      ) : state.owner ? (
        <div className="flex flex-col gap-2 bg-row p-3">
          <RichTextContent html={state.html ?? initial.contentHtml} />
          {state.status ? <AutosaveStatus status={state.status} /> : null}
          <Button type="button" variant="ghost" onClick={() => {
            const owner = state.owner;
            props.beforeRevealPeer?.();
            owner?.reveal?.();
            requestAnimationFrame(() => {
              const element = owner?.element();
              if (element) {
                element.focus({ preventScroll: true });
                element.scrollIntoView({ block: "nearest" });
              }
            });
          }}>편집 중인 곳으로</Button>
        </div>
      ) : null}
    </div>
  );
}

function OwnedMemoEditor({
  scope, initial, actorId, label, placeholder, visible = true, minHeight = "200px",
  onSaved, onActivity, onReady, controlRef, paused = false, background = false, insertEnabled = true, ownerKey,
}: MemoEditorProps & { ownerKey: string }) {
  const [editorMounted, setEditorMounted] = useState(visible);
  // 접거나 탭을 바꿔도 첫 입력 이후의 선택·실행 취소 기록과 저장 대기는 계속 유지한다.
  if (visible && !editorMounted) setEditorMounted(true);
  const [server, setServer] = useState(initial);
  const [html, setHtml] = useState(initial.contentHtml);
  // 서버 정화가 편집기의 HTML 표현만 바꿀 수 있다. 이 편집기에서 받아들인 원문을
  // 저장 기준으로 삼아 같은 내용을 매 자동 저장마다 다시 보내지 않는다.
  const [acceptedHtml, setAcceptedHtml] = useState(initial.contentHtml);
  const acceptedHtmlRef = useRef(acceptedHtml);
  const acceptContent = useCallback((value: string) => {
    acceptedHtmlRef.current = value;
    setAcceptedHtml(value);
  }, []);
  const [contentVersion, setContentVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<InstructorMemoSnapshot | null>(null);
  const [staleDraft, setStaleDraft] = useState<MemoDraft | null>(null);
  const [revisions, setRevisions] = useState<InstructorMemoRevisionItem[] | null>(null);
  const [revisionsOpen, setRevisionsOpen] = useState(false);
  const [preview, setPreview] = useState<InstructorMemoRevisionItem | null>(null);
  const htmlRef = useRef(html);
  const readLatest = useRef<(() => string) | null>(null);
  const pendingSave = useRef<Promise<boolean> | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const serverRef = useRef(server);
  const separateRevision = useRef(false);
  const memoDraft = useCallback((html: string): MemoDraft => ({
    html, baseVersion: serverRef.current.version, ...(separateRevision.current ? { forceNewRevision: true } : {}),
  }), []);

  const replaceContent = useCallback((next: string) => {
    setHtml(next);
    htmlRef.current = next;
    readLatest.current = null;
    setContentVersion((version) => version + 1);
  }, []);

  const captureLatestRef = useRef<() => void>(() => {});
  const draftKey = createDocumentDraftKey("instructor-memo", actorId, memoScopeKey(scope));
  const draft = useFormDraft<MemoDraft>(
    draftKey,
    (saved) => {
      if (typeof saved.html !== "string" || typeof saved.baseVersion !== "number") return;
      const current = serverRef.current;
      separateRevision.current = saved.forceNewRevision === true;
      if (sameContent(saved.html, current.contentHtml)) {
        replaceContent(current.contentHtml);
        return;
      }
      // 이 기기에서 저장하지 못한 입력이 서버의 같은 판 위에 있으면 이어서 쓴다.
      if (saved.baseVersion === current.version) replaceContent(saved.html);
      else setStaleDraft(saved);
    },
    { beforeExitFlush: () => captureLatestRef.current() },
  );

  const dirty = !sameContent(html, acceptedHtml);

  const handleChange = useCallback((next: string) => {
    setHtml(next);
    htmlRef.current = next;
    setError(null);
    if (sameContent(next, acceptedHtmlRef.current)) draft.clear({ reason: "empty" });
    else draft.save(memoDraft(next));
  }, [draft, memoDraft]);

  const captureLatest = useCallback(() => {
    const latest = readLatest.current?.() ?? htmlRef.current;
    if (latest !== htmlRef.current) handleChange(latest);
    return latest;
  }, [handleChange]);
  useLayoutEffect(() => { captureLatestRef.current = captureLatest; }, [captureLatest]);

  const preserveDraft = useCallback(() => {
    captureLatest();
    return draft.flush();
  }, [captureLatest, draft]);

  const flush = useCallback(() => {
    const latest = captureLatest();
    draft.flush();
    return {
      dirty: !sameContent(latest, acceptedHtmlRef.current),
      blocked: Boolean(pendingSave.current || conflict || staleDraft || error),
    };
  }, [captureLatest, draft, conflict, staleDraft, error]);

  const save = useCallback((): Promise<boolean> => {
    if (pendingSave.current) return pendingSave.current;
    if (paused || conflict || staleDraft || !draft.canSubmit) return Promise.resolve(false);
    flush();
    const sent = htmlRef.current;
    const submitted = memoDraft(sent);
    if (sameContent(sent, acceptedHtmlRef.current)) return Promise.resolve(true);
    setSaving(true);
    setError(null);
    const operation = (async () => {
      try {
        const result = await saveInstructorMemoAction(scope, {
          contentHtml: sent, baseVersion: submitted.baseVersion,
          ...(submitted.forceNewRevision ? { forceNewRevision: true } : {}),
        });
        if (!result.ok) {
          if (result.conflict) setConflict(result.conflict);
          else setError(result.error);
          return false;
        }
        const latest = readLatest.current?.() ?? htmlRef.current;
        separateRevision.current = false;
        acceptContent(sent);
        serverRef.current = result.memo;
        setServer(result.memo);
        publishMemoEditorState(ownerKey, { saved: result.memo });
        channelRef.current?.postMessage(memoScopeKey(scope));
        onSaved?.(result.memo);
        if (sameContent(latest, sent)) {
          if (htmlRef.current !== latest) {
            htmlRef.current = latest;
            setHtml(latest);
          }
          draft.clear({ reason: "submitted", submittedData: submitted });
        } else {
          htmlRef.current = latest;
          setHtml(latest);
          draft.save({ html: latest, baseVersion: result.memo.version });
          draft.flush();
        }
        setRevisions(null);
        return true;
      } catch {
        setError("메모를 저장하지 못했습니다. 입력은 이 기기에 남아 있습니다.");
        return false;
      } finally {
        pendingSave.current = null;
        setSaving(false);
      }
    })();
    pendingSave.current = operation;
    return operation;
  }, [acceptContent, draft, flush, memoDraft, onSaved, ownerKey, scope, paused, conflict, staleDraft]);

  const scopeKey = memoScopeKey(scope);
  const apply = useCallback((next: InstructorMemoSnapshot, notifyPeers = false) => {
    if (next.version <= serverRef.current.version) return;
    serverRef.current = next;
    setServer(next);
    acceptContent(next.contentHtml);
    replaceContent(next.contentHtml);
    setRevisions(null);
    publishMemoEditorState(ownerKey, { saved: next });
    if (notifyPeers) channelRef.current?.postMessage(scopeKey);
  }, [acceptContent, ownerKey, replaceContent, scopeKey]);

  useLayoutEffect(() => {
    if (!controlRef) return;
    controlRef.current = { flush, save, snapshot: () => serverRef.current, apply };
    return () => { controlRef.current = null; };
  }, [controlRef, flush, save, apply]);

  useEffect(() => {
    onReady?.(draft.loaded && draft.canSubmit);
    return () => onReady?.(false);
  }, [draft.canSubmit, draft.loaded, onReady]);

  const activity: MemoEditorActivity = saving ? "saving" : conflict || staleDraft ? "conflict" : error ? "error" : "idle";
  useEffect(() => { onActivity?.(activity); }, [activity, onActivity]);
  useEffect(() => () => onActivity?.("idle"), [onActivity]);

  const flushRef = useRef(flush);
  useLayoutEffect(() => { flushRef.current = flush; }, [flush]);
  useLayoutEffect(() => {
    return () => { flushRef.current(); };
  }, []);

  useEffect(() => {
    publishMemoEditorState(ownerKey, { html });
  }, [ownerKey, html]);

  const tab = useTabLocation();
  const foreground = (tab?.active ?? true) && !background;
  const latestInput = useRef({ scope, foreground, paused, draftLoaded: draft.loaded, staleDraft, conflict, onSaved });
  useLayoutEffect(() => {
    latestInput.current = { scope, foreground, paused, draftLoaded: draft.loaded, staleDraft, conflict, onSaved };
  });

  const paneRechecksOnFocus = scope.kind === "date" && Boolean(scope.paneNoteContext);
  useEffect(() => {
    const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(`instructor-memo:${actorId}`);
    channelRef.current = channel;
    let active = true;
    const isClean = () => {
      const input = latestInput.current;
      return input.foreground && input.draftLoaded && !input.paused && !input.staleDraft && !input.conflict && !pendingSave.current &&
        sameContent(readLatest.current?.() ?? htmlRef.current, acceptedHtmlRef.current);
    };
    const refresh = async () => {
      if (!isClean()) return;
      const input = latestInput.current;
      const next = await getInstructorMemo(input.scope).catch(() => null);
      if (!active || !next || JSON.stringify(input.scope) !== JSON.stringify(latestInput.current.scope) ||
          next.version <= serverRef.current.version || !isClean()) return;
      serverRef.current = next;
      setServer(next);
      acceptContent(next.contentHtml);
      replaceContent(next.contentHtml);
      publishMemoEditorState(ownerKey, { saved: next });
      latestInput.current.onSaved?.(next);
    };
    const onMessage = (event: MessageEvent) => {
      if (event.data === memoScopeKey(latestInput.current.scope)) void refresh();
    };
    channel?.addEventListener("message", onMessage);
    if (!paneRechecksOnFocus) window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
      channel?.close();
      channelRef.current = null;
    };
  }, [acceptContent, actorId, ownerKey, paneRechecksOnFocus, replaceContent]);

  useEffect(() => {
    if (initial.version <= serverRef.current.version || pendingSave.current || !draft.loaded || staleDraft || conflict ||
        !sameContent(readLatest.current?.() ?? htmlRef.current, acceptedHtmlRef.current)) return;
    serverRef.current = initial;
    setServer(initial);
    acceptContent(initial.contentHtml);
    replaceContent(initial.contentHtml);
  }, [acceptContent, initial, draft.loaded, staleDraft, conflict, replaceContent]);

  useDocumentAutosave({
    enabled: draft.loaded && draft.canSubmit && !saving && !conflict && !staleDraft && !error && !paused,
    dirty,
    changeKey: html,
    onSave: () => void save(),
  });
  const scoped = usePaneLeaveCheck({
    label, draftKey,
    blocked: () => Boolean(pendingSave.current || conflict || staleDraft || error ||
      !sameContent(readLatest.current?.() ?? htmlRef.current, acceptedHtmlRef.current)),
    flush,
    save,
    preserveDraft,
  });
  useBusyNavigationGuard(saving, scoped);

  const restoreAsNewRevision = (next: string) => {
    separateRevision.current = true;
    if (next !== htmlRef.current) replaceContent(next);
    draft.save(memoDraft(next));
    draft.flush();
    setStaleDraft(null);
    setError(null);
  };
  const keepMine = () => {
    if (!conflict) return;
    const mine = captureLatest();
    setServer(conflict);
    serverRef.current = conflict;
    acceptContent(conflict.contentHtml);
    setRevisions(null);
    setRevisionsOpen(false);
    restoreAsNewRevision(mine);
    setConflict(null);
  };
  const takeTheirs = () => {
    if (!conflict) return;
    // discard는 활성 사본도 지운다. 별도 키에 마지막 입력을 보관한 뒤에만 전환한다.
    try {
      const raw = serializeFormDraft(memoDraft(captureLatest()));
      const backup = createImmutableFormDraftRecoveryKey(draftKey, crypto.randomUUID(), raw);
      assertFormDraftSourceOwnerMayPersist(window.localStorage, draftKey);
      window.localStorage.setItem(backup, raw);
    } catch {
      setError("이 기기에 메모를 보관하지 못했습니다. 저장 공간을 확인해 주세요.");
      return;
    }
    separateRevision.current = false;
    setError(null);
    setServer(conflict);
    serverRef.current = conflict;
    acceptContent(conflict.contentHtml);
    setRevisions(null);
    setRevisionsOpen(false);
    replaceContent(conflict.contentHtml);
    publishMemoEditorState(ownerKey, { saved: conflict });
    onSaved?.(conflict);
    draft.clear({ reason: "discard" });
    setConflict(null);
  };

  const openRevisions = async () => {
    const next = !revisionsOpen;
    setRevisionsOpen(next);
    setPreview(null);
    if (next && revisions === null) {
      try {
        setRevisions(await getInstructorMemoRevisions(scope));
      } catch {
        setRevisions([]);
      }
    }
  };

  const status: AutosaveStatusKind = error || conflict ? "error" : saving ? "saving" : dirty ? "pending" : "saved";
  useEffect(() => {
    publishMemoEditorState(ownerKey, { status });
  }, [ownerKey, status]);
  const statusLabel = !dirty && !saving && server.updatedAt
    ? `저장됨 · ${formatKst(server.updatedAt, SAVED_TIME)}`
    : undefined;

  return (
    <div className="flex flex-col gap-2" onKeyDownCapture={(event) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "s") return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.nativeEvent.isComposing && !event.repeat) void save();
    }}>
      {staleDraft ? (
        <div role="alert" className="flex flex-col gap-2 bg-warning-muted p-3 text-ui">
          <p>이 기기에 저장하지 못한 메모가 있습니다. 그 사이 다른 기기에서 메모가 바뀌었습니다.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => restoreAsNewRevision(staleDraft.html)}>
              이 기기 메모로 바꾸기
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => { draft.clear({ reason: "discard" }); setStaleDraft(null); }}>
              버리기
            </Button>
          </div>
        </div>
      ) : null}
      {conflict ? (
        <div role="alert" className="flex flex-col gap-2 bg-warning-muted p-3 text-ui">
          <p>다른 기기에서 먼저 저장한 메모가 있습니다. 지금 내용을 남기면 다른 기기 메모가 이력에 남습니다. 다른 기기 내용을 불러오면 지금 메모를 이 기기에 보관합니다.</p>
          {error ? <p>{error}</p> : null}
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={keepMine}>지금 화면 내용 남기기</Button>
            <Button type="button" size="sm" variant="ghost" onClick={takeTheirs}>다른 기기 내용 불러오기</Button>
          </div>
        </div>
      ) : null}
      <div data-lesson-target={visible && insertEnabled && !paused && !staleDraft && !conflict && !error ? "memo" : undefined}>
        {editorMounted ? (
          <FullEditor
            initialContent={html}
            contentVersion={contentVersion}
            onChange={handleChange}
            onDirty={(reader) => {
              readLatest.current = reader;
              previewMemoInput(ownerKey, reader);
            }}
            placeholder={placeholder}
            minHeight={minHeight}
            ariaLabel={label}
            variant="boxed"
            toolbar="none"
            imageUploader={MEMO_IMAGE_UPLOADER}
            disabled={!draft.loaded || !draft.canSubmit || paused || Boolean(staleDraft)}
          />
        ) : null}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <AutosaveStatus
          status={status}
          label={statusLabel}
          message={conflict ? "다른 기기 저장과 겹침" : error ?? undefined}
          onRetry={error && !paused && !conflict ? () => { void save(); } : undefined}
        />
        <Button type="button" size="sm" variant="ghost" onClick={openRevisions} aria-expanded={revisionsOpen}>
          <History className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
          이력
        </Button>
      </div>
      {draft.recoveries.length || draft.status === "error" || !draft.canSubmit ? (
        <DraftStatus {...draft} quiet disabled={paused || saving || Boolean(staleDraft || conflict) || !draft.canSubmit}
          onRestoreRecovery={(key) => { captureLatest(); draft.restoreRecovery(key); }}
          onDiscardRecovery={draft.discardRecovery} />
      ) : null}
      {revisionsOpen ? (
        <div className="flex flex-col gap-2 bg-panel p-3">
          {revisions === null ? (
            <p className="text-ui text-muted-foreground">이력을 불러오는 중…</p>
          ) : revisions.length === 0 ? (
            <p className="text-ui text-muted-foreground">아직 남은 이력이 없습니다.</p>
          ) : (
            <ul className="flex max-h-48 flex-col overflow-y-auto">
              {revisions.map((revision) => (
                <li key={revision.id}>
                  <button
                    type="button"
                    onClick={() => setPreview(revision)}
                    aria-pressed={preview?.id === revision.id}
                    className="flex min-h-9 w-full items-center touch:min-h-11 px-2 text-left text-ui tabular-nums not-aria-pressed:hover:bg-plate-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-foreground aria-pressed:text-background"
                  >
                    {formatKst(revision.savedAt, REVISION_TIME)}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {preview ? (
            <div className="flex flex-col gap-2 bg-background p-3">
              <RichTextContent html={preview.contentHtml} className="max-h-60 overflow-y-auto text-body leading-6" />
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={paused || saving || Boolean(staleDraft || conflict) || !draft.canSubmit}
                  onClick={() => {
                    restoreAsNewRevision(preview.contentHtml);
                    setPreview(null);
                    setRevisionsOpen(false);
                  }}
                >
                  이 내용으로 되돌리기
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
