/**
 * @file src/app/(app)/community/new/page.tsx
 * @description 권한과 draft 소유자를 서버에서 확정하는 게시물 작성 페이지.
 */
import { getRequestNow } from "@/lib/request-time";
import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { redirectPage } from "@/components/student-view/redirect-page";
import { NewPostForm, type PostBoardType } from "@/components/community/NewPostForm";
import { safeReturnPath } from "@/lib/safe-return-path";
import { getMentionCandidates } from "@/lib/actions/mentions";
import { MentionCandidatesProvider } from "@/components/community/MentionCandidates";

const BOARD_TYPES: readonly PostBoardType[] = ["ANNOUNCEMENT", "GENERAL", "FEEDBACK"];

export const metadata = { title: "새 게시물" };

export default async function NewPostPage({
  searchParams,
}: {
  searchParams: Promise<{ boardType?: string; category?: string; returnTo?: string }>;
}) {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");

  const query = await searchParams;
  const requestedBoardType = query.boardType as PostBoardType | undefined;
  const defaultBoardType =
    requestedBoardType && BOARD_TYPES.includes(requestedBoardType) &&
    (requestedBoardType !== "ANNOUNCEMENT" || session.user.role === "admin")
      ? requestedBoardType
      : "GENERAL";
  const returnTo = safeReturnPath(query.returnTo, "/community");
  // 글 본문 편집기의 @ 목록(수강 중 학생·Stann, 나는 빼고).
  const mentionCandidates = await getMentionCandidates();

  const body = (
    <MentionCandidatesProvider candidates={mentionCandidates}>
    <NewPostForm
      actorId={session.user.id}
      isAdmin={session.user.role === "admin"}
      defaultBoardType={defaultBoardType}
      defaultCategory={query.category ?? "general"}
      returnTo={returnTo}
    />
    </MentionCandidatesProvider>
  );

  return (
    <WorkPage feature="documents" role={session.user.role} actorId={session.user.id} pathname={"/community/new"}
      title="새 게시물" skeleton="new-post" readAt={getRequestNow()} params={query}>
      {body}
    </WorkPage>
  );
}
