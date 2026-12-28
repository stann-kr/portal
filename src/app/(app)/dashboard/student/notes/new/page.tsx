/**
 * @file src/app/(app)/dashboard/student/notes/new/page.tsx
 * @description 학생 노트 작성 풀 페이지(NoteNew 보드).
 * 세션에서 studentId를 가져와 createPrivateNote에 바인딩 후 클라이언트 폼에 전달.
 */
import { redirectPage } from "@/components/student-view/redirect-page";
import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { getRequestNow } from "@/lib/request-time";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { createPrivateNote } from "@/lib/actions/privateNotes";
import { getStudentLessonGroup } from "@/lib/actions/lessonGroups";
import { NoteFullForm } from "@/components/notes/NoteFullForm";
import { safeReturnPath } from "@/lib/safe-return-path";
import { resolveNoteCreateDefaultDate, resolveNoteCreateDefaultTitle } from "@/lib/note-create-route";

export const metadata = {
  title: "노트 작성",
};

export default async function NewNotePage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string; date?: string; title?: string; space?: string }>;
}) {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");
  if (session.user.role !== "student") return redirectPage("/dashboard/admin");

  const studentId = session.user.id;
  const boundAction = createPrivateNote.bind(null, studentId);
  const query = await searchParams;
  const returnTo = safeReturnPath(query.returnTo, "/dashboard/student/notes");
  // 그룹이 있으면 저장 위치(내 노트 / 그룹 노트)를 고른다.
  const group = await getStudentLessonGroup(studentId);

  return (
    <WorkPage role={session.user.role} actorId={studentId} pathname="/dashboard/student/notes/new" title="새 노트" skeleton="new-note" readAt={getRequestNow()} params={query}>
    <NoteFullForm
      action={boundAction}
      actorId={studentId}
      studentId={studentId}
      returnTo={returnTo}
      defaultDate={resolveNoteCreateDefaultDate(query.date)}
      defaultTitle={resolveNoteCreateDefaultTitle(query.title)}
      spaceLabel="내 스페이스"
      authorName={session.user.name?.trim() || session.user.email || undefined}
      group={group}
      personalLabel="내 노트"
      defaultLocation={query.space === "group" ? "group" : "personal"}
    />
    </WorkPage>
  );
}
