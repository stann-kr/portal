/**
 * @file src/lib/actions/assignmentTasks.ts
 * @description 관리자가 내는 과제(한 번·정기)와 학생의 과제별 제출 서버 액션.
 *
 * 경계
 * - 관리자 action은 requireStudentTarget으로 대상 학생을 검증하고, 모든 UPDATE·DELETE를 id와 student_id로 함께 좁힌다.
 * - 학생 action은 session 학생의 과제·제출만 읽고 쓴다.
 *
 * 결정
 * - 제출이 있는 과제는 제목·설명·마감만 바꿀 수 있고 제출 형식은 바꿀 수 없다(이미 낸 제출이 형식과 어긋나지 않게).
 * - 규칙을 멈추거나 바꾸거나 지우면 아직 마감 전이고 제출이 없는(완료하지 않은) 회차만 지우고 다시 만들며,
 *   마감이 지났거나 제출됐거나 완료한 회차는 그대로 둔다. 규칙을 지우면 남은 회차는 한 번 과제처럼 남는다.
 * - 정기 과제 회차도 하나씩 지울 수 있다. 지운 날짜는 assignment_occurrence_skips에 남겨 다시 만들지 않는다.
 * - 완료(closed_at)는 제출이 없는 과제에만 둔다. 완료한 과제는 학생이 제출할 수 없고 다시 열면 원래대로 돌아간다.
 * - 과제를 지워도 제출은 자유 제출로 남는다(task_id ON DELETE SET NULL). 분석이면 분석 본문도 그대로 보이고 고칠 수 있다.
 * - 학생 제출 수정은 피드백이 달리기 전까지만 허용하고, 확인과 수정을 한 UPDATE로 처리한다.
 */
"use server";

import { isReadOnlyRequest } from "@/lib/request-write-gate";
import { STUDENT_VIEW_WRITE_MESSAGE } from "@/lib/student-view";
import { revalidatePath } from "next/cache";
import { and, asc, count, desc, eq, exists, isNotNull, isNull, notExists, sql } from "drizzle-orm";
import { createDbContext, type DbContext, type DrizzleDb } from "@/db/client";
import { assignmentRecurrences, assignmentTasks, assignments, feedbacks } from "@/db/schema";
import { findStudentTarget, requireAdmin, requireAuth, requireStudentTarget, type AuthSession } from "@/lib/auth-guard";
import {
  CREATION_OPERATION_FIELD,
  deriveCreationResourceId,
  resolveCreationOperationId,
} from "@/lib/creation-operation";
import { parseKstDateTimeInput } from "@/lib/date-input";
import {
  firstOpenNoDueOccurrenceDate,
  fromStoredAssignmentFormat,
  toStoredAssignmentFormat,
  validateRecurrenceSchedule,
  weekdayMaskFromList,
  type AssignmentSubmissionFormatValue,
} from "@/lib/assignment-recurrence";
import {
  ASSIGNMENT_DESCRIPTION_MAX_LENGTH,
  ASSIGNMENT_TITLE_MAX_LENGTH,
  FEEDBACK_LOCKED_EDIT_ERROR,
  normalizePlainTextField,
  parseSubmissionFormat,
  validateSubmissionPayload,
} from "@/lib/assignment-submission";
import { assignmentContentIs, assignmentHasNoFeedback } from "@/lib/assignment-review-query";
import {
  isStaleBasis,
  SUBMISSION_BASIS_FIELD,
  SUBMISSION_EDIT_CONFLICT_ERROR,
  submissionBasis,
  TASK_BASIS_FIELD,
  taskBasis,
} from "@/lib/submission-basis";
import { ensureRecurringAssignmentTasks } from "@/lib/assignment-task-generation";
import { pushMessages } from "@/lib/push/messages";
import { notifyPush } from "@/lib/push/notify";
import { isSilentPush } from "@/lib/push/silent";
import { deleteSubmittedAssignmentDraft, loadTaskDraftTimes } from "@/lib/assignment-draft-store";
import { freeSubmissionDraftKey } from "@/lib/assignment-drafts";
import {
  DOCUMENT_CONDITIONAL_WRITE_SENTINEL,
  executeDocumentStatementsAtomically,
} from "@/lib/document-lifecycle-atomic";

// ───────────────────────────────────────────────
// 타입
// ───────────────────────────────────────────────

export type AssignmentTaskSubmission = {
  id: string;
  mediaUrl: string | null;
  textHtml: string | null;
  /** 믹스셋 분석 과제의 분석(JSON). 다른 형식이면 null. */
  analysisJson: string | null;
  submittedAt: Date | null;
  updatedAt: Date | null;
  /** Stann이 피드백 없이 확인함으로 표시한 시각. 없으면 null */
  reviewedAt: Date | null;
  feedbackCount: number;
};

export type AssignmentTaskItem = {
  id: string;
  title: string;
  descriptionHtml: string;
  submissionFormat: AssignmentSubmissionFormatValue;
  dueAt: Date | null;
  occurrenceDate: string | null;
  recurrenceId: string | null;
  /** 관리자가 제출 없이 끝낸 시각(완료). 완료한 과제는 제출할 수 없다. */
  closedAt: Date | null;
  version: number;
  createdAt: Date;
  submission: AssignmentTaskSubmission | null;
  /**
   * 학생 본인 목록에서만: 제출 전(또는 제출 뒤 고치는 중) 계정에 임시 저장한 글의 마지막 시각.
   * 제출보다 오래된 사본과 관리자 조회에는 없다(관리자는 제출한 글만 본다).
   */
  draftSavedAt?: Date | null;
};

export type AssignmentRecurrenceItem = {
  id: string;
  title: string;
  descriptionHtml: string;
  submissionFormat: AssignmentSubmissionFormatValue;
  startDate: string;
  intervalWeeks: number;
  weekdays: number;
  dueTime: string;
  hasDue: boolean;
  endDate: string | null;
  maxOccurrences: number | null;
  pausedAt: Date | null;
  version: number;
};

export type AssignmentTaskActionState = {
  error?: string;
  success?: boolean;
  id?: string;
  /** 같은 과제를 함께 받은 다른 학생 수(지금 학생 제외). */
  alsoCount?: number;
  /** 화면을 연 뒤 과제나 제출이 다른 곳에서 바뀌어 저장하지 않았다. */
  changed?: true;
};
export type AssignmentTaskMutationResult = { success: true } | { success: false; error: string };

// ───────────────────────────────────────────────
// 공통
// ───────────────────────────────────────────────

function readDb(context: DbContext): DrizzleDb {
  return context.db as unknown as DrizzleDb;
}

function epochSeconds(value: Date): number {
  return Math.floor(value.getTime() / 1000);
}

function sameSecond(a: Date | null, b: Date | null): boolean {
  return (a === null ? null : epochSeconds(a)) === (b === null ? null : epochSeconds(b));
}

const CLOSED_TASK_MESSAGE = "Stann이 이 과제를 완료로 처리해 더 제출할 수 없습니다. 다시 내야 하면 Stann에게 말해 주세요.";
const TASK_CHANGED_MESSAGE =
  "과제가 바뀌었습니다. 쓴 내용은 이 화면에 남아 있습니다. 필요한 글을 복사해 두고, 화면을 새로고침해 바뀐 과제와 제출 형식을 확인한 뒤 다시 제출해 주세요.";

function revalidateAssignmentViews(studentId: string) {
  revalidatePath("/dashboard/student");
  revalidatePath("/dashboard/admin");
  revalidatePath(`/dashboard/admin/students/${studentId}`);
}

async function requireStudentSession(): Promise<AuthSession> {
  const session = await requireAuth();
  if (session.user.role !== "student") throw new Error("Student only");
  return session;
}

/**
 * 아직 마감 전이고 제출이 없는 정기 회차를 지우는 statement. 완료한 회차는 관리자가 끝낸 것이라 남긴다.
 * 마감 없는 회차(due_at NULL)는 그날 23:59 경계가 지나지 않은 회차를 지운다(회차 생성과 같은 경계).
 */
function deleteOpenUnsubmittedOccurrencesStatement(recurrenceId: string, studentId: string, now: Date) {
  return {
    query:
      "DELETE FROM assignment_tasks WHERE recurrence_id = ? AND student_id = ? " +
      "AND (due_at > ? OR (due_at IS NULL AND occurrence_date >= ?)) AND closed_at IS NULL " +
      "AND NOT EXISTS (SELECT 1 FROM assignments WHERE assignments.task_id = assignment_tasks.id)",
    params: [recurrenceId, studentId, epochSeconds(now), firstOpenNoDueOccurrenceDate(now)],
  };
}

type TaskContent = {
  title: string;
  descriptionHtml: string;
  submissionFormat: AssignmentSubmissionFormatValue;
};

/** 화면 형식(ANALYSIS 포함)을 DB column 두 개로 나눈다. */
function storedTaskContent({ submissionFormat, ...rest }: TaskContent) {
  return { ...rest, ...toStoredAssignmentFormat(submissionFormat) };
}

function parseTaskContent(formData: FormData): { ok: true; value: TaskContent } | { ok: false; error: string } {
  const rawTitle = formData.get("title");
  const title = typeof rawTitle === "string" ? rawTitle.trim() : "";
  if (!title) return { ok: false, error: "과제 제목을 입력해 주세요." };
  if (title.length > ASSIGNMENT_TITLE_MAX_LENGTH) {
    return { ok: false, error: `과제 제목은 ${ASSIGNMENT_TITLE_MAX_LENGTH}자까지 쓸 수 있습니다.` };
  }
  const description = normalizePlainTextField(formData.get("description"), {
    maxLength: ASSIGNMENT_DESCRIPTION_MAX_LENGTH,
    label: "설명",
  });
  if (!description.ok) return description;
  const submissionFormat = parseSubmissionFormat(formData.get("submissionFormat"));
  if (!submissionFormat) return { ok: false, error: "제출 형식을 골라 주세요." };
  return { ok: true, value: { title, descriptionHtml: description.html, submissionFormat } };
}

/** 마감: 날짜만 고르면 그날 23:59, 시각까지 고르면 그 시각(KST). "마감 없음"을 고르거나 둘 다 비우면 마감 없음. */
function parseOptionalDue(formData: FormData): { ok: true; value: Date | null } | { ok: false; error: string } {
  // "마감 없음"을 골랐으면 칸에 남은 값과 관계없이 마감을 비운다.
  if (formData.get("noDue") === "1") return { ok: true, value: null };
  const rawDate = formData.get("dueDate");
  const rawTime = formData.get("dueTime");
  const date = typeof rawDate === "string" ? rawDate.trim() : "";
  const time = typeof rawTime === "string" ? rawTime.trim() : "";
  if (!date && !time) return { ok: true, value: null };
  if (!date) return { ok: false, error: "마감 시각을 정하려면 마감 날짜도 골라 주세요." };
  const parsed = parseKstDateTimeInput(`${date}T${time || "23:59"}`);
  return parsed ? { ok: true, value: parsed } : { ok: false, error: "마감 날짜와 시각을 확인해 주세요." };
}

function parseVersion(formData: FormData): number | null {
  const raw = formData.get("version");
  const value = typeof raw === "string" ? Number(raw) : NaN;
  return Number.isSafeInteger(value) && value >= 1 ? value : null;
}

function parseIntegerField(formData: FormData, name: string): number | null {
  const raw = formData.get(name);
  if (typeof raw !== "string" || raw.trim() === "") return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) ? value : NaN;
}

function parseRecurrenceForm(formData: FormData) {
  const content = parseTaskContent(formData);
  if (!content.ok) return content;
  const weekdays = weekdayMaskFromList(formData.getAll("weekdays").map((value) => Number(value)));
  const intervalWeeks = parseIntegerField(formData, "intervalWeeks") ?? 1;
  const maxOccurrences = parseIntegerField(formData, "maxOccurrences");
  const text = (name: string) => {
    const raw = formData.get(name);
    return typeof raw === "string" ? raw.trim() : "";
  };
  const schedule = validateRecurrenceSchedule({
    startDate: text("startDate"),
    intervalWeeks,
    weekdays,
    dueTime: text("dueTime"),
    // "마감 없음"을 고르면 시각 칸은 보내지 않는다(비활성 칸). 서버가 경계 23:59를 둔다.
    hasDue: formData.get("noDue") !== "1",
    endDate: text("endDate") || null,
    maxOccurrences,
  });
  if (!schedule.ok) return schedule;
  return { ok: true as const, value: { ...content.value, ...schedule.schedule } };
}

async function loadTasksWithSubmissions(db: DrizzleDb, studentId: string, taskId?: string): Promise<AssignmentTaskItem[]> {
  // 과제와 제출은 서로 기다릴 필요가 없어 함께 읽는다(제출은 join으로 이 학생 과제에 묶인다).
  const [tasks, submissionRows] = await Promise.all([
    db
      .select()
      .from(assignmentTasks)
      .where(and(eq(assignmentTasks.studentId, studentId), taskId ? eq(assignmentTasks.id, taskId) : undefined))
      .orderBy(desc(assignmentTasks.dueAt), desc(assignmentTasks.createdAt)),
    db
      .select({
        id: assignments.id,
        taskId: assignments.taskId,
        mediaUrl: assignments.mediaUrl,
        textHtml: assignments.textHtml,
        analysisJson: assignments.analysisJson,
        submittedAt: assignments.submittedAt,
        updatedAt: assignments.updatedAt,
        reviewedAt: assignments.reviewedAt,
        feedbackCount: count(feedbacks.id),
      })
      .from(assignments)
      // 과제 id 목록을 bind하지 않고 join으로 좁힌다(D1은 statement당 bind 100개 제한).
      .innerJoin(assignmentTasks, and(eq(assignmentTasks.id, assignments.taskId), eq(assignmentTasks.studentId, studentId)))
      .leftJoin(feedbacks, eq(feedbacks.assignmentId, assignments.id))
      .where(and(eq(assignments.studentId, studentId), taskId ? eq(assignments.taskId, taskId) : undefined))
      .groupBy(assignments.id),
  ]);
  if (tasks.length === 0) return [];
  const byTask = new Map(submissionRows.map((row) => [row.taskId, row]));

  return tasks.map((task) => {
    const submission = byTask.get(task.id);
    return {
      id: task.id,
      title: task.title,
      descriptionHtml: task.descriptionHtml,
      submissionFormat: fromStoredAssignmentFormat(task),
      dueAt: task.dueAt,
      occurrenceDate: task.occurrenceDate,
      recurrenceId: task.recurrenceId,
      closedAt: task.closedAt,
      version: task.version,
      createdAt: task.createdAt,
      submission: submission
        ? {
            id: submission.id,
            mediaUrl: submission.mediaUrl,
            textHtml: submission.textHtml,
            analysisJson: submission.analysisJson,
            submittedAt: submission.submittedAt,
            updatedAt: submission.updatedAt,
            reviewedAt: submission.reviewedAt,
            feedbackCount: Number(submission.feedbackCount),
          }
        : null,
    };
  });
}

/**
 * 목록 순서(낼 과제 먼저): 아직 내지 않은 과제(제출 없음·닫히지 않음)를 먼저 두고
 * 마감 지난 것(오래된 마감부터) → 마감 전(가까운 순, 아직 오지 않은 회차 포함) → 마감 없음 순으로 놓는다.
 * 그 뒤 낸 것·닫힌 것은 최근 마감부터(마감 없으면 만든 때) 둔다.
 */
function sortTasks(tasks: AssignmentTaskItem[], now: Date): AssignmentTaskItem[] {
  const nowTime = now.getTime();
  const rank = (task: AssignmentTaskItem) => {
    if (task.submission !== null || task.closedAt !== null) return 3;
    if (task.dueAt === null) return 2;
    return task.dueAt.getTime() < nowTime ? 0 : 1;
  };
  return [...tasks].sort((a, b) => {
    const rankA = rank(a);
    const byRank = rankA - rank(b);
    if (byRank !== 0) return byRank;
    if (rankA === 0 || rankA === 1) {
      const byDue = a.dueAt!.getTime() - b.dueAt!.getTime();
      if (byDue !== 0) return byDue;
    } else if (rankA === 3) {
      const byKey = (b.dueAt ?? b.createdAt).getTime() - (a.dueAt ?? a.createdAt).getTime();
      if (byKey !== 0) return byKey;
    }
    return b.createdAt.getTime() - a.createdAt.getTime();
  });
}

function toRecurrenceItem(row: typeof assignmentRecurrences.$inferSelect): AssignmentRecurrenceItem {
  return {
    id: row.id,
    title: row.title,
    descriptionHtml: row.descriptionHtml,
    submissionFormat: fromStoredAssignmentFormat(row),
    startDate: row.startDate,
    intervalWeeks: row.intervalWeeks,
    weekdays: row.weekdays,
    dueTime: row.dueTime,
    hasDue: row.hasDue,
    endDate: row.endDate,
    maxOccurrences: row.maxOccurrences,
    pausedAt: row.pausedAt,
    version: row.version,
  };
}

// ───────────────────────────────────────────────
// 여러 학생에게 내기(UsabilityBundle ⑭)
// ───────────────────────────────────────────────

/** 과제 만들기 양식의 "다른 학생에게도 내기" 체크박스 이름. */
const ALSO_STUDENT_FIELD = "alsoStudentId";
const ALSO_STUDENT_LIMIT = 50;

/**
 * 함께 받을 학생 id를 읽고 모두 활성 학생인지 확인한다. 지금 학생·중복은 뺀다.
 * 하나라도 받을 수 없는 학생이면 아무 과제도 만들지 않도록 전체를 거절한다.
 */
async function resolveAlsoStudentIds(
  primaryStudentId: string,
  formData: FormData,
): Promise<{ ok: true; ids: string[] } | { ok: false; error: string }> {
  const ids = [...new Set(
    formData.getAll(ALSO_STUDENT_FIELD).filter((value): value is string => typeof value === "string" && value.length > 0),
  )].filter((id) => id !== primaryStudentId);
  if (ids.length > ALSO_STUDENT_LIMIT) {
    return { ok: false, error: `한 번에 ${ALSO_STUDENT_LIMIT}명까지 함께 낼 수 있습니다.` };
  }
  const targets = await Promise.all(ids.map((id) => findStudentTarget(id)));
  if (targets.some((target) => !target)) {
    return { ok: false, error: "선택한 학생 중 과제를 받을 수 없는 학생이 있습니다. 학생 목록을 새로고침한 뒤 다시 골라 주세요." };
  }
  return { ok: true, ids };
}

/** 지금 학생 다음, 함께 고른 학생에게 하나씩 만든다. 앞에서 실패하면 멈추고 몇 명까지 만들었는지 알린다. */
async function createForEachStudent(
  studentIds: readonly string[],
  create: (studentId: string) => Promise<AssignmentTaskActionState>,
  noun: string,
): Promise<AssignmentTaskActionState> {
  let first: AssignmentTaskActionState | null = null;
  for (const [index, studentId] of studentIds.entries()) {
    const result = await create(studentId);
    if (!result.success) {
      if (index === 0) return result;
      // 같은 작성 정보로 다시 보내면 이미 만든 학생 몫은 그대로 두고 남은 학생 몫만 만든다(학생별 id가 정해져 있다).
      return {
        error: `${studentIds.length}명 중 ${index}명에게 ${noun}를 냈고 나머지는 저장하지 못했습니다. ${result.error ?? ""} 같은 내용으로 다시 내면 남은 학생에게만 만들어집니다.`.trim(),
      };
    }
    first ??= result;
  }
  return { ...first, success: true, alsoCount: Math.max(0, studentIds.length - 1) };
}

// ───────────────────────────────────────────────
// 조회
// ───────────────────────────────────────────────

/** 학생 본인의 받은 과제. 진행 중인 정기 과제의 회차를 먼저 만든다. */
export async function getMyAssignmentTasks(): Promise<AssignmentTaskItem[]> {
  const session = await requireStudentSession();
  const context = createDbContext();
  const now = new Date();
  // 학생 시선(보기 전용)은 이미 있는 회차만 읽는다.
  if (!session.studentView) await ensureRecurringAssignmentTasks(context, session.user.id, now);
  const db = readDb(context);
  const [tasks, draftTimes] = await Promise.all([
    loadTasksWithSubmissions(db, session.user.id),
    loadTaskDraftTimes(db, session.user.id),
  ]);
  return sortTasks(tasks.map((task) => {
    const draftAt = draftTimes.get(task.id) ?? null;
    const savedAt = task.submission ? task.submission.updatedAt ?? task.submission.submittedAt : null;
    // 제출(수정)보다 먼저 쓴 사본은 이미 낸 글이라 "작성 중"으로 보이지 않는다.
    const live = draftAt !== null && (savedAt === null || draftAt.getTime() > savedAt.getTime());
    return { ...task, draftSavedAt: live ? draftAt : null };
  }), now);
}

/** 관리자 학생 상세: 그 학생의 과제와 정기 과제 규칙. */
export async function getAssignmentTasksForStudent(studentId: string, options?: { readOnly?: boolean }): Promise<{
  tasks: AssignmentTaskItem[];
  recurrences: AssignmentRecurrenceItem[];
}> {
  await requireStudentTarget(studentId);
  const context = createDbContext();
  const db = readDb(context);
  const now = new Date();
  if (!options?.readOnly) await ensureRecurringAssignmentTasks(context, studentId, now);
  const [tasks, rules] = await Promise.all([
    loadTasksWithSubmissions(db, studentId),
    db
      .select()
      .from(assignmentRecurrences)
      .where(eq(assignmentRecurrences.studentId, studentId))
      .orderBy(asc(assignmentRecurrences.createdAt)),
  ]);
  return { tasks: sortTasks(tasks, now), recurrences: rules.map(toRecurrenceItem) };
}

/** 학생 본인의 과제 하나(믹스셋 분석 작성 화면). 남의 과제와 없는 과제는 같은 null이다. */
export async function getMyAssignmentTask(taskId: string): Promise<AssignmentTaskItem | null> {
  const session = await requireStudentSession();
  const tasks = await loadTasksWithSubmissions(readDb(createDbContext()), session.user.id, taskId);
  return tasks[0] ?? null;
}

/**
 * 과제가 지워져 자유 제출로 남은 본인 분석 하나를 분석 쓰기 화면이 쓰는 모양으로 돌려준다. 과제 정보는 없으므로 제목만 붙이고
 * id에는 제출 id를 둔다. 남의 제출·과제에 연결된 제출·분석이 아닌 제출은 모두 null이다.
 */
export async function getMyUnlinkedAnalysis(assignmentId: string): Promise<AssignmentTaskItem | null> {
  const session = await requireStudentSession();
  const [row] = await readDb(createDbContext())
    .select({ submission: assignments, feedbackCount: count(feedbacks.id) })
    .from(assignments)
    .leftJoin(feedbacks, eq(feedbacks.assignmentId, assignments.id))
    .where(and(
      eq(assignments.id, assignmentId),
      eq(assignments.studentId, session.user.id),
      isNull(assignments.taskId),
      isNotNull(assignments.analysisJson),
    ))
    .groupBy(assignments.id)
    .limit(1);
  if (!row) return null;
  const { submission } = row;
  return {
    id: submission.id,
    title: "믹스셋 분석",
    descriptionHtml: "",
    submissionFormat: "ANALYSIS",
    dueAt: null,
    occurrenceDate: null,
    recurrenceId: null,
    closedAt: null,
    version: 1,
    createdAt: submission.submittedAt ?? new Date(0),
    submission: {
      id: submission.id,
      mediaUrl: submission.mediaUrl,
      textHtml: submission.textHtml,
      analysisJson: submission.analysisJson,
      submittedAt: submission.submittedAt,
      updatedAt: submission.updatedAt,
      reviewedAt: submission.reviewedAt,
      feedbackCount: Number(row.feedbackCount),
    },
  };
}

/** 분석 쓰기 주소를 관리자가 열면 같은 학생·회차에 속한 실제 제출만 찾는다. */
export async function findSubmittedAnalysisForAdmin(taskId: string, expectedStudentId?: string) {
  await requireAdmin();
  const db = readDb(createDbContext());
  const [result] = await db.select({
    id: assignmentTasks.id, studentId: assignmentTasks.studentId, submissionId: assignments.id,
    submissionFormat: assignmentTasks.submissionFormat, analysisForm: assignmentTasks.analysisForm,
  }).from(assignmentTasks)
    .innerJoin(assignments, and(eq(assignments.taskId, assignmentTasks.id), eq(assignments.studentId, assignmentTasks.studentId)))
    .where(and(eq(assignmentTasks.id, taskId), expectedStudentId ? eq(assignmentTasks.studentId, expectedStudentId) : undefined))
    .limit(1);
  if (!result || fromStoredAssignmentFormat(result) !== "ANALYSIS") return null;
  const student = await findStudentTarget(result.studentId);
  return student ? { submissionId: result.submissionId, studentId: student.id } : null;
}

// ───────────────────────────────────────────────
// 관리자: 한 번 과제
// ───────────────────────────────────────────────

export async function createAssignmentTask(
  studentId: string,
  _prev: AssignmentTaskActionState,
  formData: FormData,
): Promise<AssignmentTaskActionState> {
  await requireStudentTarget(studentId);
  const session = await requireAuth();
  const content = parseTaskContent(formData);
  if (!content.ok) return { error: content.error };
  const due = parseOptionalDue(formData);
  if (!due.ok) return { error: due.error };
  const operationId = resolveCreationOperationId(formData.get(CREATION_OPERATION_FIELD));
  if (!operationId) return { error: "작성 정보를 확인하지 못했습니다. 입력 내용을 보관한 뒤 새로고침해 주세요." };
  const also = await resolveAlsoStudentIds(studentId, formData);
  if (!also.ok) return { error: also.error };
  const db = readDb(createDbContext());
  // 학생마다 id는 같은 작성 정보(operationId)와 학생 id로 정해진다. 재전송은 학생별로 멱등이다.
  const silent = isSilentPush(session, formData.get("pushMode"));
  return createForEachStudent([studentId, ...also.ids], (targetId) =>
    createTaskForStudent(db, session, targetId, operationId, content.value, due.value, silent), "과제");
}

async function createTaskForStudent(
  db: DrizzleDb,
  session: AuthSession,
  studentId: string,
  operationId: string,
  content: TaskContent,
  dueAt: Date | null,
  silent: boolean,
): Promise<AssignmentTaskActionState> {
  const id = deriveCreationResourceId(operationId, JSON.stringify(["assignment-task", session.user.id, studentId]));
  try {
    const inserted = await db
      .insert(assignmentTasks)
      .values({ id, studentId, ...storedTaskContent(content), dueAt, createdById: session.user.id })
      .onConflictDoNothing({ target: assignmentTasks.id })
      .returning({ id: assignmentTasks.id });
    if (inserted.length === 0) {
      const [existing] = await db.select().from(assignmentTasks).where(eq(assignmentTasks.id, id)).limit(1);
      // 같은 operationId 재전송은 정규화한 내용 전체가 같을 때만 성공으로 본다.
      const same = existing
        && existing.studentId === studentId
        && existing.recurrenceId === null
        && existing.title === content.title
        && existing.descriptionHtml === content.descriptionHtml
        && fromStoredAssignmentFormat(existing) === content.submissionFormat
        && sameSecond(existing.dueAt, dueAt);
      if (!same) {
        return { error: "이 과제는 수정 전 내용으로 이미 저장되었습니다. 목록을 확인한 뒤 새 과제로 다시 내 주세요." };
      }
    } else if (!silent) {
      await notifyPush(
        { kind: "profiles", profileIds: [studentId] },
        pushMessages.assignmentAssigned({
          taskId: id,
          title: content.title,
          dueAt,
          analysis: content.submissionFormat === "ANALYSIS",
        }),
        { excludeProfileId: session.user.id },
      );
    }
  } catch {
    return { error: "과제를 저장하지 못했습니다. 다시 시도해 주세요." };
  }
  revalidateAssignmentViews(studentId);
  return { success: true, id };
}

export async function updateAssignmentTask(
  studentId: string,
  taskId: string,
  _prev: AssignmentTaskActionState,
  formData: FormData,
): Promise<AssignmentTaskActionState> {
  await requireStudentTarget(studentId);
  const content = parseTaskContent(formData);
  if (!content.ok) return { error: content.error };
  const due = parseOptionalDue(formData);
  if (!due.ok) return { error: due.error };
  const version = parseVersion(formData);
  if (!version) return { error: "과제 정보를 확인하지 못했습니다. 새로고침해 주세요." };

  const db = readDb(createDbContext());
  const scope = and(eq(assignmentTasks.id, taskId), eq(assignmentTasks.studentId, studentId));
  const [current] = await db.select().from(assignmentTasks).where(scope).limit(1);
  if (!current) return { error: "과제를 찾을 수 없습니다. 목록을 새로고침해 주세요." };
  const formatChanged = fromStoredAssignmentFormat(current) !== content.value.submissionFormat;

  const updated = await db
    .update(assignmentTasks)
    .set({ ...storedTaskContent(content.value), dueAt: due.value, version: version + 1, updatedAt: new Date() })
    .where(and(
      scope,
      eq(assignmentTasks.version, version),
      formatChanged
        ? notExists(db.select({ id: assignments.id }).from(assignments).where(eq(assignments.taskId, assignmentTasks.id)))
        : undefined,
    ))
    .returning({ id: assignmentTasks.id });
  if (updated.length === 0) {
    // 실패 원인은 저장 뒤 다시 읽어 고른다. 앞서 읽은 값은 동시 저장에서 이미 낡았을 수 있다.
    const [latest] = await db.select({ version: assignmentTasks.version }).from(assignmentTasks).where(scope).limit(1);
    if (!latest) return { error: "과제를 찾을 수 없습니다. 목록을 새로고침해 주세요." };
    if (latest.version !== version || !formatChanged) {
      return { error: "다른 곳에서 이 과제를 먼저 고쳤습니다. 새로고침한 뒤 다시 고쳐 주세요." };
    }
    return { error: "학생이 이미 제출한 과제는 제출 형식을 바꿀 수 없습니다. 제목·설명·마감만 고칠 수 있습니다." };
  }
  // 기존 수정 화면은 알리지 않았다. 새 화면에서 보내기를 고른 경우에만 알린다.
  if (formData.get("pushMode") === "send") {
    await notifyPush(
      { kind: "profiles", profileIds: [studentId] },
      pushMessages.assignmentAssigned({
        taskId, title: content.value.title, dueAt: due.value,
        analysis: content.value.submissionFormat === "ANALYSIS", changed: true,
      }),
    );
  }
  revalidateAssignmentViews(studentId);
  return { success: true, id: taskId };
}

/**
 * 과제 삭제. 제출은 자유 제출로 남는다(task_id ON DELETE SET NULL).
 * 정기 과제 회차는 지운 날짜를 함께 남겨 같은 회차가 다시 만들어지지 않게 한다(삭제와 기록을 한 batch로).
 */
export async function deleteAssignmentTask(studentId: string, taskId: string): Promise<AssignmentTaskMutationResult> {
  await requireStudentTarget(studentId);
  const context = createDbContext();
  const db = readDb(context);
  const scope = and(eq(assignmentTasks.id, taskId), eq(assignmentTasks.studentId, studentId));
  const [task] = await db
    .select({ recurrenceId: assignmentTasks.recurrenceId, occurrenceDate: assignmentTasks.occurrenceDate })
    .from(assignmentTasks)
    .where(scope)
    .limit(1);
  const missing = { success: false as const, error: "이미 삭제됐거나 찾을 수 없는 과제입니다. 목록을 새로고침해 주세요." };
  if (!task) return missing;
  if (task.recurrenceId && task.occurrenceDate) {
    try {
      await executeDocumentStatementsAtomically(context, [
        {
          // 읽은 뒤 규칙이 지워져 회차가 한 번 과제가 됐으면 지우지 않는다(아래 sentinel이 batch 전체를 되돌린다).
          query: "DELETE FROM assignment_tasks WHERE id = ? AND student_id = ? AND recurrence_id = ? AND occurrence_date = ?",
          params: [taskId, studentId, task.recurrenceId, task.occurrenceDate],
        },
        DOCUMENT_CONDITIONAL_WRITE_SENTINEL,
        {
          query:
            "INSERT INTO assignment_occurrence_skips (recurrence_id, occurrence_date, created_at) " +
            "SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM assignment_recurrences WHERE id = ? AND student_id = ?) " +
            "ON CONFLICT DO NOTHING",
          params: [task.recurrenceId, task.occurrenceDate, epochSeconds(new Date()), task.recurrenceId, studentId],
        },
      ]);
    } catch {
      return { success: false, error: "과제가 바뀌었습니다. 목록을 새로고침한 뒤 다시 지워 주세요." };
    }
  } else {
    const deleted = await db.delete(assignmentTasks).where(scope).returning({ id: assignmentTasks.id });
    if (deleted.length === 0) return missing;
  }
  revalidateAssignmentViews(studentId);
  return { success: true };
}

/**
 * 완료 처리: 아직 제출하지 않은 과제를 끝낸 것으로 둔다(수업에서 직접 봤거나 더 받지 않을 때).
 * 제출 여부 확인과 표시를 한 UPDATE로 처리해, 같은 때 들어온 제출과 엇갈리지 않는다.
 */
export async function closeAssignmentTask(studentId: string, taskId: string): Promise<AssignmentTaskMutationResult> {
  await requireStudentTarget(studentId);
  const db = readDb(createDbContext());
  const scope = and(eq(assignmentTasks.id, taskId), eq(assignmentTasks.studentId, studentId));
  const now = new Date();
  const closed = await db
    .update(assignmentTasks)
    .set({ closedAt: now, updatedAt: now, version: sql`${assignmentTasks.version} + 1` })
    .where(and(
      scope,
      isNull(assignmentTasks.closedAt),
      notExists(db.select({ id: assignments.id }).from(assignments).where(eq(assignments.taskId, assignmentTasks.id))),
    ))
    .returning({ id: assignmentTasks.id });
  if (closed.length === 0) {
    const [latest] = await db.select({ closedAt: assignmentTasks.closedAt }).from(assignmentTasks).where(scope).limit(1);
    if (!latest) return { success: false, error: "이미 삭제됐거나 찾을 수 없는 과제입니다. 목록을 새로고침해 주세요." };
    if (latest.closedAt) return { success: true };
    return { success: false, error: "학생이 이미 제출한 과제입니다. 완료 대신 제출을 확인하거나 피드백을 남겨 주세요." };
  }
  revalidateAssignmentViews(studentId);
  return { success: true };
}

/** 완료한 과제를 다시 연다. 학생이 다시 제출할 수 있고 마감이 지났으면 마감 지남으로 돌아간다. */
export async function reopenAssignmentTask(studentId: string, taskId: string): Promise<AssignmentTaskMutationResult> {
  await requireStudentTarget(studentId);
  const db = readDb(createDbContext());
  const scope = and(eq(assignmentTasks.id, taskId), eq(assignmentTasks.studentId, studentId));
  const reopened = await db
    .update(assignmentTasks)
    .set({ closedAt: null, updatedAt: new Date(), version: sql`${assignmentTasks.version} + 1` })
    .where(and(scope, isNotNull(assignmentTasks.closedAt)))
    .returning({ id: assignmentTasks.id });
  if (reopened.length === 0) {
    const [latest] = await db.select({ id: assignmentTasks.id }).from(assignmentTasks).where(scope).limit(1);
    if (!latest) return { success: false, error: "이미 삭제됐거나 찾을 수 없는 과제입니다. 목록을 새로고침해 주세요." };
    return { success: true };
  }
  revalidateAssignmentViews(studentId);
  return { success: true };
}

// ───────────────────────────────────────────────
// 관리자: 정기 과제
// ───────────────────────────────────────────────

export async function createAssignmentRecurrence(
  studentId: string,
  _prev: AssignmentTaskActionState,
  formData: FormData,
): Promise<AssignmentTaskActionState> {
  await requireStudentTarget(studentId);
  const session = await requireAuth();
  const parsed = parseRecurrenceForm(formData);
  if (!parsed.ok) return { error: parsed.error };
  const operationId = resolveCreationOperationId(formData.get(CREATION_OPERATION_FIELD));
  if (!operationId) return { error: "작성 정보를 확인하지 못했습니다. 입력 내용을 보관한 뒤 새로고침해 주세요." };
  const also = await resolveAlsoStudentIds(studentId, formData);
  if (!also.ok) return { error: also.error };
  const context = createDbContext();
  // 학생마다 규칙을 따로 만들고 각자 회차·알림을 받는다. 규칙 id는 operationId와 학생 id로 정해진다.
  return createForEachStudent(
    [studentId, ...also.ids],
    (targetId) => createRecurrenceForStudent(context, session, targetId, operationId, parsed.value),
    "정기 과제",
  );
}

async function createRecurrenceForStudent(
  context: DbContext,
  session: AuthSession,
  studentId: string,
  operationId: string,
  value: Extract<ReturnType<typeof parseRecurrenceForm>, { ok: true }>["value"],
): Promise<AssignmentTaskActionState> {
  const id = deriveCreationResourceId(operationId, JSON.stringify(["assignment-recurrence", session.user.id, studentId]));
  const db = readDb(context);
  try {
    const inserted = await db
      .insert(assignmentRecurrences)
      .values({ id, studentId, ...value, ...toStoredAssignmentFormat(value.submissionFormat), createdById: session.user.id })
      .onConflictDoNothing({ target: assignmentRecurrences.id })
      .returning({ id: assignmentRecurrences.id });
    if (inserted.length === 0) {
      const [existing] = await db.select().from(assignmentRecurrences).where(eq(assignmentRecurrences.id, id)).limit(1);
      const same = existing
        && existing.studentId === studentId
        && existing.title === value.title
        && existing.descriptionHtml === value.descriptionHtml
        && fromStoredAssignmentFormat(existing) === value.submissionFormat
        && existing.startDate === value.startDate
        && existing.intervalWeeks === value.intervalWeeks
        && existing.weekdays === value.weekdays
        && existing.dueTime === value.dueTime
        && existing.hasDue === value.hasDue
        && existing.endDate === value.endDate
        && existing.maxOccurrences === value.maxOccurrences;
      if (!same) {
        return { error: "이 정기 과제는 수정 전 내용으로 이미 저장되었습니다. 목록을 확인한 뒤 고쳐 주세요." };
      }
    }
    await ensureRecurringAssignmentTasks(context, studentId, new Date(), id);
  } catch {
    return { error: "정기 과제를 저장하지 못했습니다. 다시 시도해 주세요." };
  }
  revalidateAssignmentViews(studentId);
  return { success: true, id };
}

async function loadScopedRecurrence(db: DrizzleDb, studentId: string, recurrenceId: string) {
  const [rule] = await db
    .select()
    .from(assignmentRecurrences)
    .where(and(eq(assignmentRecurrences.id, recurrenceId), eq(assignmentRecurrences.studentId, studentId)))
    .limit(1);
  return rule ?? null;
}

const RECURRENCE_CONFLICT = "다른 곳에서 이 정기 과제를 먼저 바꿨습니다. 새로고침한 뒤 다시 시도해 주세요.";

/**
 * 규칙 수정: 옛 규칙으로 밀린 회차를 먼저 만든 뒤, version이 맞을 때만 규칙을 바꾸고
 * 마감 전·미제출 회차를 지운다(한 batch). 그 다음 새 규칙으로 회차를 만든다.
 */
export async function updateAssignmentRecurrence(
  studentId: string,
  recurrenceId: string,
  _prev: AssignmentTaskActionState,
  formData: FormData,
): Promise<AssignmentTaskActionState> {
  await requireStudentTarget(studentId);
  const parsed = parseRecurrenceForm(formData);
  if (!parsed.ok) return { error: parsed.error };
  const version = parseVersion(formData);
  if (!version) return { error: "정기 과제 정보를 확인하지 못했습니다. 새로고침해 주세요." };

  const context = createDbContext();
  const db = readDb(context);
  const rule = await loadScopedRecurrence(db, studentId, recurrenceId);
  if (!rule) return { error: "정기 과제를 찾을 수 없습니다. 목록을 새로고침해 주세요." };
  if (rule.version !== version) return { error: RECURRENCE_CONFLICT };

  const now = new Date();
  try {
    await ensureRecurringAssignmentTasks(context, studentId, now, recurrenceId);
    const value = parsed.value;
    const stored = toStoredAssignmentFormat(value.submissionFormat);
    await executeDocumentStatementsAtomically(context, [
      {
        query:
          "UPDATE assignment_recurrences SET title = ?, description_html = ?, submission_format = ?, analysis_form = ?, start_date = ?, " +
          "interval_weeks = ?, weekdays = ?, due_time = ?, has_due = ?, end_date = ?, max_occurrences = ?, version = version + 1, updated_at = ? " +
          "WHERE id = ? AND student_id = ? AND version = ?",
        params: [
          value.title, value.descriptionHtml, stored.submissionFormat, stored.analysisForm ? 1 : 0, value.startDate,
          value.intervalWeeks, value.weekdays, value.dueTime, value.hasDue ? 1 : 0, value.endDate, value.maxOccurrences, epochSeconds(now),
          recurrenceId, studentId, version,
        ],
      },
      DOCUMENT_CONDITIONAL_WRITE_SENTINEL,
      deleteOpenUnsubmittedOccurrencesStatement(recurrenceId, studentId, now),
    ]);
  } catch {
    return { error: RECURRENCE_CONFLICT };
  }
  await ensureRecurringAssignmentTasks(context, studentId, now, recurrenceId).catch(() => 0);
  revalidateAssignmentViews(studentId);
  return { success: true, id: recurrenceId };
}

/** 멈춤: 마감 전·미제출 회차를 지우고 새 회차를 만들지 않는다. 다시 시작: 지금부터 회차를 만든다. */
export async function setAssignmentRecurrencePaused(
  studentId: string,
  recurrenceId: string,
  paused: boolean,
  version: number,
): Promise<AssignmentTaskMutationResult> {
  await requireStudentTarget(studentId);
  const context = createDbContext();
  const db = readDb(context);
  const rule = await loadScopedRecurrence(db, studentId, recurrenceId);
  if (!rule) return { success: false, error: "정기 과제를 찾을 수 없습니다. 목록을 새로고침해 주세요." };
  if (rule.version !== version) return { success: false, error: RECURRENCE_CONFLICT };
  if (Boolean(rule.pausedAt) === paused) return { success: true };

  const now = new Date();
  try {
    if (paused) await ensureRecurringAssignmentTasks(context, studentId, now, recurrenceId);
    await executeDocumentStatementsAtomically(context, [
      {
        query:
          "UPDATE assignment_recurrences SET paused_at = ?, version = version + 1, updated_at = ? " +
          "WHERE id = ? AND student_id = ? AND version = ?",
        params: [paused ? epochSeconds(now) : null, epochSeconds(now), recurrenceId, studentId, version],
      },
      DOCUMENT_CONDITIONAL_WRITE_SENTINEL,
      ...(paused ? [deleteOpenUnsubmittedOccurrencesStatement(recurrenceId, studentId, now)] : []),
    ]);
  } catch {
    return { success: false, error: RECURRENCE_CONFLICT };
  }
  if (!paused) await ensureRecurringAssignmentTasks(context, studentId, now, recurrenceId).catch(() => 0);
  revalidateAssignmentViews(studentId);
  return { success: true };
}

/** 규칙 삭제: 마감 전·미제출 회차는 지우고, 지난 회차와 제출된 회차는 한 번 과제로 남긴다. */
export async function deleteAssignmentRecurrence(
  studentId: string,
  recurrenceId: string,
): Promise<AssignmentTaskMutationResult> {
  await requireStudentTarget(studentId);
  const context = createDbContext();
  const db = readDb(context);
  const rule = await loadScopedRecurrence(db, studentId, recurrenceId);
  if (!rule) return { success: false, error: "이미 삭제됐거나 찾을 수 없는 정기 과제입니다. 목록을 새로고침해 주세요." };

  const now = new Date();
  try {
    await ensureRecurringAssignmentTasks(context, studentId, now, recurrenceId);
    await executeDocumentStatementsAtomically(context, [
      deleteOpenUnsubmittedOccurrencesStatement(recurrenceId, studentId, now),
      { query: "DELETE FROM assignment_recurrences WHERE id = ? AND student_id = ?", params: [recurrenceId, studentId] },
    ]);
  } catch {
    return { success: false, error: "정기 과제를 삭제하지 못했습니다. 다시 시도해 주세요." };
  }
  revalidateAssignmentViews(studentId);
  return { success: true };
}

// ───────────────────────────────────────────────
// 학생: 과제 제출·수정
// ───────────────────────────────────────────────

/**
 * 받은 과제에 형식에 맞게 제출한다. 과제마다 제출은 하나이며, 같은 내용 재전송은 성공으로 본다.
 * 화면을 연 뒤 과제(형식·내용)가 바뀌었으면 받지 않는다. 바뀐 형식에 없는 칸은 저장되지 않아 쓴 글이 사라지기 때문이다.
 */
export async function submitAssignmentTask(
  taskId: string,
  _prev: AssignmentTaskActionState,
  formData: FormData,
): Promise<AssignmentTaskActionState> {
  if (await isReadOnlyRequest()) return { error: STUDENT_VIEW_WRITE_MESSAGE };
  const session = await requireAuth();
  if (session.user.role !== "student") return { error: "학생만 과제를 제출할 수 있습니다." };
  const studentId = session.user.id;
  const db = readDb(createDbContext());
  const [task] = await db
    .select({
      id: assignmentTasks.id,
      title: assignmentTasks.title,
      submissionFormat: assignmentTasks.submissionFormat,
      analysisForm: assignmentTasks.analysisForm,
      dueAt: assignmentTasks.dueAt,
      closedAt: assignmentTasks.closedAt,
      version: assignmentTasks.version,
    })
    .from(assignmentTasks)
    .where(and(eq(assignmentTasks.id, taskId), eq(assignmentTasks.studentId, studentId)))
    .limit(1);
  if (!task) return { error: "과제를 찾을 수 없습니다. 목록을 새로고침해 주세요." };
  if (task.closedAt) return { error: CLOSED_TASK_MESSAGE };
  const format = fromStoredAssignmentFormat(task);
  if (isStaleBasis(formData.get(TASK_BASIS_FIELD), taskBasis({ version: task.version, submissionFormat: format }))) {
    // 이미 낸 과제면 아래에서 같은 내용의 재전송인지 가린다(제출 뒤에는 형식이 바뀌지 않는다).
    const [submitted] = await db.select({ id: assignments.id }).from(assignments).where(eq(assignments.taskId, taskId)).limit(1);
    if (!submitted) return { error: TASK_CHANGED_MESSAGE, changed: true };
  }
  const payload = validateSubmissionPayload(format, {
    mediaUrl: formData.get("mediaUrl"),
    text: formData.get("text"),
    analysis: formData.get("analysis"),
  });
  if (!payload.ok) return { error: payload.error };

  try {
    // 읽은 뒤 관리자가 과제를 고치거나 지웠을 수 있으므로, INSERT 자체가 과제 소유와 읽은 version·형식을 다시 확인한다.
    const inserted = await db.all<{ id: string }>(sql`
      INSERT INTO assignments (id, student_id, task_id, media_url, text_html, analysis_json)
      SELECT ${crypto.randomUUID()}, ${studentId}, ${taskId}, ${payload.mediaUrl}, ${payload.textHtml}, ${payload.analysisJson}
      WHERE EXISTS (
        SELECT 1 FROM assignment_tasks
        WHERE id = ${taskId} AND student_id = ${studentId} AND submission_format = ${task.submissionFormat}
          AND analysis_form = ${task.analysisForm ? 1 : 0} AND version = ${task.version} AND closed_at IS NULL
      )
      ON CONFLICT (task_id) DO NOTHING
      RETURNING id`);
    if (inserted.length === 0) {
      const [existing] = await db
        .select({
          id: assignments.id,
          studentId: assignments.studentId,
          mediaUrl: assignments.mediaUrl,
          textHtml: assignments.textHtml,
          analysisJson: assignments.analysisJson,
        })
        .from(assignments)
        .where(eq(assignments.taskId, taskId))
        .limit(1);
      if (!existing) {
        // 읽은 뒤 관리자가 완료로 처리했으면 그 이유를 알린다.
        const [latest] = await db
          .select({ closedAt: assignmentTasks.closedAt })
          .from(assignmentTasks)
          .where(and(eq(assignmentTasks.id, taskId), eq(assignmentTasks.studentId, studentId)))
          .limit(1);
        return latest?.closedAt ? { error: CLOSED_TASK_MESSAGE } : { error: TASK_CHANGED_MESSAGE, changed: true };
      }
      if (
        existing.studentId === studentId
        && existing.mediaUrl === payload.mediaUrl
        && existing.textHtml === payload.textHtml
        && existing.analysisJson === payload.analysisJson
      ) {
        await deleteSubmittedAssignmentDraft(db, studentId, `${payload.analysisJson ? "analysis" : "task-submission"}:${taskId}`, formData);
        return { success: true, id: existing.id };
      }
      return { error: "이 과제는 이미 제출했습니다. 내용을 바꾸려면 제출 수정을 눌러 주세요." };
    }
    await notifyPush(
      { kind: "role", role: "admin" },
      pushMessages.assignmentSubmitted({ assignmentId: inserted[0]!.id, studentName: session.user.name ?? null, title: task.title }),
      { excludeProfileId: studentId },
    );
    // 낸 글의 계정 임시 저장은 지운다(다른 기기가 제출 전 글을 다시 살리지 않게).
    await deleteSubmittedAssignmentDraft(db, studentId, `${payload.analysisJson ? "analysis" : "task-submission"}:${taskId}`, formData);
    revalidateAssignmentViews(studentId);
    return { success: true, id: inserted[0]!.id };
  } catch {
    return { error: "제출하지 못했습니다. 과제가 삭제됐을 수 있으니 목록을 새로고침해 주세요." };
  }
}

/**
 * 피드백이 달리기 전까지 본인 과제 제출을 고친다. 피드백 확인과 수정을 한 UPDATE로 처리한다.
 * Stann이 확인함으로 표시한 제출도 고칠 수 있고, 고치면 확인함을 풀어 다시 피드백 대기로 돌린다.
 * 화면을 연 뒤 다른 기기에서 먼저 고친 제출은 덮지 않는다(submissionBasis 비교).
 * 과제가 지워져 자유 제출로 남은 분석도 분석 형식 그대로 고친다.
 */
export async function updateMyTaskSubmission(
  assignmentId: string,
  _prev: AssignmentTaskActionState,
  formData: FormData,
): Promise<AssignmentTaskActionState> {
  if (await isReadOnlyRequest()) return { error: STUDENT_VIEW_WRITE_MESSAGE };
  const session = await requireAuth();
  if (session.user.role !== "student") return { error: "제출한 학생만 고칠 수 있습니다." };
  const studentId = session.user.id;
  const db = readDb(createDbContext());
  const own = and(eq(assignments.id, assignmentId), eq(assignments.studentId, studentId));
  const [row] = await db
    .select({
      id: assignments.id,
      reviewedAt: assignments.reviewedAt,
      mediaUrl: assignments.mediaUrl,
      textHtml: assignments.textHtml,
      analysisJson: assignments.analysisJson,
      task: {
        id: assignmentTasks.id,
        title: assignmentTasks.title,
        submissionFormat: assignmentTasks.submissionFormat,
        analysisForm: assignmentTasks.analysisForm,
      },
    })
    .from(assignments)
    .leftJoin(assignmentTasks, and(eq(assignmentTasks.id, assignments.taskId), eq(assignmentTasks.studentId, studentId)))
    .where(own)
    .limit(1);
  const task = row?.task ?? null;
  if (!row || (!task && row.analysisJson === null)) return { error: "고칠 제출을 찾을 수 없습니다. 목록을 새로고침해 주세요." };
  const payload = validateSubmissionPayload(task ? fromStoredAssignmentFormat(task) : "ANALYSIS", {
    mediaUrl: formData.get("mediaUrl"),
    text: formData.get("text"),
    analysis: formData.get("analysis"),
  });
  if (!payload.ok) return { error: payload.error };

  const deleteDrafts = () => deleteSubmittedAssignmentDraft(db, studentId,
    task ? `${payload.analysisJson ? "analysis" : "task-submission"}:${task.id}` : freeSubmissionDraftKey(assignmentId), formData);
  const stale = isStaleBasis(formData.get(SUBMISSION_BASIS_FIELD), submissionBasis(row));
  if (stale && submissionBasis(row) === submissionBasis(payload)) {
    // 저장은 됐는데 응답을 받지 못해 같은 내용을 다시 보냈다.
    await deleteDrafts();
    return { success: true, id: assignmentId };
  }
  const updated = stale ? [] : await db
    .update(assignments)
    .set({
      mediaUrl: payload.mediaUrl,
      textHtml: payload.textHtml,
      analysisJson: payload.analysisJson,
      reviewedAt: null,
      updatedAt: new Date(),
    })
    .where(and(
      own,
      assignmentHasNoFeedback(db),
      assignmentContentIs(row),
      // 검증한 형식이 그대로일 때만 고친다(그 사이 관리자가 형식을 바꾸거나 과제를 지웠으면 0행).
      !task ? isNull(assignments.taskId) : exists(db.select({ id: assignmentTasks.id }).from(assignmentTasks).where(and(
        eq(assignmentTasks.id, assignments.taskId),
        eq(assignmentTasks.studentId, studentId),
        eq(assignmentTasks.submissionFormat, task.submissionFormat),
        eq(assignmentTasks.analysisForm, task.analysisForm),
      ))),
    ))
    .returning({ id: assignments.id });
  if (updated.length === 0) {
    const [feedback] = await db
      .select({ id: feedbacks.id })
      .from(feedbacks)
      .where(eq(feedbacks.assignmentId, assignmentId))
      .limit(1);
    if (feedback) return { error: FEEDBACK_LOCKED_EDIT_ERROR };
    const [latest] = await db
      .select({ mediaUrl: assignments.mediaUrl, textHtml: assignments.textHtml, analysisJson: assignments.analysisJson })
      .from(assignments)
      .where(own)
      .limit(1);
    const edited = stale || (latest && submissionBasis(latest) !== submissionBasis(row));
    return { error: edited ? SUBMISSION_EDIT_CONFLICT_ERROR : TASK_CHANGED_MESSAGE, changed: true };
  }
  if (row.reviewedAt) {
    await notifyPush(
      { kind: "role", role: "admin" },
      pushMessages.assignmentRevised({ assignmentId, studentName: session.user.name ?? null, title: task?.title ?? null }),
      { excludeProfileId: studentId },
    );
  }
  await deleteDrafts();
  revalidateAssignmentViews(studentId);
  revalidatePath(`/dashboard/student/assignments/${assignmentId}`);
  return { success: true, id: assignmentId };
}
