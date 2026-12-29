/**
 * @file src/app/(app)/dashboard/qna/[threadId]/page.tsx
 * @description Q&A 스레드 상세 페이지(캔버스 QnaThread·MobileQnaThread 보드). 답변 목록 + 작성 폼.
 */
export const dynamic = "force-dynamic";

import { DiscussionFrame } from "@/components/community/DiscussionLayout";
import Link from "@/components/ui/app-link";
import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { WorkRouteUnavailable } from "@/components/app-shell/tabs/RouteEntry";
import { PageFrame, PageHeader } from "@/components/ui/page-frame";
import { buttonClassName } from "@/components/ui/button";
import { findStudentTarget, getActiveAuthSession } from "@/lib/auth-guard";
import { redirectPage } from "@/components/student-view/redirect-page";
import { getOpenQnaQueue, getQnaThreadIncludingTrash } from "@/lib/actions/qna";
import { ADMIN_WORK_QUEUE_PATH, buildQnaQueueHref, getNextOpenThread } from "@/lib/admin-work-queue";
import type { QueueNext } from "@/components/admin/assignments/AssignmentReviewControls";
import { ThreadDetailClient } from "@/components/qna/ThreadDetailClient";
import { buildAdminStudentDetailHref } from "@/lib/student-space-routes";
import { CollabNotifyRefresh } from "@/components/app-shell/CollabNotifyRefresh";
import { RouteAutoRefresh } from "@/components/app-shell/RouteAutoRefresh";
import type { QnaStatus } from "@/db/schema";
import { safeReturnPath } from "@/lib/safe-return-path";
import { isWorkTabsEnabled } from "@/lib/work-tabs-rollout";

type QnaReply = NonNullable<Awaited<ReturnType<typeof getQnaThreadIncludingTrash>>>["replies"][number];

export const metadata = { title: "1:1 질문" };

export default async function QnaThreadPage({
  params,
  searchParams,
}: {
  params: Promise<{ threadId: string }>;
  searchParams: Promise<{ returnTo?: string; from?: string }>;
}) {
  const session = await getActiveAuthSession();
  if (!session?.user) return redirectPage("/login");

  const { threadId } = await params;
  const query = await searchParams;
  // 알림 room이 "그린 뒤의 변경"을 따라잡는 기준 시각.
  const renderedAt = new Date().getTime();
  const returnTo = safeReturnPath(query.returnTo, "/dashboard/qna");
  const thread = await getQnaThreadIncludingTrash(threadId);
  if (!thread) {
    if (!isWorkTabsEnabled(session.user.role)) return redirectPage("/dashboard/qna");
    return (
      <PageFrame width="doc">
        <WorkRouteUnavailable />
        <PageHeader title="대화를 찾을 수 없습니다" titleOnMobile />
        <Link href={returnTo} className={buttonClassName({ variant: "outline", className: "self-start" })}>목록으로</Link>
      </PageFrame>
    );
  }

  const isAdmin = session.user.role === "admin";
  const restoreUnavailable = Boolean(thread.deletedAt) || (isAdmin && !await findStudentTarget(thread.studentId));
  const status = thread.status as QnaStatus;

  // 업무함에서 연 질문에 답하면(답변 대기가 아니게 되면) 업무함 순서의 다음 미답변 질문으로 이어 준다(캔버스 UxReview1120Admin ①).
  // Q&A 목록·알림에서 연 경우(from=work 없음)에는 보이지 않는다.
  let queueNext: QueueNext | undefined;
  if (isAdmin && query.from === "work" && status !== "OPEN" && !thread.deletedAt) {
    const open = await getOpenQnaQueue().catch(() => null);
    if (open) {
      const { remaining, next } = getNextOpenThread(open, threadId);
      queueNext = {
        remaining,
        queueHref: returnTo,
        next: next
          ? {
              href: buildQnaQueueHref(next.id, returnTo),
              label: `${next.studentName?.trim() || next.studentEmail?.split("@")[0] || "이름 미등록"} · ${next.title}`,
            }
          : null,
      };
    }
  }

  const studentName =
    thread.studentName ?? thread.studentEmail?.split("@")[0] ?? "학생";

  return (
    <WorkPage role={session.user.role} actorId={session.user.id!} pathname={`/dashboard/qna/${encodeURIComponent(threadId)}`} title={thread.title} skeleton="qna-thread" readAt={renderedAt} params={query} restoreUnavailable={restoreUnavailable}>
      <DiscussionFrame question>
        {/* 다른 창의 답글·상태 변경을 새로고침 없이 바로 받는다. 알림이 끊겨도 30초 재조회로 따라온다. */}
        <CollabNotifyRefresh topic="qna" id={threadId} since={renderedAt} />
        <RouteAutoRefresh />
        <ThreadDetailClient
          threadId={threadId}
          status={status}
          version={thread.version}
          deletedAt={thread.deletedAt?.toISOString() ?? null}
          restoreLocked={thread.restoreLocked}
          replies={thread.replies.map((r: QnaReply) => ({
            ...r,
            authorRole: r.authorRole ?? null,
          }))}
          isAdmin={isAdmin}
          isAuthor={!isAdmin && thread.studentId === session.user.id}
          actorId={session.user.id!}
          title={thread.title}
          studentName={studentName}
          studentHref={isAdmin ? buildAdminStudentDetailHref(thread.studentId, "qna") : null}
          createdAt={thread.createdAt?.toISOString() ?? null}
          returnTo={returnTo}
          backToWorkQueue={returnTo === ADMIN_WORK_QUEUE_PATH}
          queueNext={queueNext}
          // 업무함 "답하기"로 연 답변 대기 질문은 답글 칸을 바로 연다. 학생 시선이면 role이 학생이라 해당하지 않는다.
          openReply={isAdmin && query.from === "work" && status === "OPEN" && !thread.deletedAt}
          guideAnchor={thread.guideAnchor}
        />
      </DiscussionFrame>
    </WorkPage>
  );
}
