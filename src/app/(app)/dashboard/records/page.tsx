import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { redirectPage } from "@/components/student-view/redirect-page";
import { getPortalSession } from "@/lib/auth-guard";
import { getRequestNow } from "@/lib/request-time";
import { loadMyMemberRecords, resolveArchivedRecordTab } from "@/lib/archived-student-records";
import { RecordDetail } from "../admin/students/archived/[id]/RecordDetail";

export const metadata = { title: "지난 기록" };

export default async function RecordsPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  const session = await getPortalSession();
  if (!session) return redirectPage("/login");
  if (!session.membership) return redirectPage("/dashboard");
  const params = await searchParams;
  const records = await loadMyMemberRecords(resolveArchivedRecordTab(params.tab));
  if (!records) return redirectPage("/dashboard");
  return (
    <WorkPage role="student" member actorId={session.user.id} pathname="/dashboard/records" params={params}
      title="지난 기록" skeleton="records" readAt={getRequestNow()}>
      <RecordDetail records={records} mode="self" />
    </WorkPage>
  );
}
