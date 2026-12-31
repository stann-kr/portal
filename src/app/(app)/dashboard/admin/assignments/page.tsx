import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { isAdminWorkspaceEnabled } from "@/lib/work-tabs-rollout";
/**
 * 관리자 전체 과제(캔버스 AdminAssignments, 2026-11-23). 사이드바 "과제"와 업무함 피드백 대기의 "전체 과제"가 이 화면으로 온다.
 * 수강 중인 학생 전체(또는 `?student=`로 고른 한 명)의 피드백 대기 · 아직 안 낸 과제 · 지난 과제를 한 화면에 둔다.
 * 지난 과제는 끝난 제출과 제출 없이 닫은 과제를 최근 처리한 순으로 기간 제한 없이 보이고, `?past=`만큼 펼친다.
 * "과제 내기"는 학생을 골라 둔 상태면 그 학생 과제 탭의 폼을 바로 열고, 전체 학생이면 대상 고르기 화면을 연다.
 * 아직 안 낸 과제는 줄 끝에서 제출 없이 닫기·삭제를 한다(캔버스 FlowGaps1123 ①). 줄은 학생 과제 탭의 그 과제로 간다.
 */
import Link from "@/components/ui/app-link";
import { redirectPage } from "@/components/student-view/redirect-page";
import { MobileTopBar } from "@/components/app-shell/AppSidebar";
import { RouteAutoRefresh } from "@/components/app-shell/RouteAutoRefresh";
import { ADMIN_ASSIGNMENT_PICKER_HREF, ADMIN_ASSIGNMENTS_HREF } from "@/components/app-shell/navigation";
import { PrepareOccurrencesButton } from "@/components/admin/assignments/PrepareOccurrencesButton";
import { ActivityLayout, ActivitySection, SUBMISSION_ROW as ROW_CLASS } from "@/components/admin/ActivityLayout";
import { WORK_ACTION_CLASS } from "@/components/admin-portal/WorkQueueLayout";
import { AdminOpenTaskList } from "@/components/admin/assignments/AdminOpenTaskList";
import {
  LedgerEmptyRow,
} from "@/components/student-portal/today/HomeSection";
import { PastMoreLink } from "@/components/ui/past-more-link";
import { TruncatedNote } from "@/components/ui/truncated-note";
import { getAdminAssignmentsOverview, type AdminPastAssignment } from "@/lib/actions/admin-assignments";
import { buildAssignmentQueueHref } from "@/lib/admin-work-queue";
import { buildAdminAssignmentComposeHref } from "@/lib/admin-create-links";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { toKstDateInputValue } from "@/lib/date-input";
import { formatKstDot } from "@/lib/kst-format";
import { firstSearchValue } from "@/lib/portal-location";
import { cookies } from "next/headers";
import { ADMIN_LIST_FILTER_COOKIES, resolveRememberedStudent } from "@/lib/admin-list-filter-memory";
import { adminListHref, parsePastRows, PAST_ROWS_STEP } from "@/lib/past-rows";
import { STATUS_TONE_DOT_CLASS_NAMES, type PortalStatusTone } from "@/lib/portal-status";
import { getRequestNow } from "@/lib/request-time";
import { assignmentTaskAnchorId, buildAdminStudentDetailHref } from "@/lib/student-space-routes";
import { cn } from "@/lib/utils";

export const metadata = { title: "과제" };

const DAY_MS = 24 * 60 * 60 * 1000;

/** 지난 과제 줄의 상태(디깅 줄의 "피드백 남김"·"확인함"과 같은 말과 점). */
const PAST_STATUS: Record<AdminPastAssignment["kind"], { label: string; tone: PortalStatusTone }> = {
  feedback: { label: "피드백 남김", tone: "success" },
  acknowledged: { label: "확인함", tone: "success" },
  closed: { label: "제출 없이 닫음", tone: "neutral" },
};

function RowStudent({ children }: { children: string }) {
  return <span className="truncate text-ui text-secondary-foreground @min-[680px]:order-first @min-[680px]:w-32 @min-[680px]:shrink-0">{children}</span>;
}

function RowTitle({ children }: { children: string }) {
  return <span className="min-w-0 basis-full max-sm:line-clamp-2 max-sm:break-words sm:truncate text-md font-medium @min-[680px]:flex-1 @min-[680px]:basis-auto @min-[680px]:text-body">{children}</span>;
}

/** 아직 안 낸 과제의 상태: 마감 지남 · 오늘/내일 마감(KST 날짜 기준) · 진행 중 · 마감 없음. */
function openTaskStatus(dueAt: Date | null, now: Date): { tone: PortalStatusTone; label: string } {
  if (!dueAt) return { tone: "neutral", label: "마감 없음" };
  if (dueAt.getTime() < now.getTime()) return { tone: "destructive", label: "마감 지남" };
  const days = Math.round((Date.parse(toKstDateInputValue(dueAt)) - Date.parse(toKstDateInputValue(now))) / DAY_MS);
  if (days <= 0) return { tone: "warning", label: "오늘 마감" };
  if (days === 1) return { tone: "warning", label: "내일 마감" };
  return { tone: "neutral", label: "진행 중" };
}

export default async function AdminAssignmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ student?: string | string[]; past?: string | string[] }>;
}) {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");
  if (session.user.role !== "admin") return redirectPage("/dashboard/student");

  const params = await searchParams;
  const referenceTime = new Date(getRequestNow());
  const now = referenceTime.getTime();
  const work = isAdminWorkspaceEnabled(session.user.role);
  const pastRows = parsePastRows(firstSearchValue(params.past));
  const { students, selectedStudentId, pending, open, openTotal, overdueTotal, past, pastTotal, hasActiveRecurrences } = await getAdminAssignmentsOverview(
    { readOnly: work, pastRows, studentId: resolveRememberedStudent(firstSearchValue(params.student), (await cookies()).get(ADMIN_LIST_FILTER_COOKIES.assignments)?.value) },
    referenceTime,
  );
  const labels = new Map(students.map((student) => [student.id, student.label]));
  const label = (id: string) => labels.get(id) ?? "학생";
  const returnTo = adminListHref(ADMIN_ASSIGNMENTS_HREF, selectedStudentId, pastRows);
  const selectedLabel = selectedStudentId ? label(selectedStudentId) : null;
  const compose = selectedStudentId
    ? { href: buildAdminAssignmentComposeHref(selectedStudentId, returnTo), label: `${selectedLabel} 과제 내기` }
    : { href: ADMIN_ASSIGNMENT_PICKER_HREF, label: "과제 내기" };
  return (
    <WorkPage feature="admin" role={session.user.role} actorId={session.user.id}
      pathname={ADMIN_ASSIGNMENTS_HREF} title="과제" skeleton="assignment-list" params={params} readAt={now}>
    <ActivityLayout kind="assignments" data={{ students, selectedStudentId, compose, totals: [pending.length, overdueTotal, openTotal] }}>
      <MobileTopBar title="과제" create />
      {/* 학생이 제출하거나 다른 화면에서 피드백하면 돌아올 때 목록을 다시 받는다. */}
      <RouteAutoRefresh />
      <ActivitySection id="admin-pending-heading" count={pending.length}>
        {pending.length === 0 ? (
          <LedgerEmptyRow>피드백 대기가 없습니다. 모든 제출을 처리했습니다.</LedgerEmptyRow>
        ) : (
          <ul>
            {pending.map((submission) => {
              const submitted = formatKstDot(submission.submittedAt, { referenceTime });
              return (
                <li key={submission.id}>
                  {/* 업무함과 같이 피드백·확인 뒤 다음 피드백 대기로 이어 주고, 끝나면 이 화면으로 돌아온다. */}
                  <Link href={buildAssignmentQueueHref(submission.id, returnTo, submission.studentId)} className={ROW_CLASS}>
                    <RowTitle>{submission.title}</RowTitle>
                    <RowStudent>{label(submission.studentId)}</RowStudent>
                    <span className="label-ko shrink-0 text-muted-foreground @max-[680px]:-ml-1.5 @max-[680px]:before:mr-1.5 @max-[680px]:before:content-['·']">{submitted ? `${submitted} 제출` : "제출일 미정"}</span>
                    {/* 줄 전체가 링크라 키는 모양만 업무함과 같다. */}
                    <span className={cn(WORK_ACTION_CLASS, "@max-[680px]:sr-only")}>피드백 쓰기</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </ActivitySection>

      <ActivitySection id="admin-open-heading" count={openTotal}>
        {work && hasActiveRecurrences ? <PrepareOccurrencesButton key={selectedStudentId ?? "all"} studentId={selectedStudentId} /> : null}
        {open.length === 0 ? (
          <LedgerEmptyRow>낸 과제를 모두 제출했습니다.</LedgerEmptyRow>
        ) : (
          <AdminOpenTaskList
            rows={open.map((task) => ({
              id: task.id,
              studentId: task.studentId,
              studentLabel: label(task.studentId),
              title: task.title,
              dueLabel: task.dueAt ? formatKstDot(task.dueAt, { weekday: true, referenceTime }) : null,
              status: openTaskStatus(task.dueAt, referenceTime),
              recurring: task.recurrenceId !== null,
              href: `${buildAdminStudentDetailHref(task.studentId, "assignments")}#${assignmentTaskAnchorId(task.id)}`,
            }))}
          />
        )}
        {openTotal > open.length ? <TruncatedNote>마감이 가까운 {open.length}개만 보입니다. 학생을 골라 좁히면 나머지도 볼 수 있습니다.</TruncatedNote> : null}
      </ActivitySection>

      <ActivitySection id="admin-past-heading" count={pastTotal}>
        {past.length === 0 ? (
          <LedgerEmptyRow>아직 확인하거나 닫은 과제가 없습니다.</LedgerEmptyRow>
        ) : (
          <ul>
            {past.map((item) => {
              const status = PAST_STATUS[item.kind];
              const when = formatKstDot(item.kind === "closed" ? item.closedAt : item.submittedAt, { referenceTime });
              return (
                <li key={`${item.kind}:${item.id}`}>
                  <Link
                    href={item.kind === "closed"
                      ? `${buildAdminStudentDetailHref(item.studentId, "assignments")}#${assignmentTaskAnchorId(item.id)}`
                      : `/dashboard/student/assignments/${encodeURIComponent(item.id)}?student=${encodeURIComponent(item.studentId)}&returnTo=${encodeURIComponent(returnTo)}`}
                    className={ROW_CLASS}
                  >
                    <RowTitle>{item.title}</RowTitle>
                    <RowStudent>{label(item.studentId)}</RowStudent>
                    <span className="label-ko shrink-0 text-muted-foreground @max-[680px]:-ml-1.5 @max-[680px]:before:mr-1.5 @max-[680px]:before:content-['·'] @min-[680px]:w-26">{when ? `${when} ${item.kind === "closed" ? "닫음" : "제출"}` : "제출일 미정"}</span>
                    <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-ui text-secondary-foreground @max-[680px]:ml-auto @min-[680px]:w-28">
                      <span aria-hidden="true" className={cn("size-1.5 shrink-0", STATUS_TONE_DOT_CLASS_NAMES[status.tone])} />
                      {status.label}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        <PastMoreLink label="지난 과제" rows={pastRows} shown={past.length} total={pastTotal}
          nextHref={adminListHref(ADMIN_ASSIGNMENTS_HREF, selectedStudentId, pastRows + PAST_ROWS_STEP)} />
      </ActivitySection>
    </ActivityLayout>
    </WorkPage>
  );
}
