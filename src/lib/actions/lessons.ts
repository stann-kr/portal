/**
 * @file src/lib/actions/lessons.ts
 * @description 레슨 일정 관련 서버 액션.
 * Admin: 레슨 생성/삭제.
 * Student: 본인 레슨 조회.
 * Calendar: .ics 생성용 데이터 조회.
 */
"use server";

import { isReadOnlyRequest } from "@/lib/request-write-gate";
import { STUDENT_VIEW_WRITE_MESSAGE } from "@/lib/student-view";
import { revalidatePath } from "next/cache";
import { createDb, createDbContext } from "@/db/client";
import { lessons, profiles } from "@/db/schema";
import {
  markLinksDeletedStatement,
  schedulePushStudentCalendarChanges,
} from "@/lib/calendar-sync/sync-runner";
import {
  DOCUMENT_CONDITIONAL_WRITE_SENTINEL,
  documentEpochSeconds,
  executeDocumentStatementsAtomically,
} from "@/lib/document-lifecycle-atomic";
import { readGroupLessonTargets, readLessonGroupMemberIds, readStudentLessonGroupId } from "@/lib/lesson-groups";
import { activeStudentSql } from "@/lib/student-status";
import { LESSON_WITH_GROUP_FIELD, studentDisplayName } from "@/lib/lesson-group-rules";
import { and, eq, desc, inArray } from "drizzle-orm";
import {
  requireAdmin,
  requireAuth,
  requireStudentOwnerOrAdmin,
  requireStudentTarget,
  type AuthSession,
} from "@/lib/auth-guard";
import { parseDateTimeInput } from "@/lib/date-input";
import { queryConnectedLessonsForStudent, querySubscribedLessonsForStudent, type ConnectedLesson } from "@/lib/connected-next-lesson";
import { fetchExternalItemsForUser } from "@/lib/external-items";
import { pushMessages } from "@/lib/push/messages";
import { notifyPush } from "@/lib/push/notify";
import { isSilentPush } from "@/lib/push/silent";

// ───────────────────────────────────────────────
// 조회
// ───────────────────────────────────────────────

/**
 * 특정 학생의 모든 레슨 조회 (날짜 내림차순).
 */
export async function getLessonsByStudent(studentId: string) {
  const session = await requireAuth();
  await requireStudentOwnerOrAdmin(session, studentId);
  const db = createDb();
  return db
    .select()
    .from(lessons)
    .where(eq(lessons.studentId, studentId))
    .orderBy(desc(lessons.scheduledAt));
}

/**
 * 관리자 학생 상세: 학생에게 연결된 바깥 캘린더의 앞으로 일정(레슨으로 센다, 2026-11-03 사용자 결정).
 */
export async function getConnectedLessonsForStudent(studentId: string): Promise<ConnectedLesson[]> {
  await requireStudentTarget(studentId);
  // 공개 iCal 구독(바깥 요청)은 getSubscribedLessonsForStudent가 따로 읽는다(첫 화면을 막지 않는다).
  return queryConnectedLessonsForStudent(createDb(), studentId, new Date(), null);
}

/** 관리자 학생 상세: 학생 공개 iCal 구독의 앞으로 일정. 화면이 뜬 뒤 레슨 일정에 합친다. 실패하면 빈 목록. */
export async function getSubscribedLessonsForStudent(studentId: string, refresh = false): Promise<ConnectedLesson[]> {
  await requireStudentTarget(studentId);
  return querySubscribedLessonsForStudent(createDb(), studentId, new Date(),
    (id, input) => fetchExternalItemsForUser(id, input, { refresh }), refresh);
}

// ───────────────────────────────────────────────
// Admin: 레슨 생성
// ───────────────────────────────────────────────

export type ScheduledLesson = { id: string; scheduledAt: string };

export type CreateLessonState = { error?: string; success?: boolean; lesson?: ScheduledLesson };

function parseLessonScheduleInput(formData: FormData): { ok: true; value: Date } | { ok: false; error: string } {
  const scheduledAtStr = formData.get("scheduledAt");
  if (typeof scheduledAtStr !== "string" || !scheduledAtStr) {
    return { ok: false, error: "날짜와 시간을 입력해주세요." };
  }
  const scheduledAt = parseDateTimeInput(scheduledAtStr);
  if (!scheduledAt) return { ok: false, error: "유효하지 않은 날짜입니다." };
  return { ok: true, value: scheduledAt };
}

function revalidateLessonPaths(studentId: string): void {
  revalidatePath(`/dashboard/admin/students/${studentId}`);
  revalidatePath("/dashboard/admin");
  revalidatePath("/dashboard/student");
}

/**
 * 레슨 일정 생성 (Admin 전용).
 * @param studentId - 대상 학생 ID
 * @param _prev - useActionState 이전 상태
 * @param formData - { scheduledAt: ISO datetime string }
 */
export async function createLesson(
  studentId: string,
  _prev: CreateLessonState,
  formData: FormData,
): Promise<CreateLessonState> {
  await requireStudentTarget(studentId);
  const session = await requireAuth();

  const parsed = parseLessonScheduleInput(formData);
  if (!parsed.ok) return { error: parsed.error };

  // "그룹 전체"(캔버스 UxReview1120Lessons ⑥): 그룹은 화면이 보낸 값이 아니라 이 학생의 지금 소속으로 정한다.
  if (formData.get(LESSON_WITH_GROUP_FIELD) === "1") {
    const groupId = await readStudentLessonGroupId(createDbContext(), studentId);
    if (!groupId) return { error: GROUP_CHANGED_ERROR };
    const created = await insertGroupLessons(session.user.id, groupId, parsed.value, isSilentPush(session, formData.get("pushMode")), studentId);
    if ("error" in created) return { error: created.error };
    const own = created.lessons.find((lesson) => lesson.studentId === studentId);
    if (!own) return { error: GROUP_CHANGED_ERROR };
    return { success: true, lesson: { id: own.id, scheduledAt: own.scheduledAt } };
  }

  const db = createDb();
  const id = crypto.randomUUID();
  await db.insert(lessons).values({
    id,
    studentId,
    scheduledAt: parsed.value,
  });
  if (!isSilentPush(session, formData.get("pushMode"))) {
    await notifyPush(
      { kind: "profiles", profileIds: [studentId] },
      pushMessages.lessonScheduled({ lessonId: id, scheduledAt: parsed.value, changed: false }),
      { excludeProfileId: session.user.id },
    );
  }

  // 연결된 원격 캘린더에 best-effort로 보낸다(실패해도 레슨 생성은 성공).
  await schedulePushStudentCalendarChanges(studentId);
  revalidateLessonPaths(studentId);
  return { success: true, lesson: { id, scheduledAt: parsed.value.toISOString() } };
}

export type CreateGroupLessonState = {
  error?: string;
  success?: boolean;
  lessons?: (ScheduledLesson & { studentId: string })[];
};

/**
 * 그룹레슨 만들기 (Admin 전용). 멤버마다 같은 시각 레슨을 하나씩 만든다(일정은 학생별 행, 2026-11-15 사용자 결정).
 */
export async function createGroupLesson(
  groupId: string,
  _prev: CreateGroupLessonState,
  formData: FormData,
): Promise<CreateGroupLessonState> {
  const session = await requireAdmin();
  const parsed = parseLessonScheduleInput(formData);
  if (!parsed.ok) return { error: parsed.error };
  const created = typeof groupId === "string" && groupId
    ? await insertGroupLessons(session.user.id, groupId, parsed.value, isSilentPush(session, formData.get("pushMode")))
    : { error: GROUP_NOT_FOUND_ERROR };
  if ("error" in created) return { error: created.error };
  return { success: true, lessons: created.lessons };
}

const GROUP_NOT_FOUND_ERROR = "그룹을 찾지 못했습니다. 목록을 새로고침해 주세요.";
const GROUP_CHANGED_ERROR = "그 사이 그룹이 바뀌었습니다. 목록을 새로고침해 주세요.";

/** 수강 중인 그룹 멤버마다 같은 시각 레슨을 하나씩 만든다. 호출 전에 관리자 권한을 확인한다. */
async function insertGroupLessons(
  actorId: string | undefined,
  groupId: string,
  scheduledAtValue: Date,
  silent: boolean,
  /** 한 학생 화면에서 "그룹 전체"로 만들 때의 그 학생. 그 사이 그룹에서 빠졌으면 나머지 멤버의 레슨도 만들지 않는다. */
  requiredStudentId?: string,
): Promise<{ lessons: (ScheduledLesson & { studentId: string })[] } | { error: string }> {
  const memberIds = await readLessonGroupMemberIds(createDbContext(), groupId);
  if (memberIds.length === 0) return { error: GROUP_NOT_FOUND_ERROR };
  if (requiredStudentId && !memberIds.includes(requiredStudentId)) return { error: GROUP_CHANGED_ERROR };

  const scheduledAt = documentEpochSeconds(scheduledAtValue);
  const created = memberIds.map((studentId) => ({ id: crypto.randomUUID(), studentId }));
  try {
    // 그 사이 멤버가 빠졌거나 학생이 아니게 되면 하나도 만들지 않는다.
    await executeDocumentStatementsAtomically(createDbContext(), created.flatMap((lesson) => [
      {
        query: `
          INSERT INTO lessons (id, student_id, scheduled_at)
          SELECT ?, member.student_id, ? FROM lesson_group_members AS member
          JOIN profiles AS profile ON profile.id = member.student_id AND ${activeStudentSql("profile")}
          WHERE member.student_id = ? AND member.group_id = ?
        `,
        params: [lesson.id, scheduledAt, lesson.studentId, groupId],
      },
      DOCUMENT_CONDITIONAL_WRITE_SENTINEL,
    ]));
  } catch (error) {
    if (String((error as Error)?.message ?? error).includes("DOCUMENT_BATCH_ABORT")) {
      return { error: GROUP_CHANGED_ERROR };
    }
    throw error;
  }
  for (const lesson of created) {
    if (!silent) {
      await notifyPush(
        { kind: "profiles", profileIds: [lesson.studentId] },
        pushMessages.lessonScheduled({ lessonId: lesson.id, scheduledAt: scheduledAtValue, changed: false }),
        { excludeProfileId: actorId },
      );
    }
    await schedulePushStudentCalendarChanges(lesson.studentId);
    revalidateLessonPaths(lesson.studentId);
  }
  return { lessons: created.map((lesson) => ({ ...lesson, scheduledAt: scheduledAtValue.toISOString() })) };
}

/**
 * 레슨 시간 변경 (Admin 전용). 대상 학생의 레슨만 바꾸고 결과를 상태로 돌려준다.
 */
export async function rescheduleLesson(
  lessonId: string,
  studentId: string,
  _prev: CreateLessonState,
  formData: FormData,
): Promise<CreateLessonState> {
  await requireStudentTarget(studentId);
  return writeLessonSchedule(lessonId, studentId, formData, await requireAuth());
}

/** 권한 확인을 마친 호출만 쓴다. 대상 학생의 레슨일 때만 시간을 바꾼다. */
async function writeLessonSchedule(
  lessonId: string,
  studentId: string,
  formData: FormData,
  actor: AuthSession,
): Promise<CreateLessonState> {
  const parsed = parseLessonScheduleInput(formData);
  if (!parsed.ok) return { error: parsed.error };

  const silent = isSilentPush(actor, formData.get("pushMode"));
  const movedByAdmin = actor.user.role === "admin";
  // 관리자가 그룹레슨을 옮기면 멤버 모두의 같은 시각 레슨을 함께, 학생은 본인 레슨만 옮긴다(2026-11-15 사용자 결정).
  const group = movedByAdmin ? await readGroupLessonTargets(createDbContext(), studentId, lessonId) : null;
  if (group && group.targets.length > 1) {
    const from = documentEpochSeconds(group.scheduledAt);
    const to = documentEpochSeconds(parsed.value);
    try {
      await executeDocumentStatementsAtomically(createDbContext(), group.targets.flatMap((target) => [
        {
          query: "UPDATE lessons SET scheduled_at = ? WHERE id = ? AND student_id = ? AND scheduled_at = ?",
          params: [to, target.lessonId, target.studentId, from],
        },
        DOCUMENT_CONDITIONAL_WRITE_SENTINEL,
      ]));
    } catch (error) {
      if (String((error as Error)?.message ?? error).includes("DOCUMENT_BATCH_ABORT")) {
        return { error: "그 사이 그룹레슨이 바뀌었습니다. 목록을 새로고침해 주세요." };
      }
      throw error;
    }
    for (const target of group.targets) {
      if (!silent) {
        await notifyPush(
          { kind: "profiles", profileIds: [target.studentId] },
          pushMessages.lessonScheduled({ lessonId: target.lessonId, scheduledAt: parsed.value, changed: true }),
          { excludeProfileId: actor.user.id },
        );
      }
      await schedulePushStudentCalendarChanges(target.studentId);
      revalidateLessonPaths(target.studentId);
    }
    return { success: true, lesson: { id: lessonId, scheduledAt: parsed.value.toISOString() } };
  }

  const db = createDb();
  const updated = await db
    .update(lessons)
    .set({ scheduledAt: parsed.value })
    .where(and(eq(lessons.id, lessonId), eq(lessons.studentId, studentId)))
    .returning({ id: lessons.id });
  if (updated.length === 0) return { error: "레슨을 찾을 수 없습니다. 목록을 새로고침해 주세요." };
  // 관리자가 옮기면 학생에게, 학생이 옮기면 관리자에게 알린다.
  if (!silent) {
    await notifyPush(
      movedByAdmin ? { kind: "profiles", profileIds: [studentId] } : { kind: "role", role: "admin" },
      pushMessages.lessonScheduled({
        lessonId,
        scheduledAt: parsed.value,
        changed: true,
        toAdmin: !movedByAdmin,
        studentId,
        studentName: actor.user.name ?? null,
      }),
      { excludeProfileId: actor.user.id },
    );
  }

  await schedulePushStudentCalendarChanges(studentId);
  revalidateLessonPaths(studentId);
  return { success: true, lesson: { id: lessonId, scheduledAt: parsed.value.toISOString() } };
}

/**
 * 캘린더에서 끌어 옮긴 레슨 시간을 저장한다. 관리자는 대상 학생의 레슨을, 학생은 본인 레슨을
 * 옮긴다(2026-10-26 사용자 결정). 실패는 상태로 돌려 화면이 원위치하게 한다.
 */
export async function moveLesson(
  lessonId: string,
  studentId: string,
  scheduledAt: string,
): Promise<CreateLessonState> {
  if (await isReadOnlyRequest()) return { error: STUDENT_VIEW_WRITE_MESSAGE };
  const session = await requireAuth();
  try {
    await requireStudentOwnerOrAdmin(session, studentId);
  } catch {
    return { error: "레슨을 찾을 수 없거나 권한이 없습니다." };
  }
  const formData = new FormData();
  formData.set("scheduledAt", scheduledAt);
  return writeLessonSchedule(lessonId, studentId, formData, session);
}

// ───────────────────────────────────────────────
// Admin: 레슨 삭제
// ───────────────────────────────────────────────

export type LessonDeletion = {
  scheduledAt: number;
  targets: { lessonId: string; studentId: string }[];
  names: string[];
};

/** 작업 탭의 한 학생 목록에는 다른 학생 정보가 없다. 삭제 확인을 열 때 서버가 실제 대상을 확정한다. */
export async function getLessonDeletion(lessonId: string, studentId: string, scheduledAt: number): Promise<LessonDeletion | null> {
  await requireStudentTarget(studentId);
  const group = await readGroupLessonTargets(createDbContext(), studentId, lessonId);
  if (!group || documentEpochSeconds(group.scheduledAt) !== Math.floor(scheduledAt / 1000)) return null;
  const students = await createDb().select({ id: profiles.id, name: profiles.displayName }).from(profiles)
    .where(inArray(profiles.id, group.targets.map((target) => target.studentId)));
  if (students.length !== group.targets.length) return null;
  const names = new Map(students.map((student) => [student.id, studentDisplayName(student.name)]));
  return { scheduledAt: +group.scheduledAt, targets: group.targets, names: group.targets.map((target) => names.get(target.studentId)!) };
}

/** 확인 이후 멤버·레슨·시각 중 하나라도 바뀌면 link 표시까지 전체 취소한다. */
export async function deleteLesson(lessonId: string, studentId: string, confirmed: Pick<LessonDeletion, "scheduledAt" | "targets">): Promise<void | { error: string }> {
  await requireStudentTarget(studentId);
  const changed = { error: "레슨 시간이나 학생이 바뀌었습니다. 일정을 다시 확인해 주세요." };
  const context = createDbContext();
  const group = await readGroupLessonTargets(context, studentId, lessonId);
  if (!group || +group.scheduledAt !== confirmed?.scheduledAt || !Array.isArray(confirmed.targets) ||
    group.targets.length !== confirmed.targets.length || group.targets.some((target) =>
      !confirmed.targets.some((prior) => prior.lessonId === target.lessonId && prior.studentId === target.studentId))) return changed;
  const { targets } = group;
  const at = documentEpochSeconds(group.scheduledAt);
  try {
    await executeDocumentStatementsAtomically(context, [
      // 다시 읽은 뒤 batch 직전의 가입·탈퇴, 같은 시각 레슨 추가도 감지한다. readGroupLessonTargets와 같은 규칙이다.
      {
        query: `WITH partners AS (
          SELECT m.student_id, (SELECT MIN(id) FROM lessons WHERE student_id = m.student_id AND scheduled_at = ?) AS lesson_id
          FROM lesson_group_members m JOIN profiles p ON p.id = m.student_id
          WHERE m.group_id = (SELECT group_id FROM lesson_group_members WHERE student_id = ?)
            AND m.student_id <> ? AND p.account_status = 'ACTIVE'
        ), actual AS (SELECT lesson_id FROM partners WHERE NOT EXISTS (SELECT 1 FROM partners WHERE lesson_id IS NULL))
        INSERT INTO document_batch_abort_guard (reason)
        SELECT 'CONDITIONAL_WRITE' WHERE NOT EXISTS (SELECT 1 FROM profiles p WHERE p.id = ? AND ${activeStudentSql("p")})
          OR (SELECT COUNT(*) FROM actual) <> ?
          OR EXISTS (SELECT lesson_id FROM actual EXCEPT SELECT value FROM json_each(?))`,
        params: [at, studentId, studentId, studentId, targets.length - 1, JSON.stringify(targets.slice(1).map((target) => target.lessonId))],
      },
      ...targets.flatMap((target) => [
        markLinksDeletedStatement("LESSON", target.lessonId, target.studentId),
        { query: "DELETE FROM lessons WHERE id = ? AND student_id = ? AND scheduled_at = ?", params: [target.lessonId, target.studentId, at] },
        DOCUMENT_CONDITIONAL_WRITE_SENTINEL,
      ]),
    ]);
  } catch (error) {
    if (error instanceof Error && (error.message + String(error.cause)).includes("DOCUMENT_BATCH_ABORT")) return changed;
    throw error;
  }
  for (const target of targets) {
    await schedulePushStudentCalendarChanges(target.studentId);
    revalidateLessonPaths(target.studentId);
  }
}
