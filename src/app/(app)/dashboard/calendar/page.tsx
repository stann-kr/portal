/** Legacy calendar entrypoint. 역할별 canonical workspace calendar로 이동한다(`date`·`item`·관리자 `student`를 넘긴다). */
import { redirectPage } from "@/components/student-view/redirect-page";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { getLegacyCalendarRedirect, legacyRedirectTarget } from "@/lib/legacy-dashboard-routes";
import { portalSearchString, type PortalSearchParams } from "@/lib/portal-location";

export default async function CalendarRedirectPage({ searchParams }: { searchParams: Promise<PortalSearchParams> }) {
  const session = await getActiveAuthSession();
  if (!session?.user) return redirectPage("/login");
  const role = session.user.role === "admin" ? "admin" : "student";
  return redirectPage(
    legacyRedirectTarget({ role, pathname: "/dashboard/calendar", search: portalSearchString(await searchParams) })
      ?? getLegacyCalendarRedirect(role),
  );
}
