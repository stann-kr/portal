"use client";

import { NoteMountBudgetContext, type NoteMountBudget } from "@/components/app-shell/tabs/note-mount-budget";
import { StudentViewWriteShape } from "@/components/student-view/StudentViewLock";
import { useStudentView } from "@/components/student-view/StudentViewContext";
import { useTabLocation } from "@/components/app-shell/tabs/tab-location";
import { useCallback, useContext, useEffect, useId, useInsertionEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { DocumentEditorPending, documentEditorHeight } from "@/components/editor/DocumentEditorLayout";
import { useDocumentTitleHeight } from "./useDocumentTitleHeight";
import { NoteFields } from "./DocumentLayout";
import { CalendarDays } from "lucide-react";
import { AutosaveStatus } from "@/components/editor/AutosaveStatus";
import { CollabPresence } from "@/components/editor/CollabPresence";
import { CollabNotices } from "@/components/editor/CollabNotices";
import { FullEditor } from "@/components/editor/FullEditor";
import { createFullEditorExtensions } from "@/components/editor/full-editor-extensions";
import { cn } from "@/lib/utils";
import {
  NOTE_TITLE_FIELD_CLASS,
} from "./NoteDocumentChrome";
import { isRichTextEmpty } from "@/lib/rich-text";
import { createFormDraftRecoveryPreview } from "@/lib/form-draft/recovery-preview";
import { getPrivateNoteCollabSeed, getPrivateNoteHead, type CreateNoteState, type UpdateNoteState } from "@/lib/actions/privateNotes";
import { useDocumentSaveShortcut } from "@/lib/hooks/useDocumentSaveShortcut";
import { CREATION_OPERATION_FIELD, createCreationOperationId, deriveCreationResourceId, parseCreationOperationId } from "@/lib/creation-operation";
import { COLLAB_EPOCH_FIELD } from "@/lib/collab/protocol";
import { PRIVATE_NOTE_BASE_REVISION_FIELD } from "@/lib/private-note-continuity";
import { resolveNoteCreateDefaultDate } from "@/lib/note-create-route";
import { formatCollabDocKey } from "@/lib/collab/doc-key";
import { collabDocHtml } from "@/lib/collab/client/doc-html";
import { describeCollabStatus, isCollabEditorPending } from "@/lib/collab/client/collab-status";
import { COLLAB_META } from "@/lib/collab/client/seed";
import { useCollabAutosave, type CollabSaveResult } from "@/lib/collab/client/useCollabAutosave";
import { useCollabDocument } from "@/lib/collab/client/useCollabDocument";
import { useCollabLeaveGuard } from "@/lib/collab/client/useCollabLeaveGuard";
import { useCollabMetaField } from "@/lib/collab/client/useCollabMetaField";
import type { CollabTokenRequest } from "@/lib/collab/client/provider";
import type { GuideQuotePickerTarget, GuideQuoteSpace } from "@/lib/actions/guideNoteQuote";
import { GUIDE_QUOTE_PARAM, peekGuideQuote, stripGuideQuoteParam, takeGuideQuote } from "@/lib/guide-note-quote-handoff";
import { NoteDateField } from "./NoteDateField";
import { CollabEditorPending } from "@/components/editor/CollabEditorPending";
import { NoteResourceOwners } from "@/components/app-shell/panes/resource-owners";
import { usePaneLeaveCheck } from "@/components/app-shell/panes/pane-guards";
import { Button } from "@/components/ui/button";

/**
 * 새 노트를 제자리에서 만드는 설정. 첫 자동 저장이 노트를 만들면 같은 편집기가 그대로 수정 모드로 바뀌고,
 * 주소만 `history.replaceState`로 문서 주소가 된다(페이지 이동·편집기 remount 없음).
 * 공동 편집 room은 처음부터 생성 id(`deriveCreationResourceId`)로 정해 생성 전후 같은 room을 쓴다.
 */
export type NoteCreateConfig = {
  studentId: string;
  groupId?: string | null;
  /** createPrivateNote.bind(null, studentId) */
  action: (previous: CreateNoteState, formData: FormData) => Promise<CreateNoteState>;
  /** 생성 뒤 같은 편집기가 이어서 쓰는 수정 action. */
  updateAction: (noteId: string, previous: UpdateNoteState, formData: FormData) => Promise<UpdateNoteState>;
  /** 캘린더 빠른 입력에서 넘어온 제목. */
  defaultTitle?: string;
  /** 캘린더에서 선택한 날짜. */
  defaultDate?: string;
  /** 생성 뒤 문서 주소에 붙일 돌아갈 화면. */
  returnTo: string;
};

type NoteEditorFormProps = {
  /** 기존 노트. 없으면 `create`로 새 노트를 만든다. */
  note?: {
    id: string;
    title: string;
    contentHtml: string;
    noteDate: Date | null;
    version?: number;
  };
  create?: NoteCreateConfig;
  actorId: string;
  /** 기존 노트의 수정 action(updatePrivateNote.bind). `note`가 있을 때 필요하다. */
  action?: (previous: UpdateNoteState, formData: FormData) => Promise<UpdateNoteState>;
  /** 새 노트를 만든 직후처럼 본문 끝에서 바로 이어 쓰게 한다. */
  focusBodyEnd?: boolean;
  /** 저장이 끝난 서버 값. 캘린더 패널처럼 바깥 목록이 제목·날짜를 맞출 때 쓴다. */
  onSaved?: (note: SavedNote) => void;
  onMemoDateChange?: (state: import("@/components/lesson/DatedMemoSlot").NoteMemoDateState) => void;
  /** 저장·이미지 업로드 중인지. 패널이 그동안 닫히지 않게 한다. */
  onBusyChange?: (busy: boolean) => void;
  /** 노트 문서 페이지 배치(NoteDoc·MobileNoteDoc·NoteNew 보드). 없으면 캘린더 패널 배치로 그린다. */
  document?: NoteDocumentLayout;
  /** 캘린더 상세 패널 배치(Calendar 보드 노트 패널). `document`가 없을 때만 쓴다. 없으면 지금 배치 그대로다. */
  panel?: NotePanelLayout;
  /** 새 노트: 만들기 전 "가이드 인용"이 기준으로 삼을 공간(지금 고른 저장 위치). 만든 뒤에는 노트 자체가 기준이다. */
  guideQuoteSpace?: GuideQuoteSpace | null;
};

/**
 * 캘린더 상세 패널 배치: 저장 상태를 패널 머리 왼쪽에 두고, 제목(24/32) 아래 날짜·작성자·수정 줄(88px 이름 칸)과
 * 구분선을 그린다. 작성자·수정 값이 없으면 그 줄을 생략한다. 저장 동작은 다른 배치와 같다.
 */
export type NotePanelLayout = {
  /** 저장 상태를 그릴 패널 머리 자리. null이면 본문 위에 그린다. */
  statusSlot: HTMLElement | null;
  authorName?: string | null;
  updatedLabel?: string | null;
  secondary?: boolean;
  hidden?: boolean; background?: boolean;
  /** 같은 노트가 다른 탭에 열려 있을 때 편집기 대신 보일 저장본. */
  savedPreview?: ReactNode;
};

/** 위쪽 막대가 받는 현재 문서 상태. `noteId`가 null이면 아직 만들지 않은 새 노트다. */
export type NoteDocumentBars = {
  status: ReactNode;
  title: string;
  noteId: string | null;
  version: number;
  /** 저장·업로드 중. 막대의 이동 링크를 잠글 때 쓴다. */
  busy: boolean;
};

/**
 * 문서 페이지는 위쪽 막대(넓은 화면 52px 줄·좁은 화면 셸 위쪽 막대)에 저장 상태를 두고, 제목 아래 속성 줄을 그린다.
 * 위쪽 막대 조작(변경 이력·더 보기)은 페이지가 `renderBars`로 정하고, 저장 상태와 현재 제목은 이 form이 넘긴다.
 */
export type NoteDocumentLayout = {
  authorName?: string | null;
  updatedLabel?: string | null;
  renderBars: (bars: NoteDocumentBars) => ReactNode;
  /** 제목 위 안내 줄(그룹 노트: "{그룹} 그룹 노트 · …도 보고 함께 고칠 수 있어요."). */
  header?: ReactNode;
  /** 날짜·작성자·수정 아래에 더하는 속성 줄(새 노트의 저장 위치 등). `noteId`가 null이면 아직 만들기 전이다. */
  renderExtraProperties?: (state: { noteId: string | null }) => ReactNode;
};

export type SavedNote = {
  id: string;
  version?: number;
  groupId?: string | null;
  title: string;
  contentHtml: string;
  noteDate: Date | null;
  /** 서버가 기록한 수정 시각. revalidate 없이 "수정" 줄을 맞출 때 쓴다. */
  updatedAt?: Date | null;
};

/** 저장 스냅샷: 본문·칸·lifecycle을 같은 동기 구간에서 읽은 묶음(재시도에서도 바꾸지 않는다). */
type NoteSnapshot = { title: string; noteDate: string; contentHtml: string; lifecycle: number | null };

/** 저장 담당이 바뀌어도 이어지도록 room에 남기는 마지막 서버 version. */
const META_HEAD_VERSION = "headVersion";

function buildFormData(snapshot: NoteSnapshot, operationId: string, baseRevision?: number): FormData {
  const formData = new FormData();
  if (typeof snapshot.lifecycle === "number") formData.set(COLLAB_EPOCH_FIELD, String(snapshot.lifecycle));
  formData.set("title", snapshot.title);
  formData.set("noteDate", snapshot.noteDate);
  formData.set("contentHtml", snapshot.contentHtml);
  formData.set(CREATION_OPERATION_FIELD, operationId);
  if (baseRevision !== undefined) formData.set(PRIVATE_NOTE_BASE_REVISION_FIELD, String(baseRevision));
  return formData;
}

const NEW_NOTE_OPERATION_PREFIX = "portal-new-note-operation:";

function newNoteOperationKey(actorId: string, studentId: string): string {
  return `${NEW_NOTE_OPERATION_PREFIX}${actorId}:${studentId}`;
}

function readOrCreateNewNoteOperationId(actorId: string, studentId: string): string {
  if (typeof window === "undefined") return createCreationOperationId();
  try {
    const key = newNoteOperationKey(actorId, studentId);
    const stored = parseCreationOperationId(window.sessionStorage.getItem(key));
    if (stored) return stored;
    const created = createCreationOperationId();
    window.sessionStorage.setItem(key, created);
    return created;
  } catch {
    return createCreationOperationId();
  }
}

function forgetNewNoteOperationId(actorId: string, studentId: string): void {
  try {
    window.sessionStorage.removeItem(newNoteOperationKey(actorId, studentId));
  } catch {
    // 저장소를 못 쓰면 다음 새 노트가 새 id를 만든다.
  }
}

function toDateInputValue(value: Date | null): string {
  return value ? new Date(value).toISOString().slice(0, 10) : "";
}

export function NoteEditorForm(props: NoteEditorFormProps) {
  if (useStudentView()) {
    return (
      <div className={props.document ? "mx-auto w-full max-w-3xl px-5 py-8" : undefined}>
        {props.document && !props.note ? <h1 className="sr-only">새 노트</h1> : null}
        <StudentViewWriteShape title="제목" body="본문을 입력하세요" saved={props.note} />
      </div>
    );
  }
  // 생성→수정 전환은 내부 state로만 일어나므로 이 key는 그동안 바뀌지 않는다(편집기 remount 없음).
  return <NoteEditorResource key={`${props.actorId}:${props.note?.id ?? `new:${props.create?.studentId ?? ""}`}`} {...props} />;
}

function NoteEditorResource(props: NoteEditorFormProps) {
  const { note, create, actorId, panel } = props;
  const [createdNote, setCreatedNote] = useState<SavedNote | null>(null);
  // 첫 저장 전 새로고침해도 같은 작성본과 기기 보관으로 돌아간다.
  const [createOperationId] = useState(() => (create ? readOrCreateNewNoteOperationId(actorId, create.studentId) : ""));
  const roomNoteId = note?.id ??
    (create ? deriveCreationResourceId(createOperationId, JSON.stringify(["private-note", actorId, create.studentId])) : "");
  const owners = useContext(NoteResourceOwners);
  const tab = useTabLocation();
  const budget = useContext(NoteMountBudgetContext);
  if (!tab && !panel?.secondary && roomNoteId && owners?.workNotes?.has(roomNoteId)) {
    return (
      <div className="grid justify-items-start gap-2 bg-panel p-4">
        <p role="status">작업 탭에서 이 노트를 편집 중입니다.</p>
        <Button type="button" size="sm" onClick={() => owners.focusWorkNote?.(roomNoteId)}>편집 중인 곳으로</Button>
      </div>
    );
  }
  if (!panel?.secondary && owners && roomNoteId && owners.secondaryId === roomNoteId) {
    // 뒤로/앞으로처럼 주소가 이미 정해진 진입도 두 번째 provider를 만들기 전에 막는다.
    return (
      <div className="grid justify-items-start gap-2 bg-panel p-4">
        <p role="status">옆 칸에서 이 노트를 편집 중입니다.</p>
        <Button type="button" size="sm" onClick={owners.focusSecondary}>편집 중인 곳으로</Button>
        <Button type="button" size="sm" variant="outline" onClick={owners.openSecondaryInPrimary}>주 화면에서 열기</Button>
      </div>
    );
  }
  // 예산 때문에 본문만 내려도 생성 완료 상태와 마지막 저장 기준은 작업 탭에 남긴다.
  const content = {
    ...props, roomNoteId, createOperationId,
    note: note ?? createdNote ?? undefined,
    onSaved(saved: SavedNote) {
      if (create) setCreatedNote(saved);
      props.onSaved?.(saved);
    },
  };
  if (!budget || !roomNoteId) return <NoteEditorFormContent {...content} />;
  return <BudgetedNoteEditor budget={budget} foreground={(tab?.visible ?? tab?.active ?? true) && !panel?.background} content={content}
    yields={Boolean(tab && panel && !panel.secondary)} openElsewhere={Boolean(owners?.workNotes?.has(roomNoteId))} />;
}

type NoteEditorContentProps = NoteEditorFormProps & {
  roomNoteId: string;
  createOperationId: string;
  registerParkingSave?: (save: () => Promise<boolean>) => void;
};

function BudgetedNoteEditor({ budget, foreground, yields, openElsewhere, content }: {
  budget: NoteMountBudget;
  foreground: boolean;
  /** 상세 패널의 편집기다. 같은 노트의 탭이 열리면 저장을 확인한 뒤 자리를 넘긴다. */
  yields: boolean;
  openElsewhere: boolean;
  content: NoteEditorContentProps;
}) {
  const id = useId();
  const admission = useSyncExternalStore(budget.subscribe, () => budget.read(id), () => "waiting");
  const resource = formatCollabDocKey({ kind: "note", id: content.roomNoteId });
  useLayoutEffect(() => budget.register(id, resource, yields), [budget, id, resource, yields]);
  const handedOver = yields && openElsewhere && admission !== "mounted";
  useLayoutEffect(() => { budget.foreground(id, foreground && !handedOver); }, [budget, foreground, handedOver, id]);
  const registerParkingSave = useCallback((save: () => Promise<boolean>) => budget.setSave(id, save), [budget, id]);
  if (admission === "mounted") return <NoteEditorFormContent {...content} registerParkingSave={registerParkingSave} />;
  if (!foreground) return null;
  if (handedOver) return content.panel?.savedPreview ?? null;
  return (
    <div className="grid justify-items-start gap-2 bg-panel p-4">
      <p role="status">{admission === "blocked" ? "열어 둔 노트의 저장을 확인한 뒤 다시 열어 주세요." : "노트 편집을 준비하는 중입니다."}</p>
      {admission === "blocked" ? <Button type="button" size="sm" onClick={() => budget.retry(id)}>다시 열기</Button> : null}
    </div>
  );
}

function NoteEditorFormContent({ note, create, actorId, action, focusBodyEnd = false, onSaved, onBusyChange, onMemoDateChange, document: documentLayout, panel: panelLayout, guideQuoteSpace = null, roomNoteId, createOperationId, registerParkingSave }: NoteEditorContentProps) {
  const dateInputId = useId();
  const headingId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const onSavedRef = useRef(onSaved);
  const onBusyChangeRef = useRef(onBusyChange);
  useInsertionEffect(() => {
    onSavedRef.current = onSaved;
    onBusyChangeRef.current = onBusyChange;
  });
  // 화면이 사라질 때 보내는 저장(useCollabAutosave)은 응답이 unmount 뒤에 온다. 그때는 주소처럼 이 화면에만 속한 것을 건드리지 않는다.
  const mountedRef = useRef(false);
  useLayoutEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const secondary = Boolean(panelLayout?.secondary);
  const registerPrimary = useContext(NoteResourceOwners)?.registerPrimary;
  const tab = useTabLocation();
  const foreground = (tab?.visible ?? tab?.active ?? true) && !panelLayout?.background;
  const promoteNote = tab?.promoteNote;
  useLayoutEffect(() => {
    if (secondary || !roomNoteId) return;
    return registerPrimary?.(roomNoteId, () => {
      const title = titleRef.current;
      (title && !title.disabled ? title : formRef.current)?.focus();
    });
  }, [registerPrimary, roomNoteId, secondary]);
  const roomKey = roomNoteId ? formatCollabDocKey({ kind: "note", id: roomNoteId }) : null;
  const collabRequest = useMemo<CollabTokenRequest | null>(() => {
    if (!roomKey) return null;
    if (create) return { createNote: { operationId: createOperationId, studentId: create.studentId } };
    return secondary ? { key: roomKey, notePane: true } : { key: roomKey };
  }, [create, createOperationId, roomKey, secondary]);

  const initialDefaultDate = create ? resolveNoteCreateDefaultDate(create.defaultDate, new Date()) : "";
  const initialTitle = note?.title ?? create?.defaultTitle ?? "";
  const initialDate = note ? toDateInputValue(note.noteDate) : initialDefaultDate;
  const extensionsRef = useRef<ReturnType<typeof createFullEditorExtensions> | null>(null);
  const getExtensions = useCallback(() => {
    extensionsRef.current ??= createFullEditorExtensions();
    return extensionsRef.current;
  }, []);

  // 생성 모드는 첫 저장 성공 뒤 채워진다. 저장 callback은 같은 값을 ref로 즉시 읽는다.
  const [noteId, setNoteId] = useState<string | null>(note?.id ?? null);
  const noteIdRef = useRef(noteId);
  const [headVersion, setHeadVersion] = useState(note?.version ?? 1);
  const headVersionRef = useRef(headVersion);
  // 마지막으로 서버와 맞춘 칸 값. version 충돌 재시도에서 room 밖(캘린더 날짜 이동 등)에서 바뀐 칸을 덮지 않는 기준이다.
  const lastSavedRef = useRef<{ title: string; noteDate: string } | null>(
    note ? { title: note.title, noteDate: toDateInputValue(note.noteDate) } : null,
  );

  const collab = useCollabDocument({
    offlineWritable: true,
    editLocalCopy: true,
    foreground,
    request: collabRequest,
    getWorkDocument: () => !secondary && (tab?.additionalNote || (create && tab?.documentEditing)) ? true : undefined,
    storageKey: roomKey,
    ownerId: actorId,
    user: { name: "", colorIndex: 0 },
    extensions: getExtensions,
    getSeed: async (_reason, { online }) => {
      if (!roomKey) return null;
      const existingId = noteIdRef.current;
      if (existingId && online) {
        // 연결돼 있으면 서버의 최신 head를 lifecycle 표지와 함께 읽는다(복원 전 옛 head로 새 세대를 채우지 않게).
        const latest = await getPrivateNoteCollabSeed(existingId).catch(() => null);
        if (!latest) return null;
        if (latest.status !== "ok") {
          return { stop: latest.status === "trashed" ? "이 노트는 휴지통으로 이동했습니다." : "노트를 찾을 수 없거나 볼 권한이 없습니다." };
        }
        headVersionRef.current = latest.version;
        setHeadVersion(latest.version);
        lastSavedRef.current = { title: latest.title, noteDate: toDateInputValue(latest.noteDate) };
        return {
          key: roomKey,
          version: latest.version,
          lifecycle: latest.lifecycle,
          html: latest.contentHtml,
          fields: { title: latest.title, noteDate: toDateInputValue(latest.noteDate) },
        };
      }
      return {
        key: roomKey,
        version: note?.version ?? 0,
        html: note?.contentHtml ?? "",
        fields: { title: initialTitle, noteDate: initialDate },
      };
    },
  });
  const { doc, provider } = collab;
  const readLifecycle = collab.readLifecycle;
  const [title, setTitle] = useCollabMetaField(doc, "title", initialTitle);
  const [noteDate, setNoteDate] = useCollabMetaField(doc, "noteDate", initialDate);
  useEffect(() => {
    onMemoDateChange?.({ candidate: noteDate, version: headVersion });
  }, [headVersion, noteDate, onMemoDateChange]);
  const readOnly = collab.mode === "read";

  // 다른 기기가 저장한 version을 따라간다(저장 담당이 바뀌어도 기준 version이 이어지게).
  useEffect(() => {
    if (!doc) return;
    const meta = doc.getMap(COLLAB_META);
    const sync = () => {
      const value = meta.get(META_HEAD_VERSION);
      if (typeof value === "number" && value > headVersionRef.current) {
        headVersionRef.current = value;
        setHeadVersion(value);
      }
    };
    sync();
    meta.observe(sync);
    return () => meta.unobserve(sync);
  }, [doc]);

  const [isEditorUploading, setIsEditorUploading] = useState(false);
  const uploading = useRef(false);
  const onUploadingChange = useCallback((busy: boolean) => {
    uploading.current = busy;
    setIsEditorUploading(busy);
  }, []);

  const readSnapshot = useCallback((): NoteSnapshot | null => {
    if (!doc || doc.isDestroyed) return null;
    const meta = doc.getMap(COLLAB_META);
    const currentTitle = typeof meta.get("title") === "string" ? (meta.get("title") as string) : "";
    const currentDate = typeof meta.get("noteDate") === "string" ? (meta.get("noteDate") as string) : "";
    const contentHtml = collabDocHtml(doc, getExtensions());
    if (!currentTitle.trim() || isRichTextEmpty(contentHtml)) return null;
    return { title: currentTitle.trim(), noteDate: currentDate, contentHtml, lifecycle: readLifecycle() };
  }, [doc, getExtensions, readLifecycle]);

  const publishHeadVersion = useCallback(
    (version: number) => {
      headVersionRef.current = version;
      setHeadVersion(version);
      if (doc && !doc.isDestroyed) {
        doc.transact(() => doc.getMap(COLLAB_META).set(META_HEAD_VERSION, version), "collab-autosave-meta");
      }
    },
    [doc],
  );

  const runUpdate = useCallback(
    async (targetId: string, snapshot: NoteSnapshot): Promise<CollabSaveResult> => {
      const submit = (formData: FormData) =>
        create ? create.updateAction(targetId, {}, formData) : action ? action({}, formData) : Promise.resolve<UpdateNoteState>({ error: "저장할 노트를 찾지 못했습니다." });
      // 스냅샷의 lifecycle은 재시도에서도 바꾸지 않는다(복원 전 내용이 새 세대로 저장되지 않게).
      let current = snapshot;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const state = await submit(buildFormData(current, createCreationOperationId(), headVersionRef.current));
        if (state.success) {
          lastSavedRef.current = { title: current.title, noteDate: current.noteDate };
          const version = state.note?.version ?? state.currentRevision ?? state.operationResultRevision ?? headVersionRef.current;
          publishHeadVersion(version);
          onSavedRef.current?.({
            id: targetId, version,
            title: state.note?.title ?? snapshot.title,
            contentHtml: state.note?.contentHtml ?? snapshot.contentHtml,
            noteDate: state.note?.noteDate ?? null,
            updatedAt: state.updatedAt ?? null,
          });
          return { ok: true };
        }
        // 복원 전 세대의 스냅샷이다. 다시 보내지 않고, 복원이 이 문서에 들어오면 새 스냅샷으로 저장한다(입력은 계속).
        if (state.collabStale) return { ok: false, deferred: true };
        if (state.conflictKind !== "VERSION_CONFLICT" || attempt > 0) {
          return { ok: false, error: state.error ?? "저장하지 못했습니다. 입력 내용은 이 기기와 실시간 문서에 남아 있습니다." };
        }
        // room 밖에서 바뀐 칸(캘린더 날짜 이동 등)은 덮지 않는다: 서버 값이 마지막 저장값과 다르고 내 값은 그대로면 서버 값을 따른다.
        const server = state.conflictNote;
        const base = lastSavedRef.current;
        if (server && base) {
          const serverDate = toDateInputValue(server.noteDate);
          const adopted = {
            title: server.title !== base.title && current.title === base.title ? server.title : current.title,
            noteDate: serverDate !== base.noteDate && current.noteDate === base.noteDate ? serverDate : current.noteDate,
          };
          if (adopted.title !== current.title || adopted.noteDate !== current.noteDate) {
            current = { ...current, ...adopted };
            if (doc && !doc.isDestroyed) {
              doc.transact(() => {
                const meta = doc.getMap(COLLAB_META);
                if (meta.get("title") === snapshot.title) meta.set("title", adopted.title);
                if (meta.get("noteDate") === snapshot.noteDate) meta.set("noteDate", adopted.noteDate);
              });
            }
          }
          lastSavedRef.current = { title: server.title, noteDate: serverDate };
        }
        // room 내용이 이미 합쳐진 결과다. 선택창 없이 서버 최신 version을 기준으로 한 번 더 저장한다.
        const latest =
          state.conflictNote?.version ?? state.currentRevision ?? (await getPrivateNoteHead(targetId).catch(() => null))?.version;
        if (typeof latest !== "number") {
          return { ok: false, error: state.error ?? "저장 기준을 확인하지 못했습니다. 잠시 뒤 다시 시도해 주세요." };
        }
        headVersionRef.current = latest;
      }
      return { ok: false, error: "저장하지 못했습니다." };
    },
    [action, create, doc, publishHeadVersion],
  );

  const saveSnapshot = useCallback(
    async (snapshot: NoteSnapshot): Promise<CollabSaveResult> => {
      const currentId = noteIdRef.current;
      if (currentId) return runUpdate(currentId, snapshot);
      if (!create) return { ok: false, error: "저장할 노트를 찾지 못했습니다. 페이지를 새로고침해 주세요." };
      const state = await create.action({}, buildFormData(snapshot, createOperationId, undefined));
      const createdId = state.note?.id ?? (state.operationConflict ? state.existingId : undefined);
      if (!createdId) {
        return { ok: false, error: state.error ?? "노트를 만들지 못했습니다. 입력 내용은 이 기기에 남아 있습니다." };
      }
      // 같은 작업이 응답 유실 전에 생성됐을 수 있다. 대상과 공유 범위를 확인하기 전에는 수정 모드로 들어가지 않는다.
      const existing = state.note ? null : await getPrivateNoteCollabSeed(createdId);
      const saved = state.note ?? (existing?.status === "ok" ? existing : null);
      if (!saved) return { ok: false, error: "이미 만든 노트의 저장 위치를 확인하지 못했습니다. 다시 시도해 주세요." };
      const groupId = saved.groupId === undefined ? create.groupId ?? null : saved.groupId;
      if (groupId !== (create.groupId ?? null)) {
        return { ok: false, error: "다른 위치에 이미 만든 노트입니다. 노트 목록에서 저장 위치를 확인해 주세요." };
      }
      noteIdRef.current = createdId;
      setNoteId(createdId);
      forgetNewNoteOperationId(actorId, create.studentId);
      // state를 null로 넘겨야 Next가 내부 상태를 복사하고 router의 현재 주소(usePathname)도 함께 맞춘다.
      // 앱 안 이동으로 이미 다른 화면이면 그 화면의 주소를 노트 주소로 바꾸지 않는다(노트는 만들어졌고 목록에는 알린다).
      const href = `/dashboard/notes/${encodeURIComponent(createdId)}?returnTo=${encodeURIComponent(create.returnTo)}`;
      if (mountedRef.current && promoteNote) promoteNote(createdId, href, Boolean(groupId));
      else if (mountedRef.current) window.history.replaceState(null, "", href);
      publishHeadVersion(saved.version);
      lastSavedRef.current = { title: saved.title, noteDate: toDateInputValue(saved.noteDate) };
      onSavedRef.current?.({
        id: createdId, groupId, version: saved.version,
        title: saved.title, contentHtml: saved.contentHtml, noteDate: saved.noteDate,
        updatedAt: state.note?.createdAt ?? null,
      });
      // 응답 유실 후 달라진 입력은 확인한 같은 노트에 이어 쓴다.
      return state.note ? { ok: true } : runUpdate(createdId, snapshot);
    },
    [actorId, create, createOperationId, promoteNote, publishHeadVersion, runUpdate],
  );

  const writable = !readOnly && collab.ready && (collab.status === "connected" || collab.status === "solo");
  const autosave = useCollabAutosave({
    doc,
    // 복원·제자리 합치기가 끝날 때까지 자동 저장만 미룬다(입력은 계속 받는다).
    enabled: writable && !isEditorUploading && !collab.rebasing,
    isSaver: collab.isSaver,
    // room이 내용을 보관하면 D1 저장(이력)은 드물게 한다. 혼자 모드(room 없음)는 지금처럼 자주 저장한다.
    // 새 노트를 만드는 첫 저장은 미루지 않는다(주소·수업 메모가 노트 id에 달려 있다).
    roomBacked: collab.status !== "solo" && noteId !== null,
    priorityMetaField: "noteDate",
    readSnapshot,
    save: saveSnapshot,
    onSaved: (stateVector) => provider?.reportSaved(stateVector),
    onAccepted: (stateVector) => provider?.reportSavedUpto(stateVector),
  });
  const { flushPending } = autosave;
  useEffect(() => {
    if (!foreground) flushPending();
    provider?.setForeground(foreground);
  }, [flushPending, foreground, provider]);
  // 상세 패널의 노트 제목은 그 패널을 연 캘린더 탭의 이름이 아니다.
  const renameTab = panelLayout ? undefined : tab?.rename;
  useEffect(() => { if (title.trim()) renameTab?.(title); }, [renameTab, title]);
  const hasUnsavedInput = (): boolean => {
    if (!doc || doc.isDestroyed) return false;
    const rawTitle = doc.getMap(COLLAB_META).get("title");
    return (typeof rawTitle === "string" && rawTitle.trim() !== "") || !isRichTextEmpty(collabDocHtml(doc, getExtensions()));
  };
  const terminallyLocked = collab.status === "denied" || collab.status === "trashed";
  const secondaryWriteEnded = secondary && (terminallyLocked || readOnly);
  useCollabLeaveGuard(() => !secondaryWriteEnded && (
    autosave.hasPendingSave() || autosave.hasFailedSave() ||
    collab.hasUnsentChanges() ||
    uploading.current ||
    // 제목이나 본문이 비어 저장을 기다리는 내용도 서버에는 아직 없다.
    (autosave.status === "blocked" && hasUnsavedInput())
  ));
  const blocksPaneLeave = () => !secondaryWriteEnded && (uploading.current || collab.rebasing || collab.hasUnsentChanges() ||
    autosave.hasPendingSave() || autosave.hasFailedSave() ||
    (autosave.status === "blocked" && hasUnsavedInput()));
  const foregroundRef = useRef(foreground);
  useLayoutEffect(() => { foregroundRef.current = foreground; }, [foreground]);
  const leaveSave = useRef<Promise<boolean> | null>(null);
  const saveBeforeLeave = () => {
    if (leaveSave.current) return leaveSave.current;
    const attempt = async () => {
      if (!provider || uploading.current || collab.rebasing || !collab.ready) return false;
      const hidden = !foregroundRef.current;
      if (hidden) provider.setForeground(true);
      else if (provider.isPaused) provider.reconnect();
      try {
        if (!await provider.awaitWritable() || !await provider.awaitAcked()) return false;
        if (uploading.current || provider.isStaging || provider.mode !== "write") return false;
        if (!await autosave.flushForLeave()) return false;
        return await provider.awaitAcked() && !uploading.current;
      } finally {
        provider.setForeground(foregroundRef.current);
      }
    };
    leaveSave.current = attempt().finally(() => { leaveSave.current = null; });
    return leaveSave.current;
  };
  const parkingSave = useRef<() => Promise<boolean>>(async () => false);
  useLayoutEffect(() => {
    parkingSave.current = async () => (!blocksPaneLeave() && !autosave.hasPendingSnapshot()) || await saveBeforeLeave();
  });
  useLayoutEffect(() => { registerParkingSave?.(() => parkingSave.current()); }, [registerParkingSave]);
  usePaneLeaveCheck(secondary || tab ? {
    kind: "note",
    label: secondary ? "옆 노트" : title.trim() || "노트",
    blocked: blocksPaneLeave,
    flush: autosave.flushPending,
    save: saveBeforeLeave,
    mayPreserveDraft: () => !uploading.current && !collab.rebasing,
    preserveDraft: async () => {
      if (uploading.current || collab.rebasing) return false;
      const kept = await collab.preserveLocalDocument({ archive: !noteIdRef.current });
      return kept && !uploading.current;
    },
  } : undefined);

  const busy = autosave.status === "saving" || isEditorUploading;
  useEffect(() => {
    onBusyChangeRef.current?.(busy);
  }, [busy]);
  useEffect(() => () => onBusyChangeRef.current?.(false), []);

  const statusView = describeCollabStatus({
    connection: collab.status,
    mode: collab.mode,
    isSaver: collab.isSaver,
    autosave: autosave.status,
    autosaveError: autosave.error,
    syncing: collab.syncing,
    savedAt: autosave.savedAt,
    blockedMessage: "제목과 내용을 입력하면 자동으로 저장됩니다.",
  });
  const retrySave = autosave.retry;
  const handleSaveShortcut = useDocumentSaveShortcut({
    disabled: !writable || !foreground,
    onSave: () => void autosave.flush(),
  });

  // 새 노트 화면은 실패 안내가 나타나면 긴 노트에서도 바로 보이게 초점을 옮긴다.
  useEffect(() => {
    if (!create || statusView.kind !== "error") return;
    const activeElement = document.activeElement;
    if (activeElement === document.body || formRef.current?.contains(activeElement)) {
      errorRef.current?.focus();
    }
  }, [create, statusView.kind]);

  const focusedBodyRef = useRef(false);
  useEffect(() => {
    if (!foreground || (tab && !tab.isCurrent()) || !focusBodyEnd || !collab.ready || focusedBodyRef.current) return;
    // 편집기 DOM은 room이 준비된 뒤에 생긴다.
    let attempts = 0;
    const timer = window.setInterval(() => {
      const body = formRef.current?.querySelector<HTMLElement>('[contenteditable="true"]');
      attempts += 1;
      if (!body && attempts < 40) return;
      window.clearInterval(timer);
      if (!body) return;
      focusedBodyRef.current = true;
      body.focus();
      const range = document.createRange();
      range.selectNodeContents(body);
      range.collapse(false);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      const url = new URL(window.location.href);
      url.searchParams.delete("focus");
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    }, 50);
    return () => window.clearInterval(timer);
  }, [collab.ready, focusBodyEnd, foreground, tab]);
  // 가이드 화면의 "넣고 노트 열기"로 넘어온 인용(주소의 일회용 token). 문서 페이지에서만 한 번 꺼내 편집기에 넘긴다.
  const [pendingGuideQuote, setPendingGuideQuote] = useState<{ token: string; html: string } | null>(null);
  const [guideQuoteNotice, setGuideQuoteNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!documentLayout || !foreground || (tab && !tab.isCurrent())) return;
    const params = new URL(tab?.href ?? window.location.href, window.location.origin).searchParams;
    const token = params.get(GUIDE_QUOTE_PARAM);
    if (!token || !collab.ready || pendingGuideQuote) return;
    const wrongDraft = create && !noteId &&
      ((params.get("space") === "group") !== (guideQuoteSpace?.kind === "group") ||
        resolveNoteCreateDefaultDate(params.get("date")) !== noteDate);
    const html = peekGuideQuote(token);
    if (!html || wrongDraft) stripGuideQuoteParam();
    if (!html) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 인용의 실제 대상은 room과 기기 보관을 연 뒤에 확인한다.
    if (wrongDraft) setGuideQuoteNotice("인용을 넣지 않았습니다. 노트의 날짜와 저장 위치를 확인해 주세요.");
    else {
      setGuideQuoteNotice(null);
      setPendingGuideQuote({ html, token });
    }
  }, [collab.ready, create, documentLayout, foreground, guideQuoteSpace, noteDate, noteId, pendingGuideQuote, tab]);
  const clearPendingGuideQuote = useCallback((token: string) => {
    takeGuideQuote(token);
    if (new URL(window.location.href).searchParams.get(GUIDE_QUOTE_PARAM) === token) stripGuideQuoteParam();
    setPendingGuideQuote(null);
  }, []);
  const guideQuoteTarget = useMemo<GuideQuotePickerTarget | null>(
    () => secondary ? null : (noteId ? { kind: "note", noteId } : guideQuoteSpace),
    [guideQuoteSpace, noteId, secondary],
  );

  useDocumentTitleHeight(titleRef, title);

  const created = noteId !== null;
  const hasDocumentLayout = Boolean(documentLayout);
  useLayoutEffect(() => {
    if (!hasDocumentLayout || typeof ResizeObserver === "undefined") return;
    const form = formRef.current;
    const strip = form?.querySelector<HTMLElement>("[data-note-strip]");
    if (!form || !strip) return;
    const measure = () => {
      const height = strip.getBoundingClientRect().height;
      if (height > 0) form.style.setProperty("--note-strip-height", `${height}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(strip);
    return () => {
      observer.disconnect();
      form.style.removeProperty("--note-strip-height");
    };
  }, [hasDocumentLayout, created]);
  // 권한이 없어졌으면(로그아웃·권한 회수)·휴지통이면 입력을 받지 않는다(보낼 곳이 없어 사라진다). 같은 편집기를 그 자리에서 잠근다.
  // 연결 중·오프라인·동기화 중에는 잠그지 않는다(이 기기에 쌓였다가 연결되면 전송된다).
  const denied = collab.status === "denied";
  const locked = readOnly || denied || collab.status === "trashed";
  const fieldsReady = collab.ready && !locked;
  const solo = collab.status === "solo";
  const collaboration = useMemo(
    () =>
      doc
        ? {
            doc,
            awareness: solo ? null : provider?.awareness ?? null,
            user: collab.user,
          }
        : undefined,
    // 커서 이름·색은 토큰 응답의 본인 정보다. 편집기 확장은 doc·awareness·본인 정보가 바뀔 때만 다시 만든다.
    [doc, provider, solo, collab.user],
  );

  const statusNode = (variant: "bar" | "inline") => (
    <AutosaveStatus
      variant={variant}
      status={statusView.kind}
      message={statusView.message}
      label={statusView.message}
      shortMessage={statusView.shortMessage}
      onRetry={variant === "inline" && autosave.status === "error" ? retrySave : undefined}
      alertRef={variant === "inline" ? errorRef : undefined}
      className={variant === "bar" ? "mr-1" : undefined}
    />
  );
  const presence = <CollabPresence awareness={solo ? null : provider?.awareness} />;

  const titleField = (
    <textarea
      ref={titleRef}
      name="title"
      aria-label="제목"
      value={title}
      rows={1}
      onChange={(event) => setTitle(event.target.value.replace(/\n/gu, " "))}
      onKeyDown={(event) => {
        // 제목에서 Enter는 줄바꿈 대신 본문으로 이동한다.
        if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
        event.preventDefault();
        formRef.current?.querySelector<HTMLElement>('[contenteditable="true"]')?.focus();
      }}
      required
      maxLength={200}
      placeholder="제목 없음"
      disabled={!fieldsReady}
      className={documentLayout
        ? NOTE_TITLE_FIELD_CLASS
        : cn(
          "w-full resize-none overflow-hidden border-0 bg-transparent p-0 font-semibold text-foreground placeholder:text-muted-foreground focus:outline-none",
          panelLayout ? "text-2xl tracking-display" : "text-xl tracking-title",
        )}
    />
  );

  const editedDateRef = useRef(false);
  const commitMemoDate = () => {
    if (!editedDateRef.current) return;
    editedDateRef.current = false;
    // Use the ordinary note save, including the elected saver and revision checks.
    if (onMemoDateChange && noteId && writable) void autosave.flush();
  };

  const dateField = (
    <NoteDateField
      id={dateInputId}
      name="noteDate"
      value={noteDate}
      onChange={(value) => {
        editedDateRef.current = true;
        setNoteDate(value);
      }}
      onBlur={commitMemoDate}
      disabled={!fieldsReady}
    />
  );

  const pending = isCollabEditorPending(collab) || !collaboration;
  // 첫 연결 전에는 서버가 읽은 본문을 짧은 평문으로만 보인다. room 시드는 계속 최신 head와 세대를 확인한다.
  const preview = pending && note && !locked && collab.status !== "too-large" && collab.seedState !== "stopped"
    ? createFormDraftRecoveryPreview(note).body
    : null;
  // 시드용 확장과 같은 모듈을 이미 받았다. 준비된 뒤 다시 lazy 경계를 거치지 않는다.
  const editor = !pending ? (
    // 수업 도구(관리자)가 시점·트랙 줄을 넣을 곳으로 찾는다.
    <div data-lesson-target={secondary ? undefined : "note"}>
      <FullEditor
        copyPastedMedia
        collaboration={collaboration}
        disabled={locked}
        onUploadingChange={onUploadingChange}
        placeholder={create && !created
          ? "수업 내용, 연습 기록, 메모 등을 자유롭게 작성하세요..."
          : "수업 내용, 연습 기록, 메모를 이어서 작성하세요..."}
        minHeight={documentEditorHeight(Boolean(create))}
        pendingView={documentLayout ? <DocumentEditorPending creating={Boolean(create)} /> : undefined}
        ariaLabel={secondary ? "옆 노트 내용" : "노트 내용"}
        secondaryPane={secondary}
        paneHidden={panelLayout?.hidden}
        variant="page"
        saveShortcutLabel={writable ? "바로 저장" : undefined}
        pendingInsert={writable && foreground ? pendingGuideQuote : null}
        onPendingInsertDone={clearPendingGuideQuote}
        guideQuoteTarget={guideQuoteTarget}
      />
    </div>
  ) : preview ? (
    <div className="flex min-h-[50dvh] flex-col gap-3">
      <CollabEditorPending collab={collab} variant="bare" label="저장된 내용 미리보기 · 연결 중…" />
      <p data-note-preview="" className="text-base leading-7 text-secondary-foreground">{preview}</p>
    </div>
  ) : (
    <CollabEditorPending collab={collab} variant="page" minHeight={documentEditorHeight(Boolean(create))} label="노트를 불러오는 중…" />
  );

  const notices = <CollabNotices collab={collab} />;
  const errorAlert = (
    <>
      {statusView.kind === "error" ? statusNode("inline") : null}
      {notices}
    </>
  );

  if (secondary && terminallyLocked) {
    return (
      <div role="status" className="bg-panel px-3 py-2 text-ui">
        {panelLayout?.statusSlot ? createPortal(statusNode("bar"), panelLayout.statusSlot) : null}
        {collab.status === "trashed" ? "이 노트는 휴지통에 있습니다." : "이 노트를 볼 권한이 없습니다."}
      </div>
    );
  }

  return (
    <form
      ref={formRef}
      tabIndex={registerPrimary && !secondary ? -1 : undefined}
      aria-busy={!collab.ready || busy}
      aria-labelledby={secondary ? headingId : undefined}
      data-collab-status={collab.status}
      data-collab-saver={collab.isSaver ? "true" : "false"}
      data-autosave={autosave.status}
      className={cn(!documentLayout && "flex flex-col gap-5")}
      onKeyDownCapture={handleSaveShortcut}
      onBlurCapture={(event) => {
        // 편집기 밖(다른 메뉴·링크)으로 나가면 기다리던 저장을 바로 보낸다. 이동하기 전에 저장이 출발한다.
        const next = event.relatedTarget;
        if (next instanceof Node && event.currentTarget.contains(next)) return;
        autosave.flushPending();
      }}
      onSubmit={(event) => {
        event.preventDefault();
        void autosave.flush();
      }}
    >
      {documentLayout ? (
        <>
          {documentLayout.renderBars({
            // 위쪽 막대는 짧은 상태만 보이고, 실패 이유와 다시 시도는 본문의 alert가 맡는다.
            status: (
              <span className="inline-flex min-w-0 items-center gap-3">
                {presence}
                {statusNode("bar")}
              </span>
            ),
            title: title.trim() || "제목 없음",
            noteId,
            version: headVersion,
            busy,
          })}
          <NoteFields
            heading={<><h1 className="sr-only">{created ? "노트 편집" : "새 노트"}</h1>{documentLayout.header}</>}
            title={titleField}
            date={dateField}
            dateInputId={dateInputId}
            author={documentLayout.authorName}
            updated={documentLayout.updatedLabel}
            extra={documentLayout.renderExtraProperties?.({ noteId })}
          >
            {errorAlert}
            {guideQuoteNotice ? <p role="status" className="bg-warning-muted px-3 py-2 text-ui">{guideQuoteNotice}</p> : null}
            {pending ? <DocumentEditorPending creating={Boolean(create)}>{editor}</DocumentEditorPending> : editor}
          </NoteFields>
        </>
      ) : panelLayout ? (
        <>
          {/* 머리는 짧은 상태만 보이고, 실패 이유와 다시 시도는 본문의 alert가 맡는다(문서 배치와 같다). */}
          {panelLayout.statusSlot ? createPortal(
            <span className="inline-flex min-w-0 items-center gap-3">
              {statusNode("bar")}
              {presence}
            </span>,
            panelLayout.statusSlot,
          ) : (
            <div className="flex items-center justify-end gap-3">
              {presence}
              {statusNode("inline")}
            </div>
          )}
          {secondary ? <h2 id={headingId} className="sr-only">옆 노트 편집</h2> : <h1 className="sr-only">노트 편집</h1>}
          {titleField}
          <div className="flex flex-col bg-panel px-3 py-1.5">
            <div className="flex min-h-11 items-center text-ui md:min-h-8">
              <label htmlFor={dateInputId} className="w-[88px] shrink-0 text-muted-foreground">날짜</label>
              <div className="min-w-0">{dateField}</div>
            </div>
            {panelLayout.authorName ? (
              <div className="flex min-h-8 items-center text-ui">
                <span className="w-[88px] shrink-0 text-muted-foreground">작성자</span>
                <span className="min-w-0 truncate">{panelLayout.authorName}</span>
              </div>
            ) : null}
            {panelLayout.updatedLabel ? (
              <div className="flex min-h-8 items-center text-ui">
                <span className="w-[88px] shrink-0 text-muted-foreground">수정</span>
                <span className="min-w-0 truncate">{panelLayout.updatedLabel}</span>
              </div>
            ) : null}
          </div>
          {panelLayout.statusSlot ? errorAlert : notices}
          {editor}
        </>
      ) : (
        <>
          <div className="flex items-center justify-end gap-3">
            {presence}
            {statusNode("inline")}
          </div>

          <div className="flex flex-col gap-2">
            <h1 className="sr-only">{created ? "노트 편집" : "새 노트"}</h1>
            {titleField}
            <div className="flex items-center gap-3">
              <label htmlFor={dateInputId} className="inline-flex items-center gap-2 text-ui text-muted-foreground">
                <CalendarDays className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
                날짜
              </label>
              {dateField}
            </div>
          </div>

          {notices}
          {editor}
        </>
      )}
    </form>
  );
}
