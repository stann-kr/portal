import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { redirectPage } from "@/components/student-view/redirect-page";
import { Trash2 } from "lucide-react";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { getTrashedQnaThreads } from "@/lib/actions/qna";
import { QnaThreadLifecycleActions } from "@/components/qna/QnaThreadLifecycleActions";
import {
  RecordEmpty,
  RecordList,
  RecordPageFrame,
  TrashRecordItem,
} from "@/components/notes/DocumentRecordFrame";
import { formatTrashDeadline, formatTrashTime } from "@/components/notes/note-display";
import { QNA_STATUS_LABELS } from "@/lib/qna-status";
import { safeReturnPath } from "@/lib/safe-return-path";
import { getRequestNow } from "@/lib/request-time";
import { ADMIN_TRASHED_BADGE, adminTrashedState } from "@/lib/trash-restore";

export const metadata = { title: "1:1 질문 휴지통" };

/** 1:1 질문 휴지통. 노트 휴지통(NotesTrash 보드)과 같은 틀이다. */
export default async function QnaTrashPage({ searchParams }: {
  searchParams: Promise<{ returnTo?: string }>;
}) {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");
  const threads = await getTrashedQnaThreads();
  const isAdmin = session.user.role === "admin";
  const query = await searchParams;
  const returnTo = safeReturnPath(query.returnTo, "/dashboard/qna");
  const trashHref = `/dashboard/qna/trash?returnTo=${encodeURIComponent(returnTo)}`;
  const now = getRequestNow();

  const body = (
    <RecordPageFrame kind="qna-trash" backHref={returnTo}>
      {threads.length === 0 ? (
        <RecordEmpty icon={Trash2}>휴지통이 비어 있습니다.</RecordEmpty>
      ) : (
        <RecordList label="휴지통의 1:1 질문">
          {threads.map((thread) => {
            const expired = Boolean(
              thread.purgeEligibleAt && thread.purgeEligibleAt.getTime() <= now,
            );
            // Stann이 지운 자기 질문: 목록에 남기되 표시를 붙이고 복원 버튼을 뺀다(서버도 학생의 복원을 거부한다).
            const locked = thread.restoreLocked;
            return (
              <TrashRecordItem
                key={thread.id}
                title={thread.title}
                href={`/dashboard/qna/${thread.id}?returnTo=${encodeURIComponent(trashHref)}`}
                meta={`${isAdmin ? `${thread.studentName ?? "학생"} · ` : ""}${QNA_STATUS_LABELS[thread.status]} · 삭제 ${formatTrashTime(thread.deletedAt, now)}`}
                badge={locked ? ADMIN_TRASHED_BADGE : undefined}
                expired={expired}
                state={expired
                  ? "복원 기한이 만료되어 영구 삭제할 수 있습니다."
                  : locked
                    ? adminTrashedState(formatTrashDeadline(thread.purgeEligibleAt, now))
                    : `복원 가능: ${formatTrashDeadline(thread.purgeEligibleAt, now)}까지`}
                actions={
                  <QnaThreadLifecycleActions
                    threadId={thread.id}
                    version={thread.version}
                    deletedAt={thread.deletedAt!.toISOString()}
                    canRestore={!expired && !locked}
                    canPurge={isAdmin && expired}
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
    <WorkPage feature="documents" role={session.user.role} actorId={session.user.id} pathname={"/dashboard/qna/trash"}
      title="1:1 질문 휴지통" skeleton="qna-trash" readAt={now} params={query}>
      {body}
    </WorkPage>
  );
}
