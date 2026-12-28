import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { isAdminWorkspaceEnabled } from "@/lib/work-tabs-rollout";
/**
 * 관리자 과제 내기 대상 고르기(캔버스 AdminUx1123 ①). 전체 과제(전체 학생)의 "과제 내기"와 위쪽 막대 +가 이 화면을 연다.
 * 학생을 고르면 그 학생 과제 탭의 "과제 내기" 폼을 펼친다. 같은 과제를 여러 학생에게 내려면 폼의 "다른 학생에게도 내기"를 쓴다.
 */
import { redirectPage } from "@/components/student-view/redirect-page";
import { resolveNoteParent } from "@/components/notes/NoteDocumentChrome";
import { CreateTargetPicker } from "@/components/admin/CreateTargetPicker";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { getStudentRosterStats } from "@/lib/actions/students";
import { buildAdminAssignmentComposeHref } from "@/lib/admin-create-links";
import { buildCreateStudentTargets } from "@/lib/admin-create-targets";
import { getRequestNow } from "@/lib/request-time";
import { safeReturnPath } from "@/lib/safe-return-path";

export const metadata = { title: "과제 내기" };

const ASSIGNMENTS_HREF = "/dashboard/admin/assignments";

export default async function AdminAssignmentPickerPage({ searchParams }: { searchParams: Promise<{ returnTo?: string }> }) {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");
  if (session.user.role !== "admin") return redirectPage("/dashboard/student");

  const query = await searchParams;
  const returnTo = safeReturnPath(query.returnTo, ASSIGNMENTS_HREF);
  const parent = resolveNoteParent(returnTo);
  const students = await getStudentRosterStats({ subscribed: !isAdminWorkspaceEnabled(session.user.role) });

  return (
    <WorkPage feature="admin" role={session.user.role} actorId={session.user.id}
      pathname={`${ASSIGNMENTS_HREF}/new`} title="과제 내기" skeleton="pick-assignment" params={query} readAt={getRequestNow()}>
    <CreateTargetPicker
      kind="assignment"
      back={{ href: returnTo, label: parent.backLabel, name: parent.label }}
      students={buildCreateStudentTargets(students, getRequestNow(), (id) => buildAdminAssignmentComposeHref(id, returnTo))}
    />
    </WorkPage>
  );
}
