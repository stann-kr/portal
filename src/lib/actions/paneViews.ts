/**
 * @file src/lib/actions/paneViews.ts
 * @description 노트 옆 보조 칸(학생 요약·과제 제출 목록/상세·7일 일정)의 읽기 전용 서버 액션.
 * - 모든 호출은 관리자 세션·활성 학생·원본 노트 범위(개인/그룹)·기능 스위치를 서버에서 다시 검증한다.
 * - 외부 캘린더 feed 호출 0, 정기 과제 회차 생성 0, 전역 학생 목록 조회 0, 쓰기 0.
 * - 권한 없음·비활성·범위 밖·존재하지 않음은 모두 같은 `{ status: "denied" }`로 반환한다.
 */
"use server";

import { and, asc, count, desc, eq, gte, isNull, lt, notExists, or, sql } from "drizzle-orm";
import { createDbContext } from "@/db/client";
import {
  assignments,
  assignmentTasks,
  feedbacks,
  instructorMemos,
  lessonGroupMembers,
  lessonGroups,
  lessons,
  privateNotes,
  profiles,
} from "@/db/schema";
import { assignmentAwaitingReview } from "@/lib/assignment-review-query";
import { fromStoredAssignmentFormat, type AssignmentSubmissionFormatValue } from "@/lib/assignment-recurrence";
import { isLateSubmission } from "@/lib/assignment-submission";
import { findStudentTarget, getActiveAuthSession } from "@/lib/auth-guard";
import { asDocumentReadDb } from "@/lib/document-lifecycle-atomic";
import { tagMemberGroupLessons } from "@/lib/group-lesson-items";
import { readStudentHomeLessonGroup } from "@/lib/lesson-groups";
import { parseStoredMixAnalysis, type MixAnalysis } from "@/lib/mix-analysis";
import { isCurrentLessonGroupMember, readNoteAccess } from "@/lib/note-access";
import { ACTIVE_ACCOUNT_STATUS } from "@/lib/student-status";
import { describeAssignmentSubmission } from "@/lib/unified-item-normalization";
import { queryInternalUnifiedItemsForStudents } from "@/lib/unified-items-store";
import type { UnifiedItem, UnifiedItemType } from "@/lib/utils/unifiedItemUtils";
import type { NoteReferenceSource } from "@/lib/actions/noteReferences";
import {
  AGENDA_MAX_ITEMS,
  STUDENT_MEMO_PREVIEW_MAX_CHARS,
  STUDENT_SUMMARY_RECENT_SUBMISSIONS_LIMIT,
  SUBMISSION_LIST_LIMIT,
  createStudentMemoPreview,
  filterAgendaItemsToDays,
  isAuxiliaryPaneKindEnabled,
  resolveAgendaWeekRange,
} from "@/lib/pane-views";

export type PaneViewResult<T> = { status: "ok"; data: T } | { status: "denied" };

export type PaneStudentOption = {
  id: string;
  name: string;
};

export type PaneTargetInfo = {
  isGroup: boolean;
  groupName: string | null;
  defaultStudent: PaneStudentOption | null;
  members: PaneStudentOption[];
};

export type PaneSubmissionSummary = {
  id: string;
  title: string;
  mediaUrl: string | null;
  hasText: boolean;
  submittedAt: Date | null;
  reviewedAt: Date | null;
  feedbackCount: number;
};

export type PaneSubmissionCursor = {
  submittedAtEpoch: number;
  id: string;
};

export type PaneSubmissionPage = {
  studentId: string;
  studentName: string;
  rows: PaneSubmissionSummary[];
  next: PaneSubmissionCursor | null;
};

export type PaneSubmissionFeedback = {
  id: string;
  timeMarker: number | null;
  timeMarkerEnd: number | null;
  content: string;
  createdAt: Date | null;
  updatedAt: Date | null;
};

export type PaneSubmissionDetail = {
  id: string;
  studentId: string;
  studentName: string;
  title: string;
  mediaUrl: string | null;
  textHtml: string | null;
  submittedAt: Date | null;
  updatedAt: Date | null;
  reviewedAt: Date | null;
  analysis: MixAnalysis | null;
  task: {
    id: string;
    title: string;
    descriptionHtml: string;
    submissionFormat: AssignmentSubmissionFormatValue;
    dueAt: Date | null;
    late: boolean;
  } | null;
  feedbacks: PaneSubmissionFeedback[];
};

export type StudentSummaryPaneData = {
  studentId: string;
  studentName: string;
  studentEmail: string;
  groupName: string | null;
  nextLesson: { id: string; scheduledAt: Date } | null;
  upcomingLessonCount: number;
  assignments: {
    pendingFeedbackCount: number;
    openTaskCount: number;
    totalSubmissionCount: number;
    recentSubmissions: PaneSubmissionSummary[];
  };
  studentMemo: {
    preview: string;
    truncated: boolean;
    updatedAt: Date | null;
  } | null;
};

export type StudentAgendaPaneData = {
  studentId: string;
  studentName: string;
  startKey: string;
  endKey: string;
  todayKey: string;
  days: string[];
  items: UnifiedItem[];
  truncated: boolean;
};

const DENIED = { status: "denied" } as const;
const ALL_INTERNAL_TYPES: readonly UnifiedItemType[] = ["EVENT", "NOTE", "DIGGING", "QNA", "ASSIGNMENT"];

function validId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 256;
}

function validSubmissionCursor(cursor: PaneSubmissionCursor): boolean {
  return (
    typeof cursor === "object"
    && cursor !== null
    && Number.isSafeInteger(cursor.submittedAtEpoch)
    && cursor.submittedAtEpoch >= 0
    && cursor.submittedAtEpoch <= 8.64e12
    && validId(cursor.id)
  );
}

function formatStudentLabel(displayName: string | null, email: string): string {
  return displayName?.trim() || email;
}

type ResolvedSourceScope = {
  context: ReturnType<typeof createDbContext>;
  db: ReturnType<typeof asDocumentReadDb>;
  isGroup: boolean;
  groupId: string | null;
  groupName: string | null;
  studentId: string;
  members: Array<{ id: string; name: string; email: string }>;
};

async function resolvePaneSourceScope(source: NoteReferenceSource): Promise<ResolvedSourceScope | null> {
  const session = await getActiveAuthSession();
  if (!session || session.user.role !== "admin" || !source) return null;
  const actor = { id: session.user.id, isAdmin: true };
  const context = createDbContext();
  const db = asDocumentReadDb(context);

  let groupId: string | null = null;
  let studentId: string;

  if (source.kind === "note" && validId(source.noteId)) {
    const [note] = await db.select({
      id: privateNotes.id,
      studentId: privateNotes.studentId,
      groupId: privateNotes.groupId,
      authorId: privateNotes.authorId,
      studentReadOnly: privateNotes.studentReadOnly,
    })
      .from(privateNotes)
      .where(and(eq(privateNotes.id, source.noteId), isNull(privateNotes.deletedAt)))
      .limit(1);
    if (!note || !await readNoteAccess(context, actor, note)) return null;
    groupId = note.groupId;
    studentId = note.studentId;
  } else if (source.kind === "new" && validId(source.studentId) && (source.groupId === null || validId(source.groupId))) {
    const anchor = await findStudentTarget(source.studentId);
    if (!anchor) return null;
    if (source.groupId && !await isCurrentLessonGroupMember(context, source.studentId, source.groupId)) return null;
    groupId = source.groupId;
    studentId = source.studentId;
  } else {
    return null;
  }

  if (groupId) {
    const [groupRow] = await db
      .select({ id: lessonGroups.id, name: lessonGroups.name })
      .from(lessonGroups)
      .where(and(eq(lessonGroups.id, groupId), isNull(lessonGroups.dissolvedAt)))
      .limit(1);
    if (!groupRow) return null;

    const memberRows = await db
      .select({
        id: profiles.id,
        displayName: profiles.displayName,
        email: profiles.email,
      })
      .from(lessonGroupMembers)
      .innerJoin(profiles, eq(profiles.id, lessonGroupMembers.studentId))
      .where(and(
        eq(lessonGroupMembers.groupId, groupId),
        eq(profiles.role, "student"),
        eq(profiles.accountStatus, ACTIVE_ACCOUNT_STATUS),
      ));

    const members = memberRows
      .map((row) => ({ id: row.id, name: formatStudentLabel(row.displayName, row.email), email: row.email }))
      .sort((left, right) => left.name.localeCompare(right.name, "ko-KR") || left.id.localeCompare(right.id));

    return {
      context,
      db,
      isGroup: true,
      groupId,
      groupName: groupRow.name,
      studentId,
      members,
    };
  }

  const target = await findStudentTarget(studentId);
  if (!target) return null;
  const member = {
    id: target.id,
    name: formatStudentLabel(target.displayName, target.email),
    email: target.email,
  };
  return {
    context,
    db,
    isGroup: false,
    groupId: null,
    groupName: null,
    studentId: target.id,
    members: [member],
  };
}

async function resolveScopedStudent(
  source: NoteReferenceSource,
  studentId: string,
): Promise<{
  scope: ResolvedSourceScope;
  student: { id: string; name: string; email: string };
} | null> {
  if (!validId(studentId)) return null;
  const scope = await resolvePaneSourceScope(source);
  if (!scope) return null;
  const matched = scope.members.find((member) => member.id === studentId);
  if (!matched) return null;
  return { scope, student: matched };
}

/**
 * 현재 노트의 보조 보기 대상 학생 후보를 돌려준다.
 * 개인 노트는 해당 학생이 기본 대상이고, 그룹 노트는 임의로 첫 멤버를 고르지 않고 활성 멤버 목록만 돌려준다.
 */
export async function resolvePaneTarget(
  source: NoteReferenceSource,
): Promise<PaneViewResult<PaneTargetInfo>> {
  const scope = await resolvePaneSourceScope(source);
  if (!scope) return DENIED;
  const members: PaneStudentOption[] = scope.members.map(({ id, name }) => ({ id, name }));
  return {
    status: "ok",
    data: {
      isGroup: scope.isGroup,
      groupName: scope.groupName,
      defaultStudent: scope.isGroup ? null : (members[0] ?? null),
      members,
    },
  };
}

/**
 * 학생 요약 보조 칸(StudentSummaryPane):
 * 다음 레슨(DB만)·최근 과제 상태(회차 생성 없음)·학생 전체 메모 미리보기(잘림 표시)를 반환한다.
 */
export async function readStudentSummaryPane(
  source: NoteReferenceSource,
  studentId: string,
): Promise<PaneViewResult<StudentSummaryPaneData>> {
  if (!isAuxiliaryPaneKindEnabled("student")) return DENIED;
  const now = new Date();
  const resolved = await resolveScopedStudent(source, studentId);
  if (!resolved) return DENIED;

  const { db, groupName: sourceGroupName } = resolved.scope;
  const { student } = resolved;

  const [
    groupRow,
    nextLessonRows,
    upcomingLessonCountRows,
    pendingFeedbackRows,
    openTaskRows,
    totalSubmissionRows,
    recentSubmissionRows,
    memoRows,
  ] = await Promise.all([
    sourceGroupName
      ? Promise.resolve([{ name: sourceGroupName }])
      : db
          .select({ name: lessonGroups.name })
          .from(lessonGroupMembers)
          .innerJoin(lessonGroups, eq(lessonGroups.id, lessonGroupMembers.groupId))
          .where(and(eq(lessonGroupMembers.studentId, student.id), isNull(lessonGroups.dissolvedAt)))
          .limit(1),
    db
      .select({ id: lessons.id, scheduledAt: lessons.scheduledAt })
      .from(lessons)
      .where(and(eq(lessons.studentId, student.id), gte(lessons.scheduledAt, now)))
      .orderBy(asc(lessons.scheduledAt), asc(lessons.id))
      .limit(1),
    db
      .select({ value: count(lessons.id) })
      .from(lessons)
      .where(and(eq(lessons.studentId, student.id), gte(lessons.scheduledAt, now))),
    db
      .select({ value: count(assignments.id) })
      .from(assignments)
      .where(and(eq(assignments.studentId, student.id), assignmentAwaitingReview(db))),
    db
      .select({ value: count(assignmentTasks.id) })
      .from(assignmentTasks)
      .where(and(
        eq(assignmentTasks.studentId, student.id),
        notExists(
          db
            .select({ one: sql`1` })
            .from(assignments)
            .where(and(
              eq(assignments.taskId, assignmentTasks.id),
              eq(assignments.studentId, assignmentTasks.studentId),
            )),
        ),
      )),
    db
      .select({ value: count(assignments.id) })
      .from(assignments)
      .where(eq(assignments.studentId, student.id)),
    db
      .select({
        id: assignments.id,
        mediaUrl: assignments.mediaUrl,
        hasText: sql<number>`(CASE WHEN "assignments"."text_html" IS NOT NULL AND length("assignments"."text_html") > 0 THEN 1 ELSE 0 END)`.mapWith(Number),
        taskTitle: assignmentTasks.title,
        submittedAt: assignments.submittedAt,
        reviewedAt: assignments.reviewedAt,
        feedbackCount: count(feedbacks.id),
      })
      .from(assignments)
      .leftJoin(assignmentTasks, eq(assignmentTasks.id, assignments.taskId))
      .leftJoin(feedbacks, eq(feedbacks.assignmentId, assignments.id))
      .where(eq(assignments.studentId, student.id))
      .groupBy(assignments.id)
      .orderBy(desc(sql<number>`coalesce(${assignments.submittedAt}, 0)`), desc(assignments.id))
      .limit(STUDENT_SUMMARY_RECENT_SUBMISSIONS_LIMIT),
    db
      .select({ contentHtml: instructorMemos.contentHtml, updatedAt: instructorMemos.updatedAt })
      .from(instructorMemos)
      .where(and(
        eq(instructorMemos.studentId, student.id),
        isNull(instructorMemos.noteId),
        isNull(instructorMemos.memoDate),
      ))
      .limit(1),
  ]);

  const memoRow = memoRows[0] ?? null;
  const memoPreview = createStudentMemoPreview(memoRow?.contentHtml, STUDENT_MEMO_PREVIEW_MAX_CHARS);

  return {
    status: "ok",
    data: {
      studentId: student.id,
      studentName: student.name,
      studentEmail: student.email,
      groupName: groupRow[0]?.name ?? null,
      nextLesson: nextLessonRows[0] ?? null,
      upcomingLessonCount: Number(upcomingLessonCountRows[0]?.value ?? 0),
      assignments: {
        pendingFeedbackCount: Number(pendingFeedbackRows[0]?.value ?? 0),
        openTaskCount: Number(openTaskRows[0]?.value ?? 0),
        totalSubmissionCount: Number(totalSubmissionRows[0]?.value ?? 0),
        recentSubmissions: recentSubmissionRows.map((row) => ({
          id: row.id,
          title: describeAssignmentSubmission({ mediaUrl: row.mediaUrl, taskTitle: row.taskTitle }),
          mediaUrl: row.mediaUrl,
          hasText: Boolean(row.hasText),
          submittedAt: row.submittedAt,
          reviewedAt: row.reviewedAt,
          feedbackCount: Number(row.feedbackCount),
        })),
      },
      studentMemo: memoPreview
        ? { preview: memoPreview.text, truncated: memoPreview.truncated, updatedAt: memoRow?.updatedAt ?? null }
        : null,
    },
  };
}

/**
 * 과제 제출 목록 보조 칸(SubmissionPane 목록):
 * 선택 학생의 제출만 제한 조회(cursor pagination)한다. 정기 과제 회차를 생성하지 않는다.
 */
export async function listStudentSubmissionsPane(
  source: NoteReferenceSource,
  studentId: string,
  cursor: PaneSubmissionCursor | null = null,
): Promise<PaneViewResult<PaneSubmissionPage>> {
  if (!isAuxiliaryPaneKindEnabled("submissions")) return DENIED;
  if (cursor !== null && !validSubmissionCursor(cursor)) return DENIED;
  const resolved = await resolveScopedStudent(source, studentId);
  if (!resolved) return DENIED;

  const { db } = resolved.scope;
  const { student } = resolved;
  const submittedOrder = sql<number>`coalesce(${assignments.submittedAt}, 0)`;

  const rows = await db
    .select({
      id: assignments.id,
      mediaUrl: assignments.mediaUrl,
      hasText: sql<number>`(CASE WHEN "assignments"."text_html" IS NOT NULL AND length("assignments"."text_html") > 0 THEN 1 ELSE 0 END)`.mapWith(Number),
      taskTitle: assignmentTasks.title,
      submittedAt: assignments.submittedAt,
      reviewedAt: assignments.reviewedAt,
      feedbackCount: count(feedbacks.id),
    })
    .from(assignments)
    .leftJoin(assignmentTasks, eq(assignmentTasks.id, assignments.taskId))
    .leftJoin(feedbacks, eq(feedbacks.assignmentId, assignments.id))
    .where(and(
      eq(assignments.studentId, student.id),
      cursor
        ? or(
            lt(submittedOrder, cursor.submittedAtEpoch),
            and(eq(submittedOrder, cursor.submittedAtEpoch), lt(assignments.id, cursor.id)),
          )
        : undefined,
    ))
    .groupBy(assignments.id)
    .orderBy(desc(submittedOrder), desc(assignments.id))
    .limit(SUBMISSION_LIST_LIMIT + 1);

  const pageRows = rows.slice(0, SUBMISSION_LIST_LIMIT);
  const last = pageRows.at(-1);
  const next: PaneSubmissionCursor | null = last && rows.length > SUBMISSION_LIST_LIMIT
    ? {
        submittedAtEpoch: last.submittedAt ? Math.floor(last.submittedAt.getTime() / 1_000) : 0,
        id: last.id,
      }
    : null;

  return {
    status: "ok",
    data: {
      studentId: student.id,
      studentName: student.name,
      rows: pageRows.map((row) => ({
        id: row.id,
        title: describeAssignmentSubmission({ mediaUrl: row.mediaUrl, taskTitle: row.taskTitle }),
        mediaUrl: row.mediaUrl,
        hasText: Boolean(row.hasText),
        submittedAt: row.submittedAt,
        reviewedAt: row.reviewedAt,
        feedbackCount: Number(row.feedbackCount),
      })),
      next,
    },
  };
}

/**
 * 과제 제출 상세 보조 칸(SubmissionPane 상세):
 * 제출 ID가 반드시 현재 검증된 학생(studentId) 소유인지 대조하고, 해당 제출의 피드백만 읽는다.
 */
export async function readSubmissionDetailPane(
  source: NoteReferenceSource,
  studentId: string,
  assignmentId: string,
): Promise<PaneViewResult<PaneSubmissionDetail>> {
  if (!isAuxiliaryPaneKindEnabled("submissions")) return DENIED;
  if (!validId(assignmentId)) return DENIED;
  const resolved = await resolveScopedStudent(source, studentId);
  if (!resolved) return DENIED;

  const { db } = resolved.scope;
  const { student } = resolved;

  const [row] = await db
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
    .leftJoin(assignmentTasks, eq(assignmentTasks.id, assignments.taskId))
    .where(and(eq(assignments.id, assignmentId), eq(assignments.studentId, student.id)))
    .limit(1);

  if (!row) return DENIED;

  const feedbackRows = await db
    .select({
      id: feedbacks.id,
      timeMarker: feedbacks.timeMarker,
      timeMarkerEnd: feedbacks.timeMarkerEnd,
      content: feedbacks.content,
      createdAt: feedbacks.createdAt,
      updatedAt: feedbacks.updatedAt,
    })
    .from(feedbacks)
    .where(eq(feedbacks.assignmentId, row.assignment.id))
    .orderBy(asc(feedbacks.timeMarker), asc(feedbacks.createdAt), asc(feedbacks.id));

  const task = row.task?.id && row.task.submissionFormat
    ? (() => {
        const format = fromStoredAssignmentFormat({
          submissionFormat: row.task.submissionFormat,
          analysisForm: Boolean(row.task.analysisForm),
        });
        return {
          id: row.task.id,
          title: row.task.title ?? "",
          descriptionHtml: row.task.descriptionHtml ?? "",
          submissionFormat: format,
          dueAt: row.task.dueAt,
          late: isLateSubmission(row.task.dueAt, row.assignment.submittedAt),
        };
      })()
    : null;

  return {
    status: "ok",
    data: {
      id: row.assignment.id,
      studentId: student.id,
      studentName: student.name,
      title: describeAssignmentSubmission({ mediaUrl: row.assignment.mediaUrl, taskTitle: task?.title }),
      mediaUrl: row.assignment.mediaUrl,
      textHtml: row.assignment.textHtml,
      submittedAt: row.assignment.submittedAt,
      updatedAt: row.assignment.updatedAt,
      reviewedAt: row.assignment.reviewedAt,
      analysis: task?.submissionFormat === "ANALYSIS" ? parseStoredMixAnalysis(row.assignment.analysisJson) : null,
      task,
      feedbacks: feedbackRows,
    },
  };
}

/**
 * 학생 7일 일정 보조 칸(AgendaPane):
 * DB 내부 일정만 조회한다(외부 캘린더 feed 호출 0, 회차 생성 0). 기간 상한(±365일, 7일 고정)을 강제한다.
 */
export async function readStudentAgendaPane(
  source: NoteReferenceSource,
  studentId: string,
  startDate: string | null = null,
): Promise<PaneViewResult<StudentAgendaPaneData>> {
  if (!isAuxiliaryPaneKindEnabled("agenda")) return DENIED;
  const now = new Date();
  const range = resolveAgendaWeekRange(startDate, now);
  if (!range) return DENIED;

  const resolved = await resolveScopedStudent(source, studentId);
  if (!resolved) return DENIED;

  const { context, db } = resolved.scope;
  const { student } = resolved;

  const { items: rawItems, truncated } = await queryInternalUnifiedItemsForStudents(db, [student.id], {
    start: range.start,
    end: range.end,
    types: ALL_INTERNAL_TYPES,
    limit: AGENDA_MAX_ITEMS,
    perSourceLimit: AGENDA_MAX_ITEMS,
  });

  const tagged = rawItems.some((item) => item.source.entity === "LESSON")
    ? tagMemberGroupLessons(rawItems, await readStudentHomeLessonGroup(context, student.id, range.start))
    : rawItems;

  const items = filterAgendaItemsToDays(tagged, range.days);

  return {
    status: "ok",
    data: {
      studentId: student.id,
      studentName: student.name,
      startKey: range.startKey,
      endKey: range.endKey,
      todayKey: range.todayKey,
      days: range.days,
      items,
      truncated,
    },
  };
}
