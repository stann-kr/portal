/**
 * @file src/app/(app)/community/surveys/[surveyId]/page.tsx
 * @description 설문 한 개. 관리자는 집계된 결과와 열기·닫기·고치기·지우기, 학생은 응답 폼(결과는 보지 않는다).
 */
export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { redirectPage } from "@/components/student-view/redirect-page";
import { StudentViewLock } from "@/components/student-view/StudentViewLock";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { getSurveyForStudent, getSurveyResults } from "@/lib/actions/surveys";
import { getRequestNow } from "@/lib/request-time";
import { SurveyFrame } from "@/components/community/surveys/SurveyFrame";
import { SurveyResponseForm } from "@/components/community/surveys/SurveyResponseForm";
import { SurveyResultsView } from "@/components/community/surveys/SurveyResultsView";

export const metadata = { title: "설문" };

export default async function SurveyPage({ params }: { params: Promise<{ surveyId: string }> }) {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");
  const { surveyId } = await params;
  if (session.user.role === "admin") {
    const results = await getSurveyResults(surveyId);
    if (!results) notFound();
    return <SurveyResultsView results={results} now={getRequestNow()} />;
  }
  const survey = await getSurveyForStudent(surveyId);
  if (!survey) notFound();
  return (
    <SurveyFrame detail title={survey.title}>
      <StudentViewLock>
        <SurveyResponseForm actorId={session.user.id} survey={survey} />
      </StudentViewLock>
    </SurveyFrame>
  );
}
