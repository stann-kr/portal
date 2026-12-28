import { notFound } from "next/navigation";
import { redirectPage } from "@/components/student-view/redirect-page";
import { AlertTriangle, CalendarDays, Clock3, UserRound } from "lucide-react";
import { MobileTopBar } from "@/components/app-shell/AppSidebar";
import { getActiveAuthSession, requireStudentTarget } from "@/lib/auth-guard";
import { getInstructorMemo } from "@/lib/actions/instructorMemos";
import { savedNoteMemoDate } from "@/lib/note-memo-date";
import { getNoteViews } from "@/lib/actions/noteViews";
import { NoteViewRecorder } from "@/components/notes/NoteViewRecorder";
import {
  getPrivateNoteIncludingTrash,
  updatePrivateNote,
} from "@/lib/actions/privateNotes";
import { safeReturnPath } from "@/lib/safe-return-path";
import { groupNoteShareLine } from "@/lib/lesson-group-rules";
import { RichTextContent } from "@/components/editor/RichTextContent";
import { LiveNoteArticle } from "@/components/notes/LiveNoteArticle";
import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { RouteEntry, WorkRouteUnavailable } from "@/components/app-shell/tabs/RouteEntry";
import { isWorkTabsEnabled } from "@/lib/work-tabs-rollout";
import { NoteDocEditor } from "@/components/notes/NoteDocEditor";
import type { NoteInstructorTools } from "@/components/notes/NoteLessonFrame";
import {
  NoteBreadcrumb,
  NoteDocumentBody,
  NoteDocumentStrip,
  NoteDocumentTitle,
  NoteGroupShareLine,
  NoteHistoryLink,
  NoteProperties,
  NoteProperty,
  resolveNoteParent,
} from "@/components/notes/NoteDocumentChrome";
import { NoteTrashActions } from "@/components/notes/NoteTrashActions";
import { formatNoteLongDate, formatNoteUpdated, formatNoteViewed, formatTrashDeadline, formatTrashTime } from "@/components/notes/note-display";
import { PRIVATE_NOTE_TRASH_RETENTION_SECONDS } from "@/lib/private-note-continuity";
import { getRequestNow } from "@/lib/request-time";
import { missingWhenAccessDenied } from "@/lib/access-denied-as-missing";
import { openNoteReferenceEditor } from "@/lib/actions/noteReferences";
import { noteReferenceSearch, workNoteSource } from "@/lib/work-note-links";

export const metadata = { title: "노트" };

/** 활성 멤버 이름과 이전 기록만 보낸다. 날짜 메모는 학생을 선택해 열 때 읽는다. */
async function loadNoteInstructorTools(note: {
  id: string;
  studentId: string;
  authorRole: string | null;
  studentReadOnly: boolean;
  noteDate: Date | null;
  createdAt: Date;
  version: number;
  group: { id: string; name: string; members: { id: string; name: string }[] } | null;
}): Promise<NoteInstructorTools> {
  const [legacyMemo, student] = await Promise.all([
    getInstructorMemo({ kind: "note", noteId: note.id }),
    note.group ? null : missingWhenAccessDenied(requireStudentTarget(note.studentId)),
  ]);
  const groupId = note.group?.id ?? null;
  const members = note.group
    ? note.group.members.map(({ id, name }) => ({ studentId: id, name }))
    : student ? [{ studentId: student.id, name: student.displayName?.trim() || student.email }] : [];
  return {
    studentId: note.studentId,
    studentAccess: note.authorRole === "admin" ? { readOnly: note.studentReadOnly } : null,
    groupName: note.group?.name,
    memo: {
      groupId, members, legacyMemo,
      initialHead: { date: savedNoteMemoDate(note.noteDate, note.createdAt), createdAt: note.createdAt, version: note.version, groupId },
    },
  };
}

/**
 * 노트 문서(NoteDoc·MobileNoteDoc 보드). 쓸 수 있는 사람(관리자, 개인 노트는 그 학생 본인 — Stann이 만든 노트도(2026-11-23),
 * 그룹 노트는 지금 멤버)은 바로 편집하고, 휴지통 노트는 같은 틀의 읽기 화면이다. 휴지통 이동·복원은 작성자·관리자(그룹은 멤버)만.
 */
export default async function NotePage({
  params,
  searchParams,
}: {
  params: Promise<{ noteId: string }>;
  searchParams: Promise<{ returnTo?: string; focus?: string; fromNote?: string; fromStudent?: string; fromGroup?: string }>;
}) {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");

  const { noteId } = await params;
  const query = await searchParams;
  const source = workNoteSource(query);
  if (source && (await openNoteReferenceEditor(source, noteId, true)).status !== "ok") notFound();
  // 남의 노트(권한 없음)는 오류 화면 대신 없는 노트처럼 404로 보인다. 다른 오류는 그대로 올린다.
  const note = await missingWhenAccessDenied(getPrivateNoteIncludingTrash(noteId));
  if (!note) notFound();

  const fallback = session.user.role === "admin" ? "/dashboard/admin" : "/dashboard/student/notes";
  const { returnTo: requestedReturnTo, focus } = query;
  const returnTo = safeReturnPath(requestedReturnTo, fallback);
  const parent = resolveNoteParent(returnTo);
  const historyHref = `/dashboard/notes/${note.id}/history?returnTo=${encodeURIComponent(returnTo)}`;
  // 쓰기 권한은 서버의 노트 규칙(개인: 그 학생 본인·관리자, 그룹: 관리자·지금 멤버)으로 정한 값이다.
  // 학생 시선(보기 전용)에서는 학생이 쓰는 노트도 편집기 대신 읽기 화면으로 그린다.
  const canEdit = note.access === "write" && !session.studentView;
  // 휴지통 이동·복원은 따로 판단한다(개인: 작성자·관리자). 학생은 Stann이 만든 자기 노트를 고치지만 버리지 못한다.
  const canManageLifecycle = note.canManageLifecycle;
  const groupShareLine = note.group
    ? groupNoteShareLine(
        note.group,
        { id: session.user.id, isAdmin: session.user.role === "admin" },
        { studentReadOnly: note.studentReadOnly },
      )
    : null;
  const action = updatePrivateNote.bind(null, note.id);
  const now = getRequestNow();
  const purgeEligibleAt = note.deletedAt
    ? new Date(
        note.deletedAt.getTime() +
          PRIVATE_NOTE_TRASH_RETENTION_SECONDS * 1000,
      )
    : null;
  const isTrashRetentionExpired = Boolean(
    purgeEligibleAt && purgeEligibleAt.getTime() <= now,
  );
  const canPurge = Boolean(
    session.user.role === "admin" && isTrashRetentionExpired,
  );
  const authorName = note.authorName ?? "작성자 미상";
  const updatedLabel = formatNoteUpdated(note.updatedAt ?? note.createdAt, now);

  if (!note.deletedAt && canEdit) {
    // 수업 도구·비밀 메모는 관리자 화면에서만 읽어 넘긴다(학생 화면에는 내용이 실리지 않는다).
    const [instructor, noteViews] = session.user.role === "admin"
      ? await Promise.all([loadNoteInstructorTools(note), getNoteViews([note.id])])
      : [undefined, undefined];
    // 학생 열람(관리자만, 0044): 수업 도구의 학생(개인 노트의 학생, 그룹 노트의 지금 멤버)마다 마지막으로 연 때.
    const views = noteViews?.[note.id] ?? [];
    const studentViews = instructor?.memo.members.map((member) => {
      const view = views.find((entry) => entry.studentId === member.studentId);
      return { id: member.studentId, name: member.name, viewed: view ? formatNoteViewed(view.lastViewedAt, now) : null };
    }) ?? null;
    const data = {
      note: { id: note.id, title: note.title, contentHtml: note.contentHtml, noteDate: note.noteDate, version: note.version },
      actorId: session.user.id, action, focusBodyEnd: focus === "end", parent, historyHref, authorName,
      updatedLabel, groupShareLine, canTrash: canManageLifecycle,
      // 수업 도구·학생 열람·지난 노트는 학생 응답에 칸 이름도 싣지 않는다.
      ...(session.user.role === "admin" ? { instructor, studentViews, canOpenReference: true } : {}),
    };
    if (isWorkTabsEnabled(session.user.role)) {
      return <RouteEntry route={{
        kind: "note", pathname: `/dashboard/notes/${encodeURIComponent(note.id)}`,
        actorId: session.user.id, readAt: now, data, studentId: note.groupId ? undefined : note.studentId,
        recordView: session.user.role === "student" || undefined,
        referenceSearch: source ? noteReferenceSearch(query) : undefined,
      }} />;
    }
    return (
      <>
        {session.user.role === "student" ? <NoteViewRecorder noteId={note.id} /> : null}
        <NoteDocEditor {...data} />
      </>
    );
  }

  if (!note.deletedAt && session.studentView) {
    return (
      <>
        <MobileTopBar hideTitle back={{ href: parent.href, label: parent.backLabel }} actions={<NoteHistoryLink href={historyHref} compact />} />
        <NoteDocumentStrip start={<NoteBreadcrumb parent={parent} current={note.title} />}>
          <NoteHistoryLink href={historyHref} />
        </NoteDocumentStrip>
        <NoteDocumentBody as="article">
          {groupShareLine ? <NoteGroupShareLine>{groupShareLine}</NoteGroupShareLine> : null}
          <NoteDocumentTitle>{note.title}</NoteDocumentTitle>
          <NoteProperties>
            <NoteProperty icon={CalendarDays} label="날짜">{note.access === "write" ? formatNoteLongDate(note.noteDate) : formatNoteLongDate(note.noteDate ?? note.createdAt, "날짜 정보 없음")}</NoteProperty>
            <NoteProperty icon={UserRound} label="작성자">{authorName}</NoteProperty>
            <NoteProperty icon={Clock3} label="수정">{updatedLabel}</NoteProperty>
          </NoteProperties>
          <RichTextContent html={note.contentHtml} />
        </NoteDocumentBody>
      </>
    );
  }

  // 읽기만 할 수 있는 노트(Stann이 학생 편집을 막은 노트, 0036): 같은 room에 읽기로 붙어 제자리에서 갱신하는 읽기 화면.
  if (!note.deletedAt) {
    return (
      <WorkPage role={session.user.role} actorId={session.user.id} pathname={`/dashboard/notes/${encodeURIComponent(note.id)}`} title={note.title.trim() || "노트"} skeleton="note" readAt={now}>
        {session.user.role === "student" ? <NoteViewRecorder noteId={note.id} /> : null}
        <MobileTopBar
          hideTitle
          back={{ href: parent.href, label: parent.backLabel }}
          actions={<NoteHistoryLink href={historyHref} compact />}
        />
        <LiveNoteArticle
          note={{
            id: note.id,
            title: note.title,
            contentHtml: note.contentHtml,
            noteDate: note.noteDate,
            createdAt: note.createdAt,
            updatedAt: note.updatedAt,
            version: note.version,
          }}
          authorName={authorName}
          now={now}
          parent={parent}
          historyHref={historyHref}
        />
      </WorkPage>
    );
  }

  return (
    <>
      <WorkRouteUnavailable />
      <MobileTopBar
        hideTitle
        back={{ href: parent.href, label: parent.backLabel }}
        actions={<NoteHistoryLink href={historyHref} compact />}
      />
      <NoteDocumentStrip start={<NoteBreadcrumb parent={parent} current={note.title} />}>
        <NoteHistoryLink href={historyHref} />
      </NoteDocumentStrip>
      <NoteDocumentBody as="article">
        {groupShareLine ? <NoteGroupShareLine>{groupShareLine}</NoteGroupShareLine> : null}
        <NoteDocumentTitle>{note.title}</NoteDocumentTitle>
        <NoteProperties>
          <NoteProperty icon={CalendarDays} label="날짜">{formatNoteLongDate(note.noteDate ?? note.createdAt, "날짜 정보 없음")}</NoteProperty>
          <NoteProperty icon={UserRound} label="작성자">{authorName}</NoteProperty>
          <NoteProperty icon={Clock3} label="수정">{updatedLabel}</NoteProperty>
        </NoteProperties>

        <section
          aria-labelledby="note-trash-state"
          className="flex flex-col gap-3.5 bg-warning-muted p-4"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" strokeWidth={1.8} aria-hidden="true" />
            <div className="flex flex-col gap-1">
              <h2 id="note-trash-state" className="text-body font-semibold leading-5 text-foreground">휴지통에 있는 노트입니다</h2>
              <p className="text-ui text-secondary-foreground">
                {formatTrashTime(note.deletedAt, now)}에 삭제되었습니다. 복원 가능 기한은{" "}
                {formatTrashDeadline(purgeEligibleAt, now)}까지이며, 휴지통에서는 편집할 수 없습니다.
              </p>
            </div>
          </div>
          <div className="pl-[26px]">
            <NoteTrashActions
              noteId={note.id}
              version={note.version}
              canRestore={canManageLifecycle && !isTrashRetentionExpired}
              canPurge={canPurge}
              returnTo={returnTo}
            />
          </div>
        </section>

        <RichTextContent html={note.contentHtml} />
      </NoteDocumentBody>
    </>
  );
}
