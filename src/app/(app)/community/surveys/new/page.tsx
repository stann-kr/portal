/**
 * @file src/app/(app)/community/surveys/new/page.tsx
 * @description 관리자 설문 만들기. 학생은 설문 목록으로 보낸다(서버 action도 관리자만 받는다).
 */
import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { redirectPage } from "@/components/student-view/redirect-page";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { SurveyEditorForm } from "@/components/community/surveys/SurveyEditorForm";
import { getRequestNow } from "@/lib/request-time";
import { SurveyFrame } from "@/components/community/surveys/SurveyFrame";

export const metadata = { title: "설문 만들기" };

export default async function NewSurveyPage() {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");
  if (session.user.role !== "admin") return redirectPage("/community/surveys");
  return (
    <WorkPage feature="documents" role={session.user.role} actorId={session.user.id} pathname="/community/surveys/new"
      title="설문 만들기" skeleton="survey" readAt={getRequestNow()}>
      <SurveyFrame title="설문 만들기">
        <SurveyEditorForm actorId={session.user.id} />
      </SurveyFrame>
    </WorkPage>
  );
}
