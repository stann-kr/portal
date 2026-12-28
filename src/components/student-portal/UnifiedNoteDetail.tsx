/**
 * @file src/components/student-portal/UnifiedNoteDetail.tsx
 * @description 상세 패널의 노트(캔버스 Calendar 보드 노트 패널): 머리 왼쪽 저장 상태(편집할 때, 아니면 유형),
 * 머리 오른쪽 전체 화면 열기, 24/32 제목, 88px 이름 칸의 날짜·작성자·수정 줄, 구분선, 본문.
 */
"use client";

import { useContext, useEffect, useRef, useState } from "react";
import { useStudentView } from "@/components/student-view/StudentViewContext";
import { createPortal } from "react-dom";
import Link from "@/components/ui/app-link";
import { LockKeyhole, Maximize2 } from "lucide-react";
import { NoteEditorForm, type SavedNote } from "@/components/notes/NoteEditorForm";
import { Button } from "@/components/ui/button";
import { getPrivateNote, updatePrivateNote, type UpdateNoteState } from "@/lib/actions/privateNotes";
import { recordNoteView } from "@/lib/actions/noteViews";
import { createNotePreview } from "@/lib/unified-item-normalization";
import { savedNoteMemoDate } from "@/lib/note-memo-date";
import type { UnifiedItem } from "@/lib/utils/unifiedItemUtils";
import { formatDetailDate } from "@/components/calendar/calendar-dates";
import { formatNoteUpdated } from "@/components/notes/note-display";
import { useLiveCollabNote } from "@/components/notes/useLiveCollabNote";
import { UnifiedItemTypeBadge } from "@/components/ui/unified-item-type";
import { useSlidePanelHeaderSlots } from "./SlidePanel";
import { NoteResourceOwners } from "@/components/app-shell/panes/resource-owners";
import { useTabLocation } from "@/components/app-shell/tabs/tab-location";
import { RichTextContent } from "@/components/editor/RichTextContent";

type LoadedNote = NonNullable<Awaited<ReturnType<typeof getPrivateNote>>>;

type NoteBodyState =
  | { status: "loading" }
  | { status: "ready"; note: LoadedNote; loadedAt: number }
  | { status: "missing" }
  | { status: "error" };

export type NoteDetailViewer = { actorId: string; role: "admin" | "student" };

/** 패널에서 저장한 값을 캘린더·목록 항목에 반영한다. 날짜를 비우면 작성일로 돌아간다. */
function applySavedNote(item: UnifiedItem, saved: SavedNote, createdAt: Date): UnifiedItem {
  return {
    ...item,
    title: saved.title,
    date: saved.noteDate ? new Date(saved.noteDate) : new Date(createdAt),
    metadata: {
      ...item.metadata,
      noteDate: saved.noteDate,
      preview: createNotePreview(saved.contentHtml),
    },
  };
}

/** 지정 날짜는 UTC 자정으로 저장되므로 그 날짜 그대로, 없으면 작성일의 KST 날짜. */
function noteDateKey(note: LoadedNote): string {
  return savedNoteMemoDate(note.noteDate ? new Date(note.noteDate) : null, new Date(note.createdAt));
}

/** 정보 줄: 88px 이름 칸(캔버스 Calendar 노트 패널). */
function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex h-8 items-center text-ui">
      <dt className="w-[88px] shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate">{value}</dd>
    </div>
  );
}

/**
 * 읽기 전용 본문(규칙이 "read"를 줄 때). 2026-11-23부터 학생도 Stann이 만든 자기 노트를 편집해 지금은 닿지 않지만
 * 규칙의 읽기 모드에 대비해 남겨 둔다. Stann이 쓰는 동안 학생 패널이 따라오게 같은 공동 편집 room에 읽기 전용으로 붙어
 * 제목·날짜·본문을 실시간으로 바꾼다. hook 호출 순서를 지키려고 편집 분기와 분리했다.
 */
function ReadOnlyNoteBody({
  note,
  loadedAt,
  onUpdated,
}: {
  note: LoadedNote;
  loadedAt: number;
  onUpdated?: (saved: SavedNote) => void;
}) {
  const live = useLiveCollabNote(note, (current) =>
    onUpdated?.({
      id: note.id,
      title: current.title,
      contentHtml: current.contentHtml,
      noteDate: current.noteDate ? new Date(`${current.noteDate}T00:00:00.000Z`) : note.noteDate,
    }),
    true,
  );
  const noteDate = live.noteDate ? new Date(`${live.noteDate}T00:00:00.000Z`) : note.noteDate;
  const updatedLabel = live.changedAt !== null
    ? formatNoteUpdated(new Date(live.changedAt), live.changedAt)
    : formatNoteUpdated(note.updatedAt, loadedAt);
  return (
    <div className="flex flex-col gap-5">
      <h2 className="break-words text-2xl font-semibold tracking-display">{live.title}</h2>
      <dl className="flex flex-col">
        <MetaRow label="날짜" value={formatDetailDate(noteDateKey({ ...note, noteDate }))} />
        {note.authorName ? <MetaRow label="작성자" value={note.authorName} /> : null}
        <MetaRow label="수정" value={updatedLabel} />
      </dl>
      <div className="h-px bg-muted" aria-hidden="true" />
      {live.missing ? (
        <p role="status" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <LockKeyhole className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
          이 노트는 휴지통으로 옮겨졌거나 더 이상 볼 수 없습니다. 마지막으로 본 내용입니다.
        </p>
      ) : (
        <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <LockKeyhole className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
          다른 작성자의 노트는 읽기 전용입니다. 작성자가 쓰는 내용이 실시간으로 보입니다.
        </p>
      )}
      <p role="status" aria-live="polite" className="sr-only">
        {live.changedAt !== null ? "노트가 방금 갱신되었습니다." : ""}
      </p>
      {live.body}
    </div>
  );
}

/**
 * 통합 일정 payload에는 평문 미리보기만 싣고, 패널을 연 노트의 본문만 권한을 다시 확인해 불러온다.
 * 수정 권한(관리자 또는 작성자)이 있으면 문서 페이지와 같은 편집기로 패널 안에서 바로 고친다.
 */
export function UnifiedNoteDetail({
  item,
  returnTo,
  viewer,
  onItemUpdated,
  onBusyChange,
}: {
  item: UnifiedItem;
  returnTo: string;
  viewer?: NoteDetailViewer;
  onItemUpdated?: (item: UnifiedItem) => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const noteId = item.id;
  const plainPreview = typeof item.metadata.preview === "string" ? item.metadata.preview : null;
  const tab = useTabLocation();
  const visible = tab?.visible ?? tab?.active ?? true;
  const recordedNote = useRef<string | null>(null);
  const studentView = useStudentView();
  const openElsewhere = useContext(NoteResourceOwners)?.workNotes?.has(noteId) ?? false;
  const [body, setBody] = useState<NoteBodyState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  // 패널에서 저장한 시각. 저장 결과에는 서버 수정 시각이 없어 "수정" 줄은 이 시각으로 맞춘다.
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [saved, setSaved] = useState<SavedNote | null>(null);
  const { start: headerStartSlot, end: headerSlot } = useSlidePanelHeaderSlots();

  // 다른 노트로 바뀌면 렌더 중 바로 불러오는 상태로 돌린다. 다시 시도는 버튼 이벤트에서 같은 일을 한다.
  const [requestedNoteId, setRequestedNoteId] = useState(noteId);
  if (requestedNoteId !== noteId) {
    setRequestedNoteId(noteId);
    setBody({ status: "loading" });
    setSavedAt(null);
    setSaved(null);
  }

  useEffect(() => {
    let active = true;
    getPrivateNote(noteId)
      .then((note) => {
        if (!active) return;
        setBody(note ? { status: "ready", note, loadedAt: Date.now() } : { status: "missing" });
      })
      .catch(() => {
        if (active) setBody({ status: "error" });
      });
    return () => {
      active = false;
    };
  }, [noteId, attempt]);

  // 학생이 패널에서 노트를 열어도 "학생 열람"(관리자만 보기, 0044)을 남긴다. 관리자는 서버가 남기지 않는다.
  const loadedNoteId = body.status === "ready" ? body.note.id : null;
  useEffect(() => {
    if (!loadedNoteId || studentView || viewer?.role === "admin" || !visible || recordedNote.current === loadedNoteId) return;
    recordedNote.current = loadedNoteId;
    recordNoteView(loadedNoteId).catch(() => undefined);
  }, [loadedNoteId, studentView, viewer?.role, visible]);

  const fullPageHref = `/dashboard/notes/${encodeURIComponent(noteId)}?returnTo=${encodeURIComponent(returnTo)}`;
  // 작업 탭에서 관리자 패널은 늘 저장본이다. 학생은 패널에서 바로 고치되, 같은 노트가 다른 탭에 열려 있으면 저장본을 본다.
  // 고치던 중이면 편집기가 저장을 확인한 뒤 스스로 저장본으로 바뀐다(NoteEditorForm의 savedPreview).
  // 학생 시선 탭은 편집기·실시간 연결 없이 저장된 본문만 보인다.
  const savedPreview = Boolean(studentView || tab && (viewer?.role === "admin" ||
    openElsewhere && body.status === "ready" && body.note.access !== "write"));
  // 쓰기 권한은 서버가 노트 규칙(개인: 그 학생 본인·관리자 — Stann이 만든 노트도(2026-11-23), 그룹: 관리자·지금 멤버)으로 정한 값을 따른다.
  const canEdit = !savedPreview && body.status === "ready" && Boolean(viewer && body.note.access === "write");
  const updatedLabel = body.status === "ready"
    ? savedAt !== null ? formatNoteUpdated(savedAt, savedAt) : formatNoteUpdated(body.note.updatedAt, body.loadedAt)
    : null;

  // 패널 안에서는 머리의 닫기 옆에 아이콘으로, 패널 밖에서는 본문 아래 링크로 둔다.
  const fullPageLink = body.status !== "missing" ? (
    headerSlot ? (
      <Link
        href={fullPageHref}
        className="flex size-11 items-center justify-center rounded-touch text-secondary-foreground transition-colors duration-[var(--duration-fast)] hover:bg-plate-key hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none md:size-8 md:rounded-md"
      >
        <Maximize2 className="size-4" strokeWidth={1.6} aria-hidden="true" />
        <span className="sr-only">전체 화면으로 열기</span>
      </Link>
    ) : (
      <Link
        href={fullPageHref}
        className="inline-flex items-center gap-1.5 text-ui font-medium text-foreground hover:bg-plate-key"
      >
        <Maximize2 className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
        전체 화면으로 열기
      </Link>
    )
  ) : null;

  const typeBadge = headerStartSlot ? createPortal(<UnifiedItemTypeBadge item={item} />, headerStartSlot) : null;
  const previewNote = body.status === "ready" ? saved ? { ...body.note, title: saved.title, contentHtml: saved.contentHtml, noteDate: saved.noteDate } : body.note : null;
  const preview = previewNote ? (
    <div className="flex flex-col gap-4" data-note-saved-preview="">
      <h2 className="break-words text-2xl font-semibold">{previewNote.title}</h2>
      <dl>
        <MetaRow label="날짜" value={formatDetailDate(noteDateKey(previewNote))} />
        {previewNote.authorName ? <MetaRow label="작성자" value={previewNote.authorName} /> : null}
      </dl>
      <RichTextContent html={previewNote.contentHtml} />
    </div>
  ) : null;

  return (
    <div className="flex flex-col gap-5">
      {body.status === "ready" ? (
        savedPreview ? preview : canEdit && viewer ? (
          <NoteEditorForm
            note={{
              id: body.note.id,
              title: body.note.title,
              contentHtml: body.note.contentHtml,
              noteDate: body.note.noteDate,
              version: body.note.version,
            }}
            actorId={viewer.actorId}
            action={(previous: UpdateNoteState, formData: FormData) => updatePrivateNote(noteId, previous, formData)}
            onSaved={(saved) => {
              setSavedAt(Date.now());
              setSaved(saved);
              onItemUpdated?.(applySavedNote(item, saved, body.note.createdAt));
            }}
            onBusyChange={onBusyChange}
            panel={{ statusSlot: headerStartSlot, authorName: body.note.authorName, updatedLabel,
              savedPreview: <>{typeBadge}{preview}</> }}
          />
        ) : (
          <ReadOnlyNoteBody
            key={body.note.id}
            note={body.note}
            loadedAt={body.loadedAt}
            onUpdated={(saved) => onItemUpdated?.(applySavedNote(item, saved, body.note.createdAt))}
          />
        )
      ) : body.status === "missing" ? (
        <p className="text-body text-muted-foreground" role="status">
          휴지통으로 옮겼거나 더 이상 볼 수 없는 노트입니다.
        </p>
      ) : (
        <div className="flex flex-col gap-3" aria-busy={body.status === "loading"}>
          {plainPreview ? (
            <p className="whitespace-pre-wrap break-words text-md/[26px] text-secondary-foreground">{plainPreview}</p>
          ) : null}
          {body.status === "loading" ? (
            <p className="text-xs text-muted-foreground" role="status">전체 내용을 불러오는 중입니다.</p>
          ) : (
            <div role="alert" className="flex flex-wrap items-center gap-2 text-body">
              <span>전체 내용을 불러오지 못했습니다.</span>
              <Button type="button" variant="outline" size="sm" onClick={() => {
                setBody({ status: "loading" });
                setAttempt((value) => value + 1);
              }}>
                다시 시도
              </Button>
            </div>
          )}
        </div>
      )}
      {/* 머리 왼쪽: 편집할 때는 편집기가 저장 상태를 두고, 그 밖에는 유형을 둔다. */}
      {canEdit ? null : typeBadge}
      {fullPageLink && headerSlot ? createPortal(fullPageLink, headerSlot) : fullPageLink}
    </div>
  );
}
