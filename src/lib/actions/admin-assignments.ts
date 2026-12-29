"use server";

/**
 * 관리자 전체 과제 화면(캔버스 AdminAssignments): 수강 중인 학생 전체(또는 고른 한 명)의
 * 피드백 대기 제출 · 아직 안 낸 과제 · 지난 과제(끝난 제출과 제출 없이 닫은 과제)를 한 번에 읽는다.
 * 쓰기는 하지 않는다. 피드백·확인은 과제 상세가, 과제 내기는 학생 상세 과제 탭 폼이, 완료·삭제는 assignmentTasks action이 맡는다.
 * 관리자가 완료로 처리한 과제는 아직 안 낸 과제에서 뺀다.
 */
import { and, asc, count, eq, inArray, isNotNull, isNull, notExists, sql } from "drizzle-orm";
import { createDbContext, type DbContext, type DrizzleDb } from "@/db/client";
import { assignmentRecurrences, assignments, assignmentTasks } from "@/db/schema";
import { requireAdmin } from "@/lib/auth-guard";
import { listActiveStudentProfiles } from "@/lib/active-profile";
import { assignmentAwaitingReview } from "@/lib/assignment-review-query";
import { ensureRecurringAssignmentTasks } from "@/lib/assignment-task-generation";
import { PAST_ROWS_STEP } from "@/lib/past-rows";
import { getUnifiedItemSpaceLabel } from "@/lib/unified-item-normalization";

/** 아직 안 낸 과제의 최대 줄 수. 전체 수는 따로 세고, 넘치면 화면이 알린다. */
const OPEN_TASK_LIMIT = 200;

export type AdminAssignmentStudent = { id: string; label: string };

export type AdminPendingSubmission = {
  id: string;
  studentId: string;
  title: string;
  submittedAt: Date | null;
};

export type AdminOpenTask = {
  id: string;
  studentId: string;
  title: string;
  dueAt: Date | null;
  createdAt: Date;
  /** 정기 과제 회차면 규칙 id(지우기 확인 문구가 달라진다). */
  recurrenceId: string | null;
};

export type AdminPastAssignment = {
  /** 제출이면 제출 id, 제출 없이 닫은 과제면 과제 id. */
  id: string;
  kind: "feedback" | "acknowledged" | "closed";
  studentId: string;
  title: string;
  submittedAt: Date | null;
  /** 제출 없이 닫은 시각. 제출이면 null. */
  closedAt: Date | null;
};

export type AdminAssignmentsOverview = {
  students: AdminAssignmentStudent[];
  /** 필터로 고른 학생. 수강 중인 학생이 아니면 null(전체 학생)이다. */
  selectedStudentId: string | null;
  pending: AdminPendingSubmission[];
  open: AdminOpenTask[];
  /** 아직 안 낸 과제의 전체 수와 그중 마감 지난 수(목록은 앞 200줄). */
  openTotal: number;
  overdueTotal: number;
  /** 지난 과제: 최근 처리 순으로 `pastRows`줄까지, 전체 수는 `pastTotal`. */
  past: AdminPastAssignment[];
  pastTotal: number;
  /** 고른 학생(전체면 수강 중 학생)에게 멈추지 않은 정기 과제가 있는지. "이번 회차 만들기"는 이때만 보인다. */
  hasActiveRecurrences: boolean;
};

function readDb(context: DbContext): DrizzleDb {
  return context.db as unknown as DrizzleDb;
}

const FREE_SUBMISSION_TITLE = "자유 제출";

type PastRow = {
  id: string;
  kind: AdminPastAssignment["kind"];
  student_id: string;
  title: string | null;
  submitted_at: number | null;
  closed_at: number | null;
};

/**
 * 지난 과제: 피드백이 있거나 확인한 제출(자유 제출 포함)과 제출 없이 닫은 과제. 기간 제한은 없다.
 * 처리 시각은 마지막 피드백 작성·수정과 확인 중 늦은 것, 닫은 과제는 닫은 시각이다.
 * 확인한 뒤 학생이 고친 제출은 reviewed_at이 비어 피드백 대기로 돌아가므로 여기 나오지 않는다(assignmentAwaitingReview의 반대 조건).
 */
async function loadPastAssignments(db: DrizzleDb, studentIds: readonly string[], limit: number): Promise<{ rows: AdminPastAssignment[]; total: number }> {
  const past = sql`
    WITH owners AS (SELECT value AS id FROM json_each(${JSON.stringify(studentIds)})),
    fb AS (
      SELECT f.assignment_id, max(coalesce(f.updated_at, f.created_at, 0)) AS last_at
      FROM feedbacks AS f
      GROUP BY f.assignment_id
    ),
    past AS (
      SELECT a.id, CASE WHEN fb.assignment_id IS NULL THEN 'acknowledged' ELSE 'feedback' END AS kind,
        a.student_id, t.title, a.submitted_at, NULL AS closed_at,
        max(coalesce(a.reviewed_at, 0), coalesce(fb.last_at, 0)) AS done_at
      FROM assignments AS a
      LEFT JOIN assignment_tasks AS t ON t.id = a.task_id AND t.student_id = a.student_id
      LEFT JOIN fb ON fb.assignment_id = a.id
      WHERE a.student_id IN (SELECT id FROM owners) AND (fb.assignment_id IS NOT NULL OR a.reviewed_at IS NOT NULL)
      UNION ALL
      SELECT c.id, 'closed', c.student_id, c.title, NULL, c.closed_at, c.closed_at
      FROM assignment_tasks AS c
      WHERE c.student_id IN (SELECT id FROM owners) AND c.closed_at IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM assignments AS s WHERE s.task_id = c.id AND s.student_id = c.student_id)
    )`;
  const [rows, [totals]] = await Promise.all([
    db.all<PastRow>(sql`${past} SELECT id, kind, student_id, title, submitted_at, closed_at FROM past ORDER BY done_at DESC, submitted_at DESC, id LIMIT ${limit}`),
    db.all<{ total: number }>(sql`${past} SELECT count(*) AS total FROM past`),
  ]);
  const date = (seconds: number | null) => (seconds === null ? null : new Date(Number(seconds) * 1000));
  return {
    rows: rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      studentId: row.student_id,
      title: row.title ?? FREE_SUBMISSION_TITLE,
      submittedAt: date(row.submitted_at),
      closedAt: date(row.closed_at),
    })),
    total: Number(totals?.total ?? 0),
  };
}

/** 관리자 클릭으로 선택 학생(또는 활성 학생 전체)의 아직 없는 정기 회차를 채운다. */
export async function prepareAssignmentOccurrences(studentId?: string | null): Promise<boolean> {
  await requireAdmin();
  const context = createDbContext();
  const profiles = await listActiveStudentProfiles(readDb(context));
  const ids = profiles.filter((profile) => !studentId || profile.id === studentId).map((profile) => profile.id);
  if (studentId && ids.length === 0) return false;
  const now = new Date();
  for (const id of ids) await ensureRecurringAssignmentTasks(context, id, now);
  return true;
}

export async function getAdminAssignmentsOverview(
  input: { studentId?: string | null; readOnly?: boolean; pastRows?: number } = {},
  now: Date = new Date(),
): Promise<AdminAssignmentsOverview> {
  await requireAdmin();
  const context = createDbContext();
  const db = readDb(context);
  const profiles = await listActiveStudentProfiles(db);
  const students = profiles
    .map((profile) => ({ id: profile.id, label: getUnifiedItemSpaceLabel(profile) }))
    .sort((a, b) => a.label.localeCompare(b.label, "ko"));
  const selectedStudentId = input.studentId && students.some((student) => student.id === input.studentId)
    ? input.studentId
    : null;
  const ids = selectedStudentId ? [selectedStudentId] : students.map((student) => student.id);
  if (ids.length === 0) return { students, selectedStudentId, pending: [], open: [], openTotal: 0, overdueTotal: 0, past: [], pastTotal: 0, hasActiveRecurrences: false };

  // 학생 과제 화면과 같이, 진행 중인 정기 과제의 아직 없는 회차를 먼저 만든다(학생이 과제 화면을 열기 전에도 보이게).
  if (!input.readOnly) {
    for (const id of ids) await ensureRecurringAssignmentTasks(context, id, now);
  }

  // 학생 id 목록을 bind한다. 수강 중 학생은 D1 bind 제한(100)보다 훨씬 적지만, 넘치면 앞 90명만 읽어 오류 대신 일부를 보인다.
  const owners = ids.slice(0, 90);
  const submissionColumns = {
    id: assignments.id,
    studentId: assignments.studentId,
    title: sql<string | null>`${assignmentTasks.title}`,
    submittedAt: assignments.submittedAt,
  };

  const openCondition = and(
    inArray(assignmentTasks.studentId, owners),
    isNull(assignmentTasks.closedAt),
    notExists(db.select({ id: assignments.id }).from(assignments).where(and(eq(assignments.taskId, assignmentTasks.id), eq(assignments.studentId, assignmentTasks.studentId)))),
  );

  const [pendingRows, openRows, [openTotals], past, activeRules] = await Promise.all([
    db
      .select(submissionColumns)
      .from(assignments)
      .leftJoin(assignmentTasks, and(eq(assignmentTasks.id, assignments.taskId), eq(assignmentTasks.studentId, assignments.studentId)))
      .where(and(inArray(assignments.studentId, owners), isNotNull(assignments.submittedAt), assignmentAwaitingReview(db)))
      .orderBy(asc(assignments.submittedAt)),
    db
      .select({
        id: assignmentTasks.id,
        studentId: assignmentTasks.studentId,
        title: assignmentTasks.title,
        dueAt: assignmentTasks.dueAt,
        createdAt: assignmentTasks.createdAt,
        recurrenceId: assignmentTasks.recurrenceId,
      })
      .from(assignmentTasks)
      .where(openCondition)
      // 마감이 있는 과제를 마감이 가까운(지난) 순으로 먼저, 마감 없는 과제는 낸 순서로 뒤에 둔다.
      .orderBy(sql`${assignmentTasks.dueAt} IS NULL`, asc(assignmentTasks.dueAt), asc(assignmentTasks.createdAt))
      .limit(OPEN_TASK_LIMIT),
    db
      .select({
        total: count(),
        overdue: sql<number>`COALESCE(SUM(${assignmentTasks.dueAt} * 1000 < ${now.getTime()}), 0)`.mapWith(Number),
      })
      .from(assignmentTasks)
      .where(openCondition),
    loadPastAssignments(db, owners, input.pastRows ?? PAST_ROWS_STEP),
    db
      .select({ id: assignmentRecurrences.id })
      .from(assignmentRecurrences)
      .where(and(inArray(assignmentRecurrences.studentId, owners), isNull(assignmentRecurrences.pausedAt)))
      .limit(1),
  ]);

  const toSubmission = (row: (typeof pendingRows)[number]): AdminPendingSubmission => ({
    id: row.id,
    studentId: row.studentId,
    title: row.title ?? FREE_SUBMISSION_TITLE,
    submittedAt: row.submittedAt,
  });
  return {
    students,
    selectedStudentId,
    pending: pendingRows.map(toSubmission),
    open: openRows,
    openTotal: openTotals?.total ?? 0,
    overdueTotal: openTotals?.overdue ?? 0,
    past: past.rows,
    pastTotal: past.total,
    hasActiveRecurrences: activeRules.length > 0,
  };
}
