/**
 * @file src/app/(app)/community/surveys/[surveyId]/page.tsx
 * @description 설문 한 개. 관리자는 집계된 결과와 열기·닫기·고치기·지우기, 학생은 응답 폼과 허용된 공개 결과를 본다.
 */
export const dynamic = "force-dynamic";

import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { redirectPage } from "@/components/student-view/redirect-page";
import { StudentViewLock } from "@/components/student-view/StudentViewLock";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { getSurveyForStudent, getSurveyResults } from "@/lib/actions/surveys";
import { getRequestNow } from "@/lib/request-time";
import { SurveyFrame, SurveyMissing } from "@/components/community/surveys/SurveyFrame";
import { SurveyResponseForm } from "@/components/community/surveys/SurveyResponseForm";
import { SurveyResultsView } from "@/components/community/surveys/SurveyResultsView";

export const metadata = { title: "설문" };

export default async function SurveyPage({ params }: { params: Promise<{ surveyId: string }> }) {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");
  const { surveyId } = await params;
  const pathname = `/community/surveys/${encodeURIComponent(surveyId)}`;
  const now = getRequestNow();
  if (session.user.role === "admin") {
    const results = await getSurveyResults(surveyId);
    if (!results) return <SurveyMissing />;
    return (
      <WorkPage role={session.user.role} actorId={session.user.id} pathname={pathname} title={results.title} skeleton="survey" readAt={now}>
        <SurveyResultsView results={results} now={now} />
      </WorkPage>
    );
  }
  const survey = await getSurveyForStudent(surveyId);
  if (!survey) return <SurveyMissing />;
  return (
    <WorkPage role={session.user.role} actorId={session.user.id} pathname={pathname} title={survey.title} skeleton="survey" readAt={now}>
      <SurveyFrame detail title={survey.title}>
        <StudentViewLock>
          <SurveyResponseForm actorId={session.user.id} survey={survey} />
        </StudentViewLock>
      </SurveyFrame>
    </WorkPage>
  );
}
