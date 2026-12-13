import { redirect } from "next/navigation";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { getStudentById } from "@/lib/actions/students";
import { createPrivateNote } from "@/lib/actions/privateNotes";
import { getInstructorGroupMemos, getInstructorMemo } from "@/lib/actions/instructorMemos";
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
  if (!session?.user?.id) redirect("/login");
  if (session.user.role !== "admin") redirect("/dashboard/student");

  const { id: studentId } = await params;
  const student = await getStudentById(studentId);
  if (!student || student.role !== "student") redirect("/dashboard/admin");
  const query = await searchParams;
  const fallback = `/dashboard/admin/students/${studentId}/notes`;
  const returnTo = safeReturnPath(query.returnTo, fallback);
  const studentName = student.displayName?.trim() || student.email;
  // 개인·그룹 저장 위치를 전환해도 같은 학생의 메모는 한 번만 읽는다.
  const group = await getStudentLessonGroup(studentId);
  const memberMemos = group ? await getInstructorGroupMemos(group.id) : null;
  const studentMemo = memberMemos?.get(studentId) ?? await getInstructorMemo({ kind: "student", studentId });
  const groupMembers = group?.members.flatMap((member) => {
    const memo = memberMemos?.get(member.id);
    return memo ? [{ studentId: member.id, name: member.name, memo }] : [];
  }) ?? [];

  return (
    <NoteFullForm
      action={createPrivateNote.bind(null, studentId)}
      actorId={session.user.id}
      studentId={studentId}
      returnTo={returnTo}
      defaultDate={resolveNoteCreateDefaultDate(query.date)}
      defaultTitle={resolveNoteCreateDefaultTitle(query.title)}
      spaceLabel={studentName}
      authorName={session.user.name || "Stann"}
      instructor={studentMemo
        ? { studentId, noteMemo: null, members: [{ studentId, name: studentName, memo: studentMemo }] }
        : undefined}
      groupInstructor={studentMemo && group
        ? { studentId, noteMemo: null, members: groupMembers, groupName: group.name }
        : undefined}
      group={group}
      personalLabel={`${studentName} 노트`}
      viewerIsAdmin
      defaultLocation={query.space === "group" ? "group" : "personal"}
    />
  );
}
