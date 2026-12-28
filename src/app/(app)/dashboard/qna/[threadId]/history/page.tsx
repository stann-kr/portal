import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { notFound } from "next/navigation";
import { redirectPage } from "@/components/student-view/redirect-page";
import { findStudentTarget, getActiveAuthSession } from "@/lib/auth-guard";
import {
  getQnaReplyEdits,
  getQnaThreadEvents,
  getQnaThreadIncludingTrash,
} from "@/lib/actions/qna";
import { safeReturnPath } from "@/lib/safe-return-path";
import { RichTextContent } from "@/components/editor/RichTextContent";
import {
  HistoryRecordItem,
  RECORD_ACTION_CELL,
  RECORD_FULL_ROW,
  RecordDetails,
  RecordList,
  RecordMeta,
  RecordPageFrame,
} from "@/components/notes/DocumentRecordFrame";
import { formatRecordTime } from "@/lib/kst-format";
import { QNA_STATUS_LABELS } from "@/lib/qna-status";
import { getRequestNow } from "@/lib/request-time";
import { cn } from "@/lib/utils";

export const metadata = { title: "1:1 질문 변경 이력" };

const EVENT_LABELS = {
  BASELINE: "기존 1:1 질문 이관",
  CREATE: "질문 생성",
  APPEND_REPLY: "답변 추가",
  SET_STATUS: "상태 변경",
  TRASH: "휴지통 이동",
  RESTORE_TRASH: "휴지통 복원",
} as const;

/** 1:1 질문 변경 이력. 노트 변경 이력(NoteHistory 보드)과 같은 틀이며, 복원 대신 그 시점의 상태를 보인다. */
export default async function QnaHistoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ threadId: string }>;
  searchParams: Promise<{ returnTo?: string }>;
}) {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");
  const { threadId } = await params;
  const thread = await getQnaThreadIncludingTrash(threadId, { originalReplies: true });
  if (!thread) notFound();
  const restoreUnavailable = Boolean(thread.deletedAt) || (session.user.role === "admin" && !await findStudentTarget(thread.studentId));

  const [events, edits] = await Promise.all([getQnaThreadEvents(threadId), getQnaReplyEdits(threadId)]);
  // 고친 기록은 그 답글을 올린 이벤트 아래에 최근 순으로 붙인다(감사 보완 #7).
  const editsByReply = new Map<string, typeof edits>();
  for (const edit of edits) editsByReply.set(edit.replyId, [...(editsByReply.get(edit.replyId) ?? []), edit]);
  const linked = new Set(events.map((event) => event.replyId));
  // 0010 이전 대화는 BASELINE 이벤트 하나에 답글 id가 없다.
  const imported = thread.replies.filter((reply) => !linked.has(reply.id));
  const query = await searchParams;
  const returnTo = safeReturnPath(query.returnTo, "/dashboard/qna");
  const threadHref = `/dashboard/qna/${threadId}?returnTo=${encodeURIComponent(returnTo)}`;
  const now = getRequestNow();

  const editDetails = (replyId: string) => (editsByReply.get(replyId) ?? []).map((edit) => (
    <RecordDetails
      key={`${edit.replyId}-${edit.editNumber}`}
      summary={<>고친 글 <span className="font-mono">{edit.editNumber}</span>번 보기 · <span className="font-mono">{formatRecordTime(edit.createdAt, now)}</span></>}
    >
      <RichTextContent html={edit.contentHtml} className="text-body text-secondary-foreground" />
    </RecordDetails>
  ));

  const body = (
    <RecordPageFrame kind="qna-history" backHref={threadHref}
      subtitle={<>{thread.title} · 현재 <span className="font-mono">{thread.version}</span>번 이벤트</>}
    >
      <RecordList ordered label="1:1 질문 변경 이력">
        {events.map((event) => (
          <HistoryRecordItem
            key={event.id}
            number={event.eventNumber}
            changeLabel={EVENT_LABELS[event.eventType]}
            meta={<RecordMeta time={formatRecordTime(event.createdAt, now)} actor={event.actorName ?? "시스템"} />}
            action={
              <span className={cn(RECORD_ACTION_CELL, "inline-flex h-7 items-center rounded-md bg-muted px-2.5 text-xs text-secondary-foreground")}>
                {QNA_STATUS_LABELS[event.status]}
              </span>
            }
          >
            <p className={cn(RECORD_FULL_ROW, "text-ui text-foreground")}>{event.title}</p>
            {event.replyContentHtml ? (
              <RecordDetails summary={event.replyId && editsByReply.has(event.replyId) ? "처음 올린 글 보기" : "이 이벤트의 답변 보기"}>
                <RichTextContent html={event.replyContentHtml} className="text-body text-secondary-foreground" />
                {event.replyAttachmentUrl ? (
                  <a
                    href={event.replyAttachmentUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="w-fit bg-plate-key px-2 py-1 text-xs text-foreground hover:bg-plate-key-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    첨부 파일 열기
                  </a>
                ) : null}
              </RecordDetails>
            ) : null}
            {event.replyId ? editDetails(event.replyId) : null}
            {event.eventType === "BASELINE" ? imported.map((reply) => (
              <div key={reply.id} className={cn(RECORD_FULL_ROW, "flex flex-col gap-2")}>
                <RecordMeta time={formatRecordTime(reply.createdAt, now)} actor={reply.authorName ?? "작성자"} />
                <RecordDetails summary="처음 올린 글 보기">
                  <RichTextContent html={reply.contentHtml} className="text-body text-secondary-foreground" />
                </RecordDetails>
                {editDetails(reply.id)}
              </div>
            )) : null}
            {event.deletedAt ? (
              <p className={cn(RECORD_FULL_ROW, "text-xs text-muted-foreground")}>
                삭제 시각: <span className="font-mono">{formatRecordTime(event.deletedAt, now)}</span>
              </p>
            ) : null}
          </HistoryRecordItem>
        ))}
      </RecordList>
    </RecordPageFrame>
  );

  return (
    <WorkPage feature="documents" role={session.user.role} actorId={session.user.id} pathname={`/dashboard/qna/${encodeURIComponent(threadId)}/history`}
      title="1:1 질문 변경 이력" skeleton="qna-history" readAt={now} params={query} restoreUnavailable={restoreUnavailable}>
      {body}
    </WorkPage>
  );
}
