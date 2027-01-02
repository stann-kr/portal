import { RouteAutoRefresh } from "@/components/app-shell/RouteAutoRefresh";
import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { WorkRouteUnavailable } from "@/components/app-shell/tabs/RouteEntry";
import { isAdminWorkspaceEnabled } from "@/lib/work-tabs-rollout";
import { getRequestNow } from "@/lib/request-time";
import { sanitizeHtml } from "@/lib/sanitize-html";
import { buttonClassName } from "@/components/ui/button";
import { PageFrame, PageHeader } from "@/components/ui/page-frame";
import { adminReturnLabel } from "@/components/student-portal/SubmissionLayout";
/**
 * @file src/app/(app)/dashboard/student/assignments/[id]/page.tsx
 * @description 과제 상세 페이지(AssignmentDetail·MobileAssignment 보드). 과제 설명·제출(플레이어·글) + 피드백 (Server Component).
 * 데이터 패칭과 소유권 확인은 서버에서 처리하고, 화면 배치와 상호작용은 클라이언트 컴포넌트로 위임합니다.
 */
import Link from "@/components/ui/app-link";
import { redirectPage } from "@/components/student-view/redirect-page";
import { getAssignmentById, getPendingFeedbackAssignments } from "@/lib/actions/assignments";
import { getFeedbacksByAssignment } from "@/lib/actions/feedbacks";
import { getStudentById } from "@/lib/actions/students";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { missingWhenAccessDenied } from "@/lib/access-denied-as-missing";
import { AssignmentDetailClient } from "./AssignmentDetailClient";
import { formatKst } from "@/lib/kst-format";
import { safeReturnPath } from "@/lib/safe-return-path";
import { describeAssignmentSubmission, getUnifiedItemSpaceLabel } from "@/lib/unified-item-normalization";
import { isLateSubmission, isSubmissionSettled } from "@/lib/assignment-submission";
import { buildAssignmentQueueHref, getNextPendingAssignment } from "@/lib/admin-work-queue";
import type { QueueNext } from "@/components/admin/assignments/AssignmentReviewControls";
import { ASSIGNMENT_FORMAT_LABELS } from "@/lib/assignment-recurrence";
import { buildAdminStudentDetailHref } from "@/lib/student-space-routes";
import { parseStoredMixAnalysis } from "@/lib/mix-analysis";
import { submissionBasis } from "@/lib/submission-basis";

export type AssignmentFeedback = Awaited<
  ReturnType<typeof getFeedbacksByAssignment>
>[number];

export const metadata = { title: "과제 피드백" };

export default async function AssignmentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ returnTo?: string; from?: string; student?: string }>;
}) {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");

  const { id: assignmentId } = await params;
  const isAdmin = session.user.role === "admin";
  const fallback = isAdmin ? "/dashboard/admin?section=work" : "/dashboard/student?section=workspace&view=assignments";
  const query = await searchParams;
  const returnTo = safeReturnPath(query.returnTo, fallback);
  // 업무함에서 열었으면(from=work) 피드백·확인 뒤 다음 피드백 대기로 이어 준다.
  const fromWorkQueue = isAdmin && query.from === "work";

  // 다른 학생의 과제와 없는 과제를 같은 화면으로 처리해 존재 여부를 드러내지 않는다.
  // 권한 거부만 없는 과제로 바꾼다. DB 일시 오류까지 "찾을 수 없습니다"로 보이면 다시 시도할 길이 없다.
  const assignment = await missingWhenAccessDenied(getAssignmentById(assignmentId, query.student));
  const student = isAdmin && assignment ? await getStudentById(assignment.studentId) : null;
  if (!assignment || (isAdminWorkspaceEnabled(session.user.role) && !student)) {
    return (
      <PageFrame width="list">
        <WorkRouteUnavailable />
        <PageHeader title="과제를 찾을 수 없습니다" titleOnMobile />
        <Link
          href={returnTo}
          className={buttonClassName({ variant: "outline", className: "self-start" })}
        >
          이전 화면으로 돌아가기
        </Link>
      </PageFrame>
    );
  }

  const [fb, pendingQueue] = await Promise.all([
    getFeedbacksByAssignment(assignmentId),
    fromWorkQueue ? getPendingFeedbackAssignments().catch(() => null) : Promise.resolve(null),
  ]);

  const feedbackList = fb.map((f: AssignmentFeedback) => ({
    id: f.id,
    timeMarker: f.timeMarker,
    timeMarkerEnd: f.timeMarkerEnd,
    content: f.content,
    createdAt: f.createdAt,
    updatedAt: f.updatedAt,
  }));

  const time = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" } as const;
  const submittedLabel = assignment.submittedAt
    ? `${formatKst(assignment.submittedAt, { year: "numeric", month: "long", day: "numeric", ...time })} 제출`
    : "제출일 미정";
  const submittedLabelShort = assignment.submittedAt
    ? `${formatKst(assignment.submittedAt, { month: "long", day: "numeric", ...time })} 제출`
    : "제출일 미정";
  const task = assignment.task;
  const dueLabel = task?.dueAt
    ? `${formatKst(task.dueAt, { month: "long", day: "numeric", weekday: "short", ...time })} 마감`
    : null;
  let queueNext: QueueNext | undefined;
  if (pendingQueue && isSubmissionSettled({ feedbackCount: fb.length, reviewedAt: assignment.reviewedAt })) {
    const { remaining, next } = getNextPendingAssignment(pendingQueue, assignmentId);
    queueNext = {
      remaining,
      queueHref: fallback,
      next: next
        ? {
            href: buildAssignmentQueueHref(next.id, returnTo),
            label: `${next.studentName?.trim() || next.studentEmail.split("@")[0] || "이름 미등록"} · ${describeAssignmentSubmission(next)}`,
          }
        : null,
    };
  }
  const spaceLink = student
    ? { href: buildAdminStudentDetailHref(student.id, "assignments"), label: getUnifiedItemSpaceLabel(student) }
    : undefined;

  const title = describeAssignmentSubmission({ mediaUrl: assignment.mediaUrl, taskTitle: task?.title });
  return (
    <WorkPage feature="admin" role={session.user.role} actorId={session.user.id}
      pathname={`/dashboard/student/assignments/${encodeURIComponent(assignmentId)}`} params={query}
      studentId={assignment.studentId} title={student ? `${getUnifiedItemSpaceLabel(student)} · ${title}` : title} skeleton="assignment" readAt={getRequestNow()}>
    <RouteAutoRefresh />
    <AssignmentDetailClient
      key={assignmentId}
      assignmentId={assignmentId}
      actorId={session.user.id}
      mediaUrl={assignment.mediaUrl}
      textHtml={assignment.textHtml ? sanitizeHtml(assignment.textHtml) : null}
      savedAt={assignment.updatedAt ?? assignment.submittedAt}
      submissionBasis={submissionBasis(assignment)}
      // 과제가 지워져 자유 제출로 남은 분석도 제출에 저장된 분석을 그대로 보인다.
      analysis={!task || task.submissionFormat === "ANALYSIS" ? parseStoredMixAnalysis(assignment.analysisJson) : null}
      task={task ? {
        id: task.id,
        title: task.title,
        descriptionHtml: sanitizeHtml(task.descriptionHtml),
        formatLabel: ASSIGNMENT_FORMAT_LABELS[task.submissionFormat],
        dueLabel,
        late: isLateSubmission(task.dueAt, assignment.submittedAt),
      } : null}
      feedbackList={feedbackList}
      reviewedAt={assignment.reviewedAt}
      isAdmin={isAdmin}
      deleteReturnTo={!isAdmin && assignment.studentId === session.user.id ? returnTo : undefined}
      title={title}
      submittedLabel={submittedLabel}
      submittedLabelShort={submittedLabelShort}
      // 위치 표시는 계층(학생: 과제 목록), 위쪽 막대의 뒤로는 들어온 화면(returnTo)이다.
      breadcrumb={isAdmin ? { href: returnTo, label: adminReturnLabel(returnTo) } : { href: fallback, label: "과제" }}
      returnTo={returnTo}
      spaceLink={spaceLink}
      queueNext={queueNext}
    />
    </WorkPage>
  );
}
