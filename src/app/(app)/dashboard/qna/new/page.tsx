/**
 * @file src/app/(app)/dashboard/qna/new/page.tsx
 * @description 학생 전용 새 Q&A 질문 작성 페이지.
 */
import { getActiveAuthSession } from "@/lib/auth-guard";
import { redirectPage } from "@/components/student-view/redirect-page";
import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { getRequestNow } from "@/lib/request-time";
import { NewQnaForm } from "@/components/qna/NewQnaForm";
import { safeReturnPath } from "@/lib/safe-return-path";

export const metadata = { title: "새 질문" };

export default async function NewQnaPage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string }>;
}) {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");
  if (session.user.role === "admin") return redirectPage("/dashboard/qna");
  const query = await searchParams;
  const returnTo = safeReturnPath(query.returnTo, "/dashboard/qna");

  return (
    <WorkPage role={session.user.role} actorId={session.user.id} pathname="/dashboard/qna/new" title="새 질문" skeleton="new-question" readAt={getRequestNow()} params={query}>
      <NewQnaForm actorId={session.user.id} returnTo={returnTo} />
    </WorkPage>
  );
}
