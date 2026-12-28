import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { notFound } from "next/navigation";
import { redirectPage } from "@/components/student-view/redirect-page";
import { findStudentTarget, getActiveAuthSession } from "@/lib/auth-guard";
import { getPrivateNoteHistory } from "@/lib/actions/privateNotes";
import { safeReturnPath } from "@/lib/safe-return-path";
import { NoteRevisionDetails } from "@/components/notes/NoteRevisionDetails";
import { RestoreNoteRevisionButton } from "@/components/notes/RestoreNoteRevisionButton";
import {
  HistoryRecordItem,
  RecordList,
  RecordMeta,
  RecordPageFrame,
} from "@/components/notes/DocumentRecordFrame";
import { formatRecordTime } from "@/lib/kst-format";
import { getRequestNow } from "@/lib/request-time";
import { missingWhenAccessDenied } from "@/lib/access-denied-as-missing";

export const metadata = { title: "노트 변경 이력" };

const CHANGE_LABELS = {
  BASELINE: "기존 노트 이관",
  CREATE: "노트 생성",
  UPDATE: "내용 수정",
  RESTORE_REVISION: "과거 버전 복원",
  TRASH: "휴지통 이동",
  RESTORE_TRASH: "휴지통 복원",
} as const;

/** 노트 변경 이력(NoteHistory 보드). */
export default async function NoteHistoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ noteId: string }>;
  searchParams: Promise<{ returnTo?: string }>;
}) {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");
  const { noteId } = await params;
  // 남의 노트의 이력 주소도 문서 화면처럼 404로 보인다.
  const note = await missingWhenAccessDenied(getPrivateNoteHistory(noteId));
  if (!note) notFound();
  const restoreUnavailable = note.deleted || Boolean(session.user.role === "admin" && note.studentId && !await findStudentTarget(note.studentId));
  const fallback = `/dashboard/notes/${noteId}`;
  const { returnTo: requestedReturnTo } = await searchParams;
  const returnTo = safeReturnPath(requestedReturnTo, fallback);
  const noteHref = `/dashboard/notes/${noteId}?returnTo=${encodeURIComponent(returnTo)}`;
  const now = getRequestNow();

  const body = (
    <RecordPageFrame kind="note-history" backHref={noteHref}
      subtitle={<>{note.title} · 현재 <span className="font-mono">{note.version}</span>번 버전</>}
    >
      <RecordList ordered label="노트 변경 이력">
        {note.revisions.map((revision) => (
          <HistoryRecordItem
            key={revision.id}
            number={revision.revisionNumber}
            changeLabel={CHANGE_LABELS[revision.changeType]}
            meta={
              <RecordMeta
                time={formatRecordTime(revision.createdAt, now)}
                actor={revision.actorName ?? "시스템"}
                extra={revision.restoredFromRevision ? `${revision.restoredFromRevision}번에서 복원` : undefined}
              />
            }
            action={note.canRestore ? (
              <RestoreNoteRevisionButton
                noteId={noteId}
                baseRevision={note.version}
                revisionNumber={revision.revisionNumber}
              />
            ) : null}
          >
            <NoteRevisionDetails noteId={noteId} revisionNumber={revision.revisionNumber} title={revision.title} />
          </HistoryRecordItem>
        ))}
      </RecordList>
    </RecordPageFrame>
  );

  return (
    <WorkPage feature="documents" role={session.user.role} actorId={session.user.id} pathname={`/dashboard/notes/${encodeURIComponent(noteId)}/history`}
      title="노트 변경 이력" skeleton="note-history" readAt={now} restoreUnavailable={restoreUnavailable} studentId={note.studentId}>
      {body}
    </WorkPage>
  );
}
