/**
 * @file src/app/(app)/community/[postId]/page.tsx
 * @description 게시물 상세 페이지(캔버스 CommunityPost·MobileCommunityPost 보드) — 내용 + 댓글.
 * Server Component로 분리하여 auth 및 db 호출을 서버 측에서 안전하게 수행.
 */
import { DiscussionFrame } from "@/components/community/DiscussionLayout";
import Link from "@/components/ui/app-link";
import { getPostIncludingTrash } from "@/lib/actions/posts";
import { getPostCommentSnapshot } from "@/lib/actions/comments";
import { getCategories } from "@/lib/actions/categories";
import { getPostReadSummary } from "@/lib/actions/postReads";
import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { WorkRouteUnavailable } from "@/components/app-shell/tabs/RouteEntry";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { PostDetailClient } from "./PostDetailClient";
import { RouteAutoRefresh } from "@/components/app-shell/RouteAutoRefresh";
import { safeReturnPath } from "@/lib/safe-return-path";
import { redirectPage } from "@/components/student-view/redirect-page";
import { PageFrame, PageHeader } from "@/components/ui/page-frame";
import { buttonClassName } from "@/components/ui/button";
import { missingWhenAccessDenied } from "@/lib/access-denied-as-missing";
import { countMyUnreadPostMentions, getMentionCandidates } from "@/lib/actions/mentions";
import { MentionCandidatesProvider } from "@/components/community/MentionCandidates";

export const metadata = { title: "게시물" };

export default async function PostDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ postId: string }>;
  searchParams: Promise<{ returnTo?: string }>;
}) {
  const { postId } = await params;
  const query = await searchParams;
  const returnTo = safeReturnPath(query.returnTo, "/community");
  const readAt = new Date().getTime();
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");

  // 남이 휴지통으로 보낸 게시물은 오류 화면이 아니라 아래 "찾을 수 없습니다" 안내로 보인다.
  const isAdmin = session.user.role === "admin";
  // 읽은 학생 요약은 관리자에게만 읽어 보낸다(2026-11-23 사용자 결정).
  // 관리자 고치기에서는 받는 사람 변경을 바로 반영한다. 학생에게는 게시된 범위의 후보만 보낸다.
  const postQuery = missingWhenAccessDenied(getPostIncludingTrash(postId));
  const [post, comments, categories, readSummary, mentionCandidates, unreadMentionCount] = await Promise.all([
    postQuery,
    missingWhenAccessDenied(getPostCommentSnapshot(postId)),
    getCategories(),
    isAdmin ? getPostReadSummary(postId) : Promise.resolve(null),
    isAdmin ? getMentionCandidates() : postQuery.then((row) => row && !row.deletedAt ? getMentionCandidates(row.audience) : []),
    countMyUnreadPostMentions(postId),
  ]);
  const commentList = comments?.comments ?? [];

  if (!post) {
    return (
      <PageFrame width="doc">
        <WorkRouteUnavailable />
        <PageHeader title="게시물을 찾을 수 없습니다" titleOnMobile description="삭제되었거나 볼 수 있는 권한이 없는 게시물입니다." />
        <Link href={returnTo} className={buttonClassName({ variant: "outline", className: "self-start" })}>목록으로</Link>
      </PageFrame>
    );
  }

  const currentUserId = session.user.id;
  // 게시물은 채널의 주소 식별자를 저장한다. 화면에는 채널 이름을 보인다.
  const channelName = categories.find((category) => category.slug === post.category)?.name ?? null;

  return (
    <WorkPage role={session.user.role} actorId={session.user.id} pathname={`/community/${encodeURIComponent(postId)}`} title={post.title} skeleton="post" readAt={readAt} params={query} restoreUnavailable={Boolean(post.deletedAt)}>
      <DiscussionFrame>
        {/* 앱으로 돌아오면(알림을 누른 경우 포함) 그 사이 달린 댓글·답글을 받는다. 주기 재조회는 하지 않는다. */}
        <RouteAutoRefresh intervalMs={null} />
        <MentionCandidatesProvider candidates={post.deletedAt ? null : mentionCandidates} audience={post.audience}>
        <PostDetailClient
          postId={postId}
          post={post}
          channelName={channelName}
          channels={categories.map((category) => ({ slug: category.slug, name: category.name }))}
          initialCommentList={commentList}
          commentsReadAt={comments?.readAt}
          currentUserId={currentUserId}
          isAdmin={isAdmin}
          returnTo={returnTo}
          readSummary={readSummary}
          unreadMentionCount={post.deletedAt ? 0 : unreadMentionCount}
        />
        </MentionCandidatesProvider>
      </DiscussionFrame>
    </WorkPage>
  );
}
