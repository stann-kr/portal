/**
 * @file src/app/(app)/community/surveys/page.tsx
 * @description 커뮤니티 "설문" 목록. 관리자는 모든 설문과 응답 수, 학생은 열렸거나 마감된 설문과 내 응답 여부를 본다.
 */
export const dynamic = "force-dynamic";

import { RouteAutoRefresh } from "@/components/app-shell/RouteAutoRefresh";
import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { redirectPage } from "@/components/student-view/redirect-page";
import { getPortalSession } from "@/lib/auth-guard";
import { getCategories } from "@/lib/actions/categories";
import { listSurveys } from "@/lib/actions/surveys";
import { getRequestNow } from "@/lib/request-time";
import { SurveyListClient } from "@/components/community/surveys/SurveyListClient";

export const metadata = { title: "설문" };

export default async function SurveysPage() {
  const session = await getPortalSession();
  if (!session?.user?.id) return redirectPage("/login");
  const [categories, { surveys, truncated }] = await Promise.all([getCategories(), listSurveys()]);
  const now = getRequestNow();
  return (
    <WorkPage role={session.user.role} actorId={session.user.id} pathname="/community/surveys" title="설문" skeleton="surveys" readAt={now}>
    <RouteAutoRefresh />
    <SurveyListClient
      isAdmin={session.user.role === "admin"}
      categories={categories.map(({ id, slug, name }) => ({ id, slug, name }))}
      surveys={surveys}
      truncated={truncated}
      now={now}
    />
    </WorkPage>
  );
}
