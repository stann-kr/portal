/**
 * @file src/app/(app)/community/surveys/new/page.tsx
 * @description 관리자 설문 만들기. 학생은 설문 목록으로 보낸다(서버 action도 관리자만 받는다).
 */
import { redirectPage } from "@/components/student-view/redirect-page";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { SurveyEditorForm } from "@/components/community/surveys/SurveyEditorForm";
import { SurveyFrame } from "@/components/community/surveys/SurveyFrame";

export const metadata = { title: "설문 만들기" };

export default async function NewSurveyPage() {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");
  if (session.user.role !== "admin") return redirectPage("/community/surveys");
  return (
    <SurveyFrame title="설문 만들기">
      <SurveyEditorForm actorId={session.user.id} />
    </SurveyFrame>
  );
}
