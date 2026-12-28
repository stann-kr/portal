/**
 * @file src/app/(app)/dashboard/admin/students/[id]/digging/page.tsx
 * @description 예전 관리자 학생 디깅 보드 주소. 학생 상세의 canonical 디깅 탭으로 이동한다(나머지 query를 넘긴다).
 * proxy가 먼저 넘기므로 여기는 안전망이다. `#digging-day-날짜`는 브라우저가 redirect 뒤에도 붙인다.
 */
import { redirectPage } from "@/components/student-view/redirect-page";
import { legacyRedirectTarget } from "@/lib/legacy-dashboard-routes";
import { portalSearchString, type PortalSearchParams } from "@/lib/portal-location";
import { buildAdminStudentDetailHref } from "@/lib/student-space-routes";

export default async function AdminStudentDiggingRedirectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<PortalSearchParams>;
}) {
  const { id: studentId } = await params;
  return redirectPage(
    legacyRedirectTarget({
      role: "admin",
      pathname: `/dashboard/admin/students/${encodeURIComponent(studentId)}/digging`,
      search: portalSearchString(await searchParams),
    }) ?? buildAdminStudentDetailHref(studentId, "digging"),
  );
}
