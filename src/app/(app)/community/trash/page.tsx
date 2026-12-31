import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { redirectPage } from "@/components/student-view/redirect-page";
import { Trash2 } from "lucide-react";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { getTrashedSurveys } from "@/lib/actions/surveys";
import { SurveyTrashActions } from "@/components/community/surveys/SurveyTrashActions";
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
  const [posts, surveys] = await Promise.all([
    getTrashedPosts(),
    session.user.role === "admin" ? getTrashedSurveys() : [],
  ]);
  const query = await searchParams;
  const returnTo = safeReturnPath(query.returnTo, "/community");
  const trashHref = `/community/trash?returnTo=${encodeURIComponent(returnTo)}`;
  const now = getRequestNow();

  const body = (
    <RecordPageFrame kind="post-trash" backHref={returnTo}>
      {posts.length === 0 && surveys.length === 0 ? (
        <RecordEmpty icon={Trash2}>휴지통이 비어 있습니다.</RecordEmpty>
      ) : (
        <RecordList label="휴지통의 게시물과 설문">
          {surveys.map((survey) => (
            <TrashRecordItem
              key={`survey:${survey.id}`}
              title={survey.title}
              meta={`설문 · ${survey.audience === "ENROLLED" ? "수강생만 · " : ""}받은 답 ${survey.responseCount}개 · 삭제 ${formatTrashTime(survey.deletedAt, now)}`}
              expired={false}
              state={survey.status === "DRAFT" ? "되돌리면 초안으로 돌아갑니다." : "되돌리면 마감 상태로 돌아갑니다."}
              actions={<SurveyTrashActions id={survey.id} version={survey.version} responseCount={survey.responseCount} />}
            />
          ))}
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
                meta={`${session.user.role === "admin" && post.audience === "ENROLLED" ? "수강생만 · " : ""}${post.authorName ?? "작성자 미상"} · 삭제 ${formatTrashTime(post.deletedAt, now)}`}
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
