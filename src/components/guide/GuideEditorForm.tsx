"use client";

/**
 * 공용 가이드 페이지 편집 form(관리자). 노트 편집과 같은 실시간 공동 편집을 쓴다:
 * 같은 페이지를 연 기기들이 `guide:<id>` room에서 바로 합쳐지고, 저장 담당 한 탭이 자동 저장한다.
 * 선택창 없이 version 충돌은 최신 version으로 다시 저장하고, 저장·업로드 중 이탈을 막는다.
 * 본문 이미지는 가이드 이미지 저장소로 올리고, 블록 data-block-id(질문 위치)를 편집 중에도 보존한다.
 */
import { DocumentEditorPending, documentEditorHeight } from "@/components/editor/DocumentEditorLayout";
import { useDocumentTitleHeight } from "@/components/notes/useDocumentTitleHeight";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { usePaneLeaveCheck } from "@/components/app-shell/panes/pane-guards";
import { useWorkDraftBudget } from "@/components/app-shell/tabs/note-mount-budget";
import { useTabLocation } from "@/components/app-shell/tabs/tab-location";
import dynamic from "next/dynamic";
import Link from "@/components/ui/app-link";
import { GuideEditNotice } from "@/components/notes/DocumentLayout";
import { Eye } from "lucide-react";
import { MobileTopBar } from "@/components/app-shell/AppSidebar";
import { AutosaveStatus } from "@/components/editor/AutosaveStatus";
import { CollabPresence } from "@/components/editor/CollabPresence";
import { createFullEditorExtensions } from "@/components/editor/full-editor-extensions";
import {
  NOTE_TITLE_FIELD_CLASS,
  NOTE_TOPBAR_BUTTON,
  NoteBreadcrumb,
  NoteDocumentBody,
  NoteDocumentStrip,
} from "@/components/notes/NoteDocumentChrome";
import { Button, buttonClassName } from "@/components/ui/button";
import { getGuidePage, type UpdateGuidePageState } from "@/lib/actions/guide";
import { COLLAB_EPOCH_FIELD } from "@/lib/collab/protocol";
import { useDocumentSaveShortcut } from "@/lib/hooks/useDocumentSaveShortcut";
import { GUIDE_BASE_REVISION_FIELD, GUIDE_TITLE_MAX_LENGTH, guidePagePath } from "@/lib/guide-content";
import { formatCollabDocKey } from "@/lib/collab/doc-key";
import { collabDocHtml } from "@/lib/collab/client/doc-html";
import { describeCollabStatus, isCollabEditorPending } from "@/lib/collab/client/collab-status";
import { COLLAB_META } from "@/lib/collab/client/seed";
import { useCollabAutosave, type CollabSaveResult } from "@/lib/collab/client/useCollabAutosave";
import { useCollabDocument } from "@/lib/collab/client/useCollabDocument";
import { useCollabHeadVersion } from "@/lib/collab/client/useCollabHeadVersion";
import { useCollabLeaveGuard } from "@/lib/collab/client/useCollabLeaveGuard";
import { useCollabMetaField } from "@/lib/collab/client/useCollabMetaField";
import { GUIDE_IMAGE_UPLOADER } from "./guide-image-uploader";
import { CollabNotices } from "@/components/editor/CollabNotices";
import { CollabEditorPending } from "@/components/editor/CollabEditorPending";

const FullEditor = dynamic(
  () => import("@/components/editor/FullEditor").then((module) => ({ default: module.FullEditor })),
  { ssr: false, loading: () => <DocumentEditorPending><CollabEditorPending variant="page" /></DocumentEditorPending> },
);

/** 저장 스냅샷. lifecycle은 본문·제목과 같은 동기 구간에서 읽은 room 세대다(되돌리기 전 본문을 새 세대로 보내지 않게). */
type GuideSnapshot = { title: string; contentHtml: string; lifecycle: number | null };

type GuideEditorFormProps = {
  page: { id: string; title: string; contentHtml: string; version: number };
  actorId: string;
  action: (previous: UpdateGuidePageState, formData: FormData) => Promise<UpdateGuidePageState>;
};

/** 서버는 제목 공백을 한 칸으로 줄인다. */
function normalizeTitle(value: string): string {
  return value.replace(/\s+/gu, " ").trim();
}

export function GuideEditorForm({ page, actorId, action }: GuideEditorFormProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const roomKey = formatCollabDocKey({ kind: "guide", id: page.id });
  const tab = useTabLocation();
  const foreground = tab?.visible ?? tab?.active ?? true;
  const foregroundRef = useRef(foreground);
  const [workDocument] = useState<true | undefined>(() => tab?.documentEditing ? true : undefined);
  const parkRef = useRef<() => Promise<boolean>>(async () => false);
  const park = useCallback(() => parkRef.current(), []);
  const budget = useWorkDraftBudget(tab ? roomKey : null, foreground, park);
  const admitted = budget.admission === "mounted";
  const request = useMemo(() => admitted ? { key: roomKey, workDocument } : null, [admitted, roomKey, workDocument]);
  const extensionsRef = useRef<ReturnType<typeof createFullEditorExtensions> | null>(null);
  const getExtensions = useCallback(() => {
    extensionsRef.current ??= createFullEditorExtensions({ preserveBlockIds: true });
    return extensionsRef.current;
  }, []);
  const collab = useCollabDocument({
    offlineWritable: true,
    editLocalCopy: true,
    foreground,
    ownerId: actorId,
    request,
    storageKey: admitted ? roomKey : null,
    user: { name: "", colorIndex: 0 },
    extensions: getExtensions,
    // 연결돼 있으면 서버의 최신 페이지로 시드한다(못 읽으면 화면이 받은 페이지).
    getSeed: async (_reason, { online }) => {
      // 연결돼 있으면 lifecycle 표지(0040)와 함께 읽어, room 세대와 다른 옛 head로 시드하지 않는다.
      const latest = online ? await getGuidePage(page.id).catch(() => null) : null;
      if (latest) {
        return { key: roomKey, version: latest.version, lifecycle: latest.collabLifecycle, html: latest.contentHtml, fields: { title: latest.title } };
      }
      return { key: roomKey, version: page.version, html: page.contentHtml, fields: { title: page.title } };
    },
  });
  const { doc, provider } = collab;
  useLayoutEffect(() => { foregroundRef.current = foreground; }, [foreground]);
  const readLifecycle = collab.readLifecycle;
  const [title, setTitle] = useCollabMetaField(doc, "title", page.title);
  const rename = tab?.rename;
  useEffect(() => { rename?.(`${normalizeTitle(title) || page.title} · 편집`); }, [page.title, rename, title]);
  const head = useCollabHeadVersion(doc, page.version);
  const [isEditorUploading, setIsEditorUploading] = useState(false);

  const readSnapshot = useCallback((): GuideSnapshot | null => {
    if (!doc || doc.isDestroyed) return null;
    const rawTitle = doc.getMap(COLLAB_META).get("title");
    const currentTitle = normalizeTitle(typeof rawTitle === "string" ? rawTitle : "");
    if (!currentTitle) return null;
    return { title: currentTitle, contentHtml: collabDocHtml(doc, getExtensions()), lifecycle: readLifecycle() };
  }, [doc, getExtensions, readLifecycle]);

  const save = useCallback(
    async (snapshot: GuideSnapshot): Promise<CollabSaveResult> => {
      // 이 저장의 room 세대는 스냅샷과 같이 읽은 값이다(되돌리기 전 본문을 새 세대로 보내지 않게).
      const epoch = snapshot.lifecycle;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const formData = new FormData();
        formData.set("title", snapshot.title);
        formData.set("contentHtml", snapshot.contentHtml);
        formData.set(GUIDE_BASE_REVISION_FIELD, String(head.current()));
        if (typeof epoch === "number") formData.set(COLLAB_EPOCH_FIELD, String(epoch));
        const state = await action({}, formData);
        if (state.success) {
          head.publish(state.page?.version ?? state.currentRevision ?? head.current());
          return { ok: true };
        }
        // room 내용이 이미 합쳐진 결과다. 선택창 없이 최신 version으로 한 번 더 저장한다.
        const latest = state.conflictPage?.version ?? state.currentRevision;
        // room이 비워진 뒤의 옛 저장(collabStale)은 다시 보내지 않는다.
        if (state.collabStale || state.conflictKind !== "VERSION_CONFLICT" || attempt > 0 || typeof latest !== "number") {
          return { ok: false, error: state.error ?? "저장하지 못했습니다. 입력 내용은 이 기기와 실시간 문서에 남아 있습니다." };
        }
        head.adopt(latest);
      }
      return { ok: false, error: "저장하지 못했습니다." };
    },
    [action, head],
  );

  const locked = collab.status === "denied" || collab.status === "trashed";
  const titleEditable = collab.ready && !locked && (collab.mode === "write" || collab.localEditable ||
    (collab.mode === null && collab.status === "offline" && !provider?.everConnected));
  const writable = collab.mode === "write" && collab.ready && (collab.status === "connected" || collab.status === "solo");
  const autosave = useCollabAutosave({
    doc,
    // 되돌리기·제자리 합치기가 끝날 때까지 자동 저장만 미룬다(입력은 계속 받는다).
    enabled: writable && !isEditorUploading && !collab.rebasing,
    isSaver: collab.isSaver,
    readSnapshot,
    save,
    // 저장한 지점을 room에 알려, 되돌리기가 "저장되지 않은 입력"을 정확히 판단하게 한다.
    onSaved: (stateVector) => provider?.reportSaved(stateVector),
    onAccepted: (stateVector) => provider?.reportSavedUpto(stateVector),
  });
  const { flushPending } = autosave;
  useEffect(() => {
    if (!foreground) flushPending();
    provider?.setForeground(foreground);
  }, [flushPending, foreground, provider]);
  const blocked = () => isEditorUploading || collab.rebasing || collab.hasUnsentChanges() ||
    autosave.hasPendingSave() || autosave.hasFailedSave() ||
    (collab.ready && (!normalizeTitle(title) || autosave.hasPendingSnapshot()));
  const saveBeforeLeave = async () => {
    if (!blocked()) return true;
    if (!provider || !collab.ready || isEditorUploading || collab.rebasing || locked) return false;
    if (!foregroundRef.current) provider.setForeground(true);
    else if (provider.isPaused) provider.reconnect();
    try {
      return await provider.awaitWritable() && await provider.awaitAcked() &&
        !provider.isStaging && provider.mode === "write" && await autosave.flushForLeave() && await provider.awaitAcked() && !blocked();
    } finally {
      provider.setForeground(foregroundRef.current);
    }
  };
  useLayoutEffect(() => { parkRef.current = saveBeforeLeave; });
  useCollabLeaveGuard(() => !tab && blocked());
  usePaneLeaveCheck(tab ? {
    kind: "draft", label: title.trim() || "가이드 편집", blocked, save: saveBeforeLeave,
    flush: autosave.flushPending,
    mayPreserveDraft: () => Boolean(doc && !isEditorUploading && !collab.rebasing),
    preserveDraft: collab.preserveLocalDocument,
  } : undefined);
  const handleSaveShortcut = useDocumentSaveShortcut({ disabled: !writable || !foreground, onSave: () => void autosave.flush() });

  useDocumentTitleHeight(titleRef, title);

  const statusView = describeCollabStatus({
    connection: collab.status,
    mode: collab.mode,
    isSaver: collab.isSaver,
    autosave: autosave.status,
    autosaveError: autosave.error,
    syncing: collab.syncing,
    savedAt: autosave.savedAt,
    blockedMessage: "제목을 입력하면 자동으로 저장됩니다.",
  });
  const solo = collab.status === "solo";
  const collaboration = useMemo(
    () => (doc ? { doc, awareness: solo ? null : provider?.awareness ?? null, user: collab.user } : undefined),
    [doc, provider, solo, collab.user],
  );
  const statusBar = (
    <span className="mr-1 inline-flex min-w-0 items-center gap-3">
      <CollabPresence awareness={solo ? null : provider?.awareness} />
      <AutosaveStatus
        variant="bar"
        status={statusView.kind}
        message={statusView.message}
        label={statusView.message}
        shortMessage={statusView.shortMessage}
      />
    </span>
  );
  const viewHref = guidePagePath(page.id);
  const currentTitle = normalizeTitle(title) || "제목 없음";

  if (!admitted) return foreground ? (
    <div className="grid justify-items-start gap-2 bg-panel p-4">
      <p role="status">{budget.admission === "blocked" ? "열어 둔 문서의 저장을 확인한 뒤 다시 열어 주세요." : "가이드 편집을 준비하는 중입니다."}</p>
      {budget.admission === "blocked" ? <Button type="button" size="sm" onClick={budget.retry}>다시 열기</Button> : null}
    </div>
  ) : null;

  return (
    <form
      ref={formRef}
      aria-busy={!collab.ready || autosave.status === "saving"}
      data-collab-status={collab.status}
      data-collab-saver={collab.isSaver ? "true" : "false"}
      onKeyDownCapture={handleSaveShortcut}
      onSubmit={(event) => {
        event.preventDefault();
        void autosave.flush();
      }}
    >
      <MobileTopBar
        hideTitle
        back={{ href: viewHref, label: "가이드로 돌아가기" }}
        actions={
          <>
            {statusBar}
            <Link href={viewHref} aria-label="읽기 화면으로" className={NOTE_TOPBAR_BUTTON}>
              <Eye className="size-[18px]" strokeWidth={1.6} aria-hidden="true" />
            </Link>
          </>
        }
      />
      <NoteDocumentStrip start={<NoteBreadcrumb parent={{ href: viewHref, label: "가이드" }} current={currentTitle} />}>
        {statusBar}
        <Link href={viewHref} className={buttonClassName({ variant: "ghost" })}>
          <Eye className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
          읽기 화면
        </Link>
      </NoteDocumentStrip>
      <NoteDocumentBody>
        <h1 className="sr-only">가이드 편집</h1>
        <textarea
          ref={titleRef}
          name="title"
          aria-label="제목"
          value={title}
          rows={1}
          onChange={(event) => setTitle(event.target.value.replace(/\n/gu, " "))}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            formRef.current?.querySelector<HTMLElement>('[contenteditable="true"]')?.focus();
          }}
          required
          maxLength={GUIDE_TITLE_MAX_LENGTH}
          placeholder="제목 없음"
          disabled={!titleEditable}
          className={NOTE_TITLE_FIELD_CLASS}
        />
        <GuideEditNotice />
        {statusView.kind === "error" ? (
          <AutosaveStatus status="error" message={statusView.message} onRetry={autosave.retry} />
        ) : null}
        <CollabNotices collab={collab} />
        {!isCollabEditorPending(collab) && collaboration ? (
          <FullEditor
            collaboration={collaboration}
            disabled={(collab.mode !== "write" && !collab.localEditable) || locked}
            onUploadingChange={setIsEditorUploading}
            imageUploader={GUIDE_IMAGE_UPLOADER}
            preserveBlockIds
            placeholder="가이드 내용을 작성하세요... (/ 로 블록 삽입)"
            minHeight={documentEditorHeight()}
            pendingView={<DocumentEditorPending />}
            ariaLabel="가이드 내용"
            variant="page"
            saveShortcutLabel={writable ? "바로 저장" : undefined}
          />
        ) : (
          <DocumentEditorPending><CollabEditorPending collab={collab} variant="page" label="가이드를 불러오는 중…" /></DocumentEditorPending>
        )}
      </NoteDocumentBody>
    </form>
  );
}
