import { redirectPage } from "@/components/student-view/redirect-page";
import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { WorkRouteUnavailable } from "@/components/app-shell/tabs/RouteEntry";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { getRequestNow } from "@/lib/request-time";
import { CalendarSyncLayout } from "@/components/admin/calendar-sync/CalendarSyncLayout";
import { CalendarSyncSettings } from "@/components/admin/calendar-sync/CalendarSyncSettings";
import { getCalendarSyncOverview } from "@/lib/actions/calendarSync";
import { parseGoogleOAuthResult } from "@/lib/calendar-sync/google-oauth-result";

// 연결 상태·오류·매핑은 요청마다 새로 읽는다.
export const dynamic = "force-dynamic";

export const metadata = { title: "캘린더 동기화" };

/**
 * 관리자 캘린더 동기화 설정(CALENDAR_SYNC_ADMIN_PATH). 관리자 확인은 admin layout이 하고,
 * Google OAuth callback 결과(`google`·`message`)는 고정 code로만 해석해 넘긴다.
 */
export default async function AdminCalendarSyncPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");
  if (session.user.role !== "admin") return redirectPage("/dashboard/student");
  const [params, overview] = await Promise.all([searchParams, getCalendarSyncOverview()]);
  const result = parseGoogleOAuthResult(params.google, params.message);

  const body = (
    <CalendarSyncLayout>
      <CalendarSyncSettings overview={overview} result={result} />
    </CalendarSyncLayout>
  );
  // OAuth 응답 주소의 일회성 상태는 정식 연결 탭에 보관하지 않는다.
  if (params.google !== undefined || params.message !== undefined) return <><WorkRouteUnavailable />{body}</>;
  return <WorkPage feature="admin" role={session.user.role} actorId={session.user.id}
    pathname="/dashboard/admin/calendar-sync" title="캘린더 동기화" skeleton="calendar-sync" readAt={getRequestNow()}>
    {body}
  </WorkPage>;
}
