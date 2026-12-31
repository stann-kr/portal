import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
/**
 * 수강 종료한 학생의 보기 전용 상세(캔버스 UxReview1120Policies ⑩, 2026-11-20 사용자 결정).
 * '수강 종료한 학생' 목록의 이름에서 온다. 노트·과제·Q&A·디깅을 복원하지 않고 읽기만 하고, 고치기·추가·삭제는 없다.
 * 관리자이면서 대상이 수강 종료한 학생일 때만 그린다. 수강 중인 학생이면 원래 학생 상세로 보낸다.
 */
import { notFound } from "next/navigation";
import { redirectPage } from "@/components/student-view/redirect-page";
import { getStudentById } from "@/lib/actions/students";
import {
  isArchivedStudent,
  loadArchivedStudentRecords,
  resolveArchivedRecordTab,
} from "@/lib/archived-student-records";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { formatKstDot } from "@/lib/kst-format";
import { getRequestNow } from "@/lib/request-time";
import { MemberTransitionControl } from "@/components/admin/MemberTransitionControl";
import { RecordDetail } from "./RecordDetail";
import { ArchivedStudentBanner } from "./ArchivedStudentBanner";

export const metadata = { title: "수강 종료한 학생" };


export default async function ArchivedStudentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");
  if (session.user.role !== "admin") return redirectPage("/dashboard/student");

  const { id: studentId } = await params;
  const query = await searchParams;
  const { tab } = query;
  const activeTab = resolveArchivedRecordTab(tab);
  const records = await loadArchivedStudentRecords(studentId, activeTab);
  if (!records) {
    // 복원한 학생은 원래 학생 상세에서 본다.
    if (await getStudentById(studentId)) return redirectPage(`/dashboard/admin/students/${encodeURIComponent(studentId)}`);
    if (await isArchivedStudent(studentId, true)) return redirectPage(`/dashboard/admin/students/members/${encodeURIComponent(studentId)}`);
    notFound();
  }
  const now = new Date(getRequestNow());
  const dot = (value: Date | null) => (value ? formatKstDot(value, { referenceTime: now }) : "–");
  const { student } = records;

  return (
    <WorkPage feature="admin" role={session.user.role} actorId={session.user.id}
      pathname={`/dashboard/admin/students/archived/${encodeURIComponent(studentId)}`} params={query}
      title={student.name} skeleton="archived-detail" readAt={now.getTime()}>
      <RecordDetail records={records} mode="archived" banner={<>
        <ArchivedStudentBanner studentId={student.id} name={student.name} archivedLabel={student.archivedAt ? dot(student.archivedAt) : null} />
        <MemberTransitionControl studentId={student.id} name={student.name} from="ARCHIVED" />
      </>} />
    </WorkPage>
  );
}
