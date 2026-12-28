import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { redirectPage } from "@/components/student-view/redirect-page";
import { Trash2 } from "lucide-react";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { getTrashedPosts } from "@/lib/actions/posts";
import { PostTrashActions } from "@/components/community/PostTrashActions";
import {
  RecordEmpty,
  RecordList,
  RecordPageFrame,
  TrashRecordItem,
} from "@/components/notes/DocumentRecordFrame";
import { formatTrashDeadline, formatTrashTime } from "@/components/notes/note-display";
import { safeReturnPath } from "@/lib/safe-return-path";
import { getRequestNow } from "@/lib/request-time";
import { ADMIN_TRASHED_BADGE, adminTrashedState } from "@/lib/trash-restore";

export const metadata = { title: "게시물 휴지통" };

/** 게시물 휴지통. 노트 휴지통(NotesTrash 보드)과 같은 틀이다. */
export default async function CommunityTrashPage({ searchParams }: {
  searchParams: Promise<{ returnTo?: string }>;
}) {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");
  const posts = await getTrashedPosts();
  const query = await searchParams;
  const returnTo = safeReturnPath(query.returnTo, "/community");
  const trashHref = `/community/trash?returnTo=${encodeURIComponent(returnTo)}`;
  const now = getRequestNow();

  const body = (
    <RecordPageFrame kind="post-trash" backHref={returnTo}>
      {posts.length === 0 ? (
        <RecordEmpty icon={Trash2}>휴지통이 비어 있습니다.</RecordEmpty>
      ) : (
        <RecordList label="휴지통의 게시물">
          {posts.map((post) => {
            const expired = Boolean(
              post.purgeEligibleAt && post.purgeEligibleAt.getTime() <= now,
            );
            // Stann이 지운 자기 글: 목록에 남기되 표시를 붙이고 복원 버튼을 뺀다(서버도 학생의 복원을 거부한다).
            const locked = post.restoreLocked;
            return (
              <TrashRecordItem
                key={post.id}
                title={post.title}
                href={`/community/${post.id}?returnTo=${encodeURIComponent(trashHref)}`}
                meta={`${post.authorName ?? "작성자 미상"} · 삭제 ${formatTrashTime(post.deletedAt, now)}`}
                badge={locked ? ADMIN_TRASHED_BADGE : undefined}
                expired={expired}
                state={expired
                  ? "복원 기한이 만료되어 영구 삭제할 수 있습니다."
                  : locked
                    ? adminTrashedState(formatTrashDeadline(post.purgeEligibleAt, now))
                    : `복원 가능: ${formatTrashDeadline(post.purgeEligibleAt, now)}까지`}
                actions={
                  <PostTrashActions
                    postId={post.id}
                    version={post.version}
                    deletedAt={post.deletedAt!.toISOString()}
                    canRestore={!expired && !locked && (session.user.role === "admin" || session.user.id === post.authorId)}
                    canPurge={session.user.role === "admin" && expired}
                    returnTo={trashHref}
                  />
                }
              />
            );
          })}
        </RecordList>
      )}
    </RecordPageFrame>
  );

  return (
    <WorkPage feature="documents" role={session.user.role} actorId={session.user.id} pathname={"/community/trash"}
      title="게시물 휴지통" skeleton="post-trash" readAt={now} params={query}>
      {body}
    </WorkPage>
  );
}
