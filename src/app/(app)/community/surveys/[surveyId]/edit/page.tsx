/**
 * @file src/app/(app)/community/surveys/[surveyId]/edit/page.tsx
 * @description 관리자 설문 고치기. 받은 답은 보존하고 Stann만 본 답은 공개할 수 없다.
 */
export const dynamic = "force-dynamic";

import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { redirectPage } from "@/components/student-view/redirect-page";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { getSurveyForEdit } from "@/lib/actions/surveys";
import { toKstDateTimeInputValue } from "@/lib/date-input";
import { SurveyEditorForm } from "@/components/community/surveys/SurveyEditorForm";
import { getRequestNow } from "@/lib/request-time";
import { SurveyFrame, SurveyMissing } from "@/components/community/surveys/SurveyFrame";

export const metadata = { title: "설문 고치기" };

export default async function EditSurveyPage({ params }: { params: Promise<{ surveyId: string }> }) {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");
  const { surveyId } = await params;
  if (session.user.role !== "admin") return redirectPage(`/community/surveys/${encodeURIComponent(surveyId)}`);
  const survey = await getSurveyForEdit(surveyId);
  if (!survey) return <SurveyMissing />;
  return (
    <WorkPage feature="documents" role={session.user.role} actorId={session.user.id} pathname={`/community/surveys/${encodeURIComponent(surveyId)}/edit`}
      title="설문 고치기" skeleton="survey" readAt={getRequestNow()}>
    <SurveyFrame title="설문 고치기" backHref={`/community/surveys/${survey.id}`} backLabel="설문으로">
      <SurveyEditorForm
        actorId={session.user.id}
        survey={{
          id: survey.id,
          audience: survey.audience,
          version: survey.version,
          title: survey.title,
          publicResults: survey.publicResults,
          repeatable: survey.repeatable,
          description: survey.description,
          closesAt: survey.closesAt ? toKstDateTimeInputValue(survey.closesAt) : "",
          questions: survey.questions,
          responseCount: survey.responseCount,
        }}
      />
    </SurveyFrame>
    </WorkPage>
  );
}
