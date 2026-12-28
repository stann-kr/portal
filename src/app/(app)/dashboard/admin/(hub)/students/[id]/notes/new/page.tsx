import { getRequestNow } from "@/lib/request-time";
import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { redirectPage } from "@/components/student-view/redirect-page";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { getStudentById } from "@/lib/actions/students";
import { createPrivateNote } from "@/lib/actions/privateNotes";
import { getStudentLessonGroup } from "@/lib/actions/lessonGroups";
import { NoteFullForm } from "@/components/notes/NoteFullForm";
import { resolveNoteCreateDefaultDate, resolveNoteCreateDefaultTitle } from "@/lib/note-create-route";
import { safeReturnPath } from "@/lib/safe-return-path";

export const metadata = { title: "학생 노트 작성" };

export default async function AdminStudentNewNotePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ returnTo?: string; date?: string; title?: string; space?: string }>;
}) {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");
  if (session.user.role !== "admin") return redirectPage("/dashboard/student");

  const { id: studentId } = await params;
  const student = await getStudentById(studentId);
  if (!student || student.role !== "student") return redirectPage("/dashboard/admin");
  const query = await searchParams;
  const fallback = `/dashboard/admin/students/${studentId}/notes`;
  const returnTo = safeReturnPath(query.returnTo, fallback);
  const studentName = student.displayName?.trim() || student.email;
  const group = await getStudentLessonGroup(studentId);
  const defaultDate = resolveNoteCreateDefaultDate(query.date);
  const personalMembers = [{ studentId, name: studentName }];
  const groupMembers = group?.members.map(({ id, name }) => ({ studentId: id, name })) ?? [];

  const body = (
    <NoteFullForm
      action={createPrivateNote.bind(null, studentId)}
      actorId={session.user.id}
      studentId={studentId}
      returnTo={returnTo}
      defaultDate={defaultDate}
      defaultTitle={resolveNoteCreateDefaultTitle(query.title)}
      spaceLabel={studentName}
      authorName={session.user.name || "Stann"}
      instructor={{ studentId, memo: { groupId: null, members: personalMembers, legacyMemo: null, defaultDate } }}
      groupInstructor={group ? {
        studentId, groupName: group.name,
        memo: { groupId: group.id, members: groupMembers, legacyMemo: null, defaultDate },
      } : undefined}
      group={group}
      personalLabel={`${studentName} 노트`}
      viewerIsAdmin
      defaultLocation={query.space === "group" ? "group" : "personal"}
    />
  );

  return (
    <WorkPage feature="documents" role={session.user.role} actorId={session.user.id} pathname={`/dashboard/admin/students/${encodeURIComponent(studentId)}/notes/new`}
      title="새 노트" skeleton="new-note" readAt={getRequestNow()} params={query}>
      {body}
    </WorkPage>
  );
}
