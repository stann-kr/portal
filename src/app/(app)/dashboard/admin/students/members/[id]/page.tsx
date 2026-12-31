import { notFound } from "next/navigation";
import { GuideAccessControl } from "@/components/admin/GuideAccessControl";
import { MemberTransitionControl } from "@/components/admin/MemberTransitionControl";
import { StudentAccountSection, ACCOUNT_PLACEMENT } from "@/components/admin/StudentAccountLayout";
import { StudentPasswordResetControl } from "@/components/admin/StudentPasswordResetControl";
import { MobileTopBar } from "@/components/app-shell/AppSidebar";
import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { redirectPage } from "@/components/student-view/redirect-page";
import { getStudentGuideAccess } from "@/lib/actions/guideAccess";
import { getStudentAccountState, getStudentById } from "@/lib/actions/students";
import { buildArchivedStudentHref, isArchivedStudent, loadArchivedStudentRecords, resolveArchivedRecordTab } from "@/lib/archived-student-records";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { getRequestNow } from "@/lib/request-time";
import { RecordDetail } from "../../archived/[id]/RecordDetail";

export const metadata = { title: "커뮤니티 멤버" };

export default async function MemberDetail({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const session = await getActiveAuthSession();
  if (!session) return redirectPage("/login");
  if (session.user.role !== "admin") return redirectPage("/dashboard/student");
  const { id } = await params;
  const query = await searchParams;
  const records = await loadArchivedStudentRecords(id, resolveArchivedRecordTab(query.tab), true);
  if (!records) {
    if (await isArchivedStudent(id)) return redirectPage(buildArchivedStudentHref(id));
    if (await getStudentById(id)) return redirectPage(`/dashboard/admin/students/${encodeURIComponent(id)}`);
    notFound();
  }
  const { name } = records.student;
  const [access, account] = await Promise.all([getStudentGuideAccess(id), getStudentAccountState(id)]);
  const now = getRequestNow();
  return (
    <WorkPage feature="admin" role="admin" actorId={session.user.id}
      pathname={`/dashboard/admin/students/members/${encodeURIComponent(id)}`} params={query}
      title={name} skeleton="member-detail" readAt={now}>
      <MobileTopBar title={name} back={{ href: "/dashboard/admin/students/members", label: "커뮤니티 멤버 목록으로" }} />
      <RecordDetail records={records} mode="member" banner={
        <div className="grid min-w-0 gap-6 md:grid-cols-2">
          <StudentAccountSection headingId={`member-account-${id}`} status="커뮤니티 멤버">
            <StudentPasswordResetControl studentId={id} referenceTime={new Date(now)} changePending={account.kind === "temporary"} {...ACCOUNT_PLACEMENT} />
            <MemberTransitionControl studentId={id} name={name} from="COMMUNITY" />
          </StudentAccountSection>
          <GuideAccessControl member headingId={`member-guide-${id}`} studentId={id} initial={access} />
        </div>
      } />
    </WorkPage>
  );
}
