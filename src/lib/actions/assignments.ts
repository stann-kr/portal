/**
 * @file src/lib/actions/assignments.ts
 * @description 과제 제출 관련 서버 액션.
 * Student: 자유 제출(YouTube/SoundCloud 링크·글·둘 다), 피드백 전 본인 자유 제출 수정, 본인 제출 조회·삭제.
 * Admin: 전체 학생 제출 조회, 미피드백 제출 수 조회.
 * 관리자가 낸 과제와 과제별 제출은 assignmentTasks.ts가 맡는다. 이 파일의 조회는 두 제출을 함께 돌려주고
 * 과제 제출이면 과제 제목(taskTitle)을 붙인다. 글만 있는 제출은 mediaUrl이 null이다.
 */
"use server";

import { isReadOnlyRequest } from "@/lib/request-write-gate";
import { STUDENT_VIEW_WRITE_MESSAGE } from "@/lib/student-view";
import { revalidatePath } from "next/cache";
import { createDb } from "@/db/client";
import { assignments, assignmentTasks, feedbacks, profiles } from "@/db/schema";
import { and, asc, count, desc, eq, isNull, sql } from "drizzle-orm";
import {
  requireAuth,
  requireAdmin,
  assertOwnerOrAdmin,
  requireStudentTarget,
} from "@/lib/auth-guard";
import { FEEDBACK_LOCKED_EDIT_ERROR, settledSubmissionError, validateFreeSubmissionPayload } from "@/lib/assignment-submission";
import { assignmentAwaitingReview, assignmentContentIs, assignmentHasNoFeedback } from "@/lib/assignment-review-query";
import { isStaleBasis, SUBMISSION_BASIS_FIELD, SUBMISSION_EDIT_CONFLICT_ERROR, submissionBasis } from "@/lib/submission-basis";
import { ACTIVE_ACCOUNT_STATUS } from "@/lib/student-status";
import { pushMessages } from "@/lib/push/messages";
import { notifyPush } from "@/lib/push/notify";
import { fromStoredAssignmentFormat } from "@/lib/assignment-recurrence";
import { CREATION_OPERATION_FIELD, deriveCreationResourceId, resolveCreationOperationId } from "@/lib/creation-operation";
import { deleteAssignmentDraftByKey, deleteSubmittedAssignmentDraft } from "@/lib/assignment-draft-store";
import { NEW_FREE_SUBMISSION_DRAFT_KEY, freeSubmissionDraftKey } from "@/lib/assignment-drafts";

async function countFeedbacks(db: ReturnType<typeof createDb>, assignmentId: string): Promise<number> {
  const [row] = await db.select({ value: count(feedbacks.id) }).from(feedbacks).where(eq(feedbacks.assignmentId, assignmentId));
  return Number(row?.value ?? 0);
}

// ───────────────────────────────────────────────
// 학생: 과제 제출
// ───────────────────────────────────────────────

export type SubmitAssignmentState = {
  error?: string;
  success?: boolean;
  id?: string;
  /** 화면을 연 뒤 다른 곳에서 제출이 바뀌어 저장하지 않았다. */
  changed?: true;
};

/**
 * 자유 제출 (Student 전용). 관리자 과제 없이 링크·글 중 하나 이상을 낸다.
 * @param _prev - useActionState 이전 상태
 * @param formData - { mediaUrl?, text?, operationId (UUID v4) }
 */
export async function submitAssignment(
  _prev: SubmitAssignmentState,
  formData: FormData,
): Promise<SubmitAssignmentState> {
  if (await isReadOnlyRequest()) return { error: STUDENT_VIEW_WRITE_MESSAGE };
  const session = await requireAuth();
  if (session.user.role !== "student")
    return { error: "학생만 과제를 제출할 수 있습니다." };

  const payload = validateFreeSubmissionPayload({
    mediaUrl: formData.get("mediaUrl"),
    text: formData.get("text"),
  });
  if (!payload.ok) return { error: payload.error };

  // 응답을 못 받고 같은 내용을 다시 보내도 제출이 한 건만 남도록, 폼이 보낸 작업 ID에서 제출 id를 정한다.
  const operationId = resolveCreationOperationId(formData.get(CREATION_OPERATION_FIELD));
  if (!operationId) return { error: "작성 정보를 확인하지 못했습니다. 입력 내용을 보관한 뒤 새로고침해 주세요." };
  const id = deriveCreationResourceId(operationId, JSON.stringify(["free-submission", session.user.id]));

  const db = createDb();
  const inserted = await db.insert(assignments).values({
    id,
    studentId: session.user.id!,
    mediaUrl: payload.mediaUrl,
    textHtml: payload.textHtml,
  }).onConflictDoNothing({ target: assignments.id }).returning({ id: assignments.id });
  if (inserted.length === 0) {
    const [existing] = await db.select().from(assignments).where(eq(assignments.id, id)).limit(1);
    if (
      !existing ||
      existing.studentId !== session.user.id ||
      existing.taskId !== null ||
      existing.mediaUrl !== payload.mediaUrl ||
      existing.textHtml !== payload.textHtml
    ) {
      return { error: "이 제출은 고치기 전 내용으로 이미 저장되었거나 상태가 바뀌었습니다. 목록을 확인해 주세요." };
    }
  } else {
    await notifyPush(
      { kind: "role", role: "admin" },
      pushMessages.assignmentSubmitted({ assignmentId: id, studentName: session.user.name ?? null, title: null }),
      { excludeProfileId: session.user.id },
    );
  }
  // 낸 글의 계정 임시 저장은 지운다(다른 기기가 제출 전 글을 다시 살리지 않게).
  await deleteSubmittedAssignmentDraft(db, session.user.id, NEW_FREE_SUBMISSION_DRAFT_KEY, formData);

  revalidatePath("/dashboard/student");
  revalidatePath("/dashboard/admin");
  return { success: true, id };
}

/**
 * 학생 본인의 자유 제출(task_id IS NULL)을 피드백이 달리기 전에만 고친다.
 * 소유·자유 제출·피드백 없음 확인과 수정을 한 UPDATE 문으로 처리해 그 사이 등록된 피드백이 있으면 고치지 않는다.
 * Stann이 확인함으로 표시한 제출도 고칠 수 있고, 고치면 확인함을 풀어 다시 피드백 대기로 돌린다.
 * 화면을 연 뒤 다른 기기에서 먼저 고친 제출은 덮지 않는다(submissionBasis 비교).
 * 관리자 과제에 대한 제출과, 과제가 지워져 자유 제출로 남은 분석은 assignmentTasks.ts의 updateMyTaskSubmission이 맡는다.
 */
export async function updateMyFreeSubmission(
  assignmentId: string,
  _prev: SubmitAssignmentState,
  formData: FormData,
): Promise<SubmitAssignmentState> {
  if (await isReadOnlyRequest()) return { error: STUDENT_VIEW_WRITE_MESSAGE };
  const session = await requireAuth();
  if (session.user.role !== "student") return { error: "제출한 학생만 고칠 수 있습니다." };
  const studentId = session.user.id;

  const payload = validateFreeSubmissionPayload({
    mediaUrl: formData.get("mediaUrl"),
    text: formData.get("text"),
  });
  if (!payload.ok) return { error: payload.error };

  const ownFreeSubmission = and(
    eq(assignments.id, assignmentId),
    eq(assignments.studentId, studentId),
    isNull(assignments.taskId),
    // 분석 본문이 있는 제출은 링크·글만 바꾸면 분석이 다른 곡에 붙는다.
    isNull(assignments.analysisJson),
  );
  const db = createDb();
  // 확인함이 풀리는 수정이면 Stann에게 다시 알린다(알림 판단용 읽기라 UPDATE와 원자적일 필요는 없다).
  const [before] = await db
    .select({
      reviewedAt: assignments.reviewedAt,
      mediaUrl: assignments.mediaUrl,
      textHtml: assignments.textHtml,
      analysisJson: assignments.analysisJson,
    })
    .from(assignments)
    .where(ownFreeSubmission)
    .limit(1);
  if (!before) return { error: "고칠 제출을 찾을 수 없습니다. 목록을 새로고침해 주세요." };
  const stale = isStaleBasis(formData.get(SUBMISSION_BASIS_FIELD), submissionBasis(before));
  if (stale && before.mediaUrl === payload.mediaUrl && before.textHtml === payload.textHtml) {
    // 저장은 됐는데 응답을 받지 못해 같은 내용을 다시 보냈다.
    await deleteSubmittedAssignmentDraft(db, studentId, freeSubmissionDraftKey(assignmentId), formData);
    return { success: true, id: assignmentId };
  }
  const updated = stale ? [] : await db
    .update(assignments)
    .set({ mediaUrl: payload.mediaUrl, textHtml: payload.textHtml, reviewedAt: null, updatedAt: new Date() })
    .where(and(
      ownFreeSubmission,
      assignmentHasNoFeedback(db),
      assignmentContentIs(before),
    ))
    .returning({ id: assignments.id });

  if (updated.length === 0) {
    const [remaining] = await db
      .select({ id: assignments.id })
      .from(assignments)
      .where(ownFreeSubmission)
      .limit(1);
    if (!remaining) return { error: "고칠 제출을 찾을 수 없습니다. 목록을 새로고침해 주세요." };
    if ((await countFeedbacks(db, assignmentId)) > 0) return { error: FEEDBACK_LOCKED_EDIT_ERROR };
    return { error: SUBMISSION_EDIT_CONFLICT_ERROR, changed: true };
  }

  if (before.reviewedAt) {
    await notifyPush(
      { kind: "role", role: "admin" },
      pushMessages.assignmentRevised({ assignmentId, studentName: session.user.name ?? null, title: null }),
      { excludeProfileId: studentId },
    );
  }
  await deleteSubmittedAssignmentDraft(db, studentId, freeSubmissionDraftKey(assignmentId), formData);
  revalidatePath(`/dashboard/student/assignments/${assignmentId}`);
  revalidatePath("/dashboard/student");
  revalidatePath("/dashboard/admin");
  revalidatePath(`/dashboard/admin/students/${studentId}`);
  return { success: true, id: assignmentId };
}

export type DeleteAssignmentResult = { success: true } | { success: false; error: string };

/**
 * 학생 본인의 잘못된 제출을 피드백이 달리기 전에만 삭제한다.
 * 피드백 존재 확인과 삭제를 한 DELETE 문으로 처리해 그 사이 등록된 피드백을 지우지 않는다.
 * 관리자는 학생 제출을 대신 삭제하지 않는다.
 */
export async function deleteMyAssignment(assignmentId: string): Promise<DeleteAssignmentResult> {
  if (await isReadOnlyRequest()) return { success: false, error: STUDENT_VIEW_WRITE_MESSAGE };
  const session = await requireAuth();
  if (session.user.role !== "student") {
    return { success: false, error: "제출한 학생만 삭제할 수 있습니다." };
  }
  const ownAssignment = and(
    eq(assignments.id, assignmentId),
    eq(assignments.studentId, session.user.id),
  );

  const db = createDb();
  const deleted = await db
    .delete(assignments)
    .where(and(
      ownAssignment,
      assignmentAwaitingReview(db),
    ))
    .returning({ id: assignments.id });

  if (deleted.length === 0) {
    const [remaining] = await db
      .select({ id: assignments.id, reviewedAt: assignments.reviewedAt })
      .from(assignments)
      .where(ownAssignment)
      .limit(1);
    return {
      success: false,
      error: remaining
        ? settledSubmissionError("삭제할", { feedbackCount: await countFeedbacks(db, assignmentId), reviewedAt: remaining.reviewedAt })
        : "이미 삭제됐거나 찾을 수 없는 제출입니다. 목록을 새로고침해 주세요.",
    };
  }
  // 지운 자유 제출을 고치던 계정 임시 저장(외래키가 없는 key)도 함께 지운다.
  await deleteAssignmentDraftByKey(db, session.user.id, freeSubmissionDraftKey(assignmentId));

  revalidatePath("/dashboard/student");
  revalidatePath("/dashboard/admin");
  return { success: true };
}

// ───────────────────────────────────────────────
// 조회
// ───────────────────────────────────────────────

/**
 * 학생 본인 과제 목록 조회 (최신순).
 * 목록은 글을 냈는지만 보이므로 본문(text_html) 대신 글 유무만 읽는다.
 */
export async function getMyAssignments() {
  const session = await requireAuth();
  const db = createDb();
  return db
    .select({
      id: assignments.id,
      taskId: assignments.taskId,
      mediaUrl: assignments.mediaUrl,
      // join한 표가 있어 열 이름을 표 이름과 함께 적는다.
      hasText: sql<number>`(CASE WHEN "assignments"."text_html" IS NOT NULL AND length("assignments"."text_html") > 0 THEN 1 ELSE 0 END)`.mapWith(Number),
      submittedAt: assignments.submittedAt,
      reviewedAt: assignments.reviewedAt,
      taskTitle: assignmentTasks.title,
    })
    .from(assignments)
    .leftJoin(assignmentTasks, and(eq(assignmentTasks.id, assignments.taskId), eq(assignmentTasks.studentId, assignments.studentId)))
    .where(eq(assignments.studentId, session.user.id!))
    .orderBy(desc(assignments.submittedAt));
}

/**
 * 관리자 학생 상세의 과제 목록: 제출 최신순과 과제별 피드백 수.
 */
export async function getAssignmentSummariesByStudent(studentId: string) {
  await requireStudentTarget(studentId);
  const db = createDb();
  const rows = await db
    .select({
      id: assignments.id,
      mediaUrl: assignments.mediaUrl,
      hasText: sql<number>`${assignments.textHtml} IS NOT NULL AND length(${assignments.textHtml}) > 0`,
      taskTitle: assignmentTasks.title,
      submittedAt: assignments.submittedAt,
      reviewedAt: assignments.reviewedAt,
      feedbackCount: count(feedbacks.id),
    })
    .from(assignments)
    .leftJoin(assignmentTasks, and(eq(assignmentTasks.id, assignments.taskId), eq(assignmentTasks.studentId, assignments.studentId)))
    .leftJoin(feedbacks, eq(feedbacks.assignmentId, assignments.id))
    .where(eq(assignments.studentId, studentId))
    .groupBy(assignments.id)
    .orderBy(desc(assignments.submittedAt));
  return rows.map((row) => ({ ...row, hasText: Boolean(row.hasText), feedbackCount: Number(row.feedbackCount) }));
}

/**
 * 과제 단건 조회 (ID로).
 */
export async function getAssignmentById(assignmentId: string, expectedStudentId?: string) {
  const session = await requireAuth();
  const db = createDb();
  const rows = await db
    .select({
      assignment: assignments,
      task: {
        id: assignmentTasks.id,
        title: assignmentTasks.title,
        descriptionHtml: assignmentTasks.descriptionHtml,
        submissionFormat: assignmentTasks.submissionFormat,
        analysisForm: assignmentTasks.analysisForm,
        dueAt: assignmentTasks.dueAt,
      },
    })
    .from(assignments)
    .leftJoin(assignmentTasks, and(eq(assignmentTasks.id, assignments.taskId), eq(assignmentTasks.studentId, assignments.studentId)))
    .where(and(eq(assignments.id, assignmentId), expectedStudentId ? eq(assignments.studentId, expectedStudentId) : undefined))
    .limit(1);

  const row = rows[0] ?? null;
  if (!row) return null;

  assertOwnerOrAdmin(session, row.assignment.studentId);

  const task = row.task?.id && row.task.submissionFormat
    ? {
        id: row.task.id,
        title: row.task.title!,
        descriptionHtml: row.task.descriptionHtml!,
        submissionFormat: fromStoredAssignmentFormat({ submissionFormat: row.task.submissionFormat, analysisForm: Boolean(row.task.analysisForm) }),
        dueAt: row.task.dueAt,
      }
    : null;
  return { ...row.assignment, task };
}

/**
 * Admin 업무함: 검토 대기(피드백 없고 확인함도 아닌) 제출(링크·글 모두)을 오래된 제출 순으로 조회합니다.
 */
export async function getPendingFeedbackAssignments() {
  await requireAdmin();
  const db = createDb();

  const rows = await db
    .select({
      id: assignments.id,
      mediaUrl: assignments.mediaUrl,
      textHtml: assignments.textHtml,
      analysisJson: assignments.analysisJson,
      taskTitle: assignmentTasks.title,
      submittedAt: assignments.submittedAt,
      studentId: assignments.studentId,
      studentName: profiles.displayName,
      studentEmail: profiles.email,
    })
    .from(assignments)
    .innerJoin(profiles, eq(assignments.studentId, profiles.id))
    .leftJoin(assignmentTasks, and(eq(assignmentTasks.id, assignments.taskId), eq(assignmentTasks.studentId, assignments.studentId)))
    // 업무함: 수강 종료한 학생의 제출은 기록으로 남기고 대기 목록에서만 뺀다.
    .where(and(assignmentAwaitingReview(db), eq(profiles.accountStatus, ACTIVE_ACCOUNT_STATUS)))
    .orderBy(asc(assignments.submittedAt));
  // 본문은 화면에 보내지 않고, "확인"을 누를 때 대조할 기준값만 붙인다.
  return rows.map(({ textHtml, analysisJson, ...row }) => ({
    ...row,
    submissionBasis: submissionBasis({ mediaUrl: row.mediaUrl, textHtml, analysisJson }),
  }));
}
