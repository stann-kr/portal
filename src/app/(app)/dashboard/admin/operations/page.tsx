import { redirectPage } from "@/components/student-view/redirect-page";
import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { getRequestNow } from "@/lib/request-time";
import { OperationsLayout } from "@/components/admin-portal/OperationsLayout";

export const metadata = { title: "Stann 운영 도구" };

/**
 * 관리자 운영 도구(캔버스 AdminOps·MobileAdminOps). 좁은 화면 위쪽 막대(메뉴·"운영 도구")는 셸이 주소로 정한다.
 * 외부 캘린더 연동 설정은 별도 화면이고, 여기에는 그 화면으로 가는 줄만 둔다.
 */
export default async function AdminOperationsPage() {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");
  if (session.user.role !== "admin") return redirectPage("/dashboard/student");
  return <WorkPage feature="admin" role={session.user.role} actorId={session.user.id}
    pathname="/dashboard/admin/operations" title="운영 도구" skeleton="operations" readAt={getRequestNow()}>
    <OperationsLayout />
  </WorkPage>;
}
