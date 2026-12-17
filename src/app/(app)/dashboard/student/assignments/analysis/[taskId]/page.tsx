/**
 * @file src/app/(app)/dashboard/student/assignments/analysis/[taskId]/page.tsx
 * @description 믹스셋 분석 쓰기·고치기(AnalysisWrite·MobileAnalysisWrite 보드). 학생 본인의 분석 과제만 연다.
 */
import Link from "next/link";
import { redirect } from "next/navigation";
import { MobileTopBar } from "@/components/app-shell/AppSidebar";
import { AssignmentBrief } from "@/components/student-portal/AssignmentBrief";
import { MixAnalysisWriteForm } from "@/components/student-portal/MixAnalysisWriteForm";
import { findSubmittedAnalysisForAdmin, getMyAssignmentTask } from "@/lib/actions/assignmentTasks";
import { AnalysisLayout } from "@/components/student-portal/AnalysisLayout";
import { isSubmissionEditLocked } from "@/lib/assignment-submission";
import { missingWhenAccessDenied } from "@/lib/access-denied-as-missing";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { formatKst } from "@/lib/kst-format";
import { STUDENT_LEGACY_REDIRECTS } from "@/lib/legacy-dashboard-routes";
import { isAdminWorkspaceEnabled } from "@/lib/work-tabs-rollout";
import { safeReturnPath } from "@/lib/safe-return-path";

export const metadata = { title: "믹스셋 분석" };

const LIST_HREF = STUDENT_LEGACY_REDIRECTS.assignments;

function detailHref(assignmentId: string, returnTo: string): string {
  return `/dashboard/student/assignments/${encodeURIComponent(assignmentId)}?returnTo=${encodeURIComponent(returnTo)}`;
}

export default async function MixAnalysisWritePage({
  params,
  searchParams,
}: {
  params: Promise<{ taskId: string }>;
  searchParams: Promise<{ returnTo?: string; student?: string }>;
}) {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) redirect("/login");
  const [{ taskId }, query] = await Promise.all([params, searchParams]);
  // 들어온 화면(홈 할 일·캘린더)으로 돌아간다. 없으면 과제 목록이다. 위치 줄은 계층(과제)을 그대로 보인다.
  const backHref = safeReturnPath(query.returnTo, LIST_HREF);
  const back = { href: backHref, label: backHref === LIST_HREF ? "과제 목록으로" : "이전 화면으로" };
  if (isAdminWorkspaceEnabled(session.user.role)) {
    const submitted = await findSubmittedAnalysisForAdmin(taskId, query.student);
    const backToAdmin = safeReturnPath(query.returnTo, "/dashboard/admin/assignments");
    if (submitted) redirect(`${detailHref(submitted.submissionId, backToAdmin)}&student=${encodeURIComponent(submitted.studentId)}`);
  }
  // 관리자·다른 학생의 과제·없는 과제는 같은 안내로 둔다(DB 일시 오류는 오류 화면의 "다시 시도"로 보낸다).
  const task = session.user.role === "student" ? await missingWhenAccessDenied(getMyAssignmentTask(taskId)) : null;
  const unavailable = !task || task.submissionFormat !== "ANALYSIS"
    ? "분석을 쓸 과제를 찾을 수 없습니다."
    : task.submission && isSubmissionEditLocked(task.submission)
      ? "피드백이 달린 분석은 고칠 수 없습니다."
      : !task.submission && task.closedAt
        ? "Stann이 완료로 처리한 과제라 분석을 낼 수 없습니다."
        : null;

  if (!task || unavailable) {
    return (
      <div className="px-5 pb-8 pt-6 md:px-[clamp(20px,4.5vw,64px)] md:pb-20 md:pt-14">
        <MobileTopBar title="믹스셋 분석" back={back} />
        <div className="flex max-w-[880px] flex-col items-start gap-2 md:mx-auto">
          <h1 className="text-mobile-title font-semibold tracking-display md:text-display">분석을 열 수 없습니다</h1>
          <p className="text-body text-secondary-foreground">{unavailable}</p>
          <Link
            href={task?.submission ? detailHref(task.submission.id, backHref) : backHref}
            className="inline-flex min-h-11 items-center px-1 text-ui font-medium text-foreground hover:bg-plate-key md:fine-hover:min-h-0"
          >
            {task?.submission ? "피드백 보기" : backHref === LIST_HREF ? "과제 목록으로 돌아가기" : "이전 화면으로 돌아가기"}
          </Link>
        </div>
      </div>
    );
  }

  const time = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" } as const;
  const dueLabel = task.dueAt
    ? `${formatKst(task.dueAt, { month: "long", day: "numeric", weekday: "short", ...time })} 마감`
    : "마감 없음";

  return (
    <AnalysisLayout
      topBar={<MobileTopBar title="믹스셋 분석" back={back} />}
      listHref={LIST_HREF}
      title={task.title}
      dueLabel={dueLabel}
      brief={task.descriptionHtml ? <AssignmentBrief html={task.descriptionHtml} open className="hidden max-w-[880px] md:block" /> : null}
    >
      <MixAnalysisWriteForm
        key={task.submission?.id ?? task.id}
        task={task}
        actorId={session.user.id}
        dueLabel={dueLabel}
        backHref={backHref}
      />
    </AnalysisLayout>
  );
}
