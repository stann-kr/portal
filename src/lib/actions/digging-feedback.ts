/**
 * @file src/lib/actions/digging-feedback.ts
 * @description 디깅한 날 모아 보기와 디깅 피드백(캔버스 FlowGaps1123 ②·④).
 *
 * - "디깅한 날"은 학생이 트랙을 넣은 날(created_at의 KST 날짜, 트랙 보드의 날짜 묶음과 같다)과
 *   플레이리스트·아티스트·레이블의 dug_on, 피드백이 남은 날을 합친 것이다.
 * - 피드백은 학생·날짜마다 하나이고 관리자만 쓴다. 학생은 자기 피드백만 읽는다.
 * - 관리자 action은 requireStudentTarget으로 대상 학생을 확인하고 모든 쓰기를 student_id로 좁힌다.
 * - 고치기·지우기는 화면이 읽은 updated_at과 같을 때만 한다(다른 탭에서 먼저 고쳤으면 덮지 않는다).
 * - "확인"(digging_day_acks)은 피드백 없이 그날 디깅을 봤다고 표시한다. 업무함 처리할 일에서 빠지고, 학생에게 알리지 않는다.
 */
"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq, sql, type SQL } from "drizzle-orm";
import { createDb, type DrizzleDb } from "@/db/client";
import { diggingDayAcks, diggingFeedbacks } from "@/db/schema";
import { listActiveStudentProfiles } from "@/lib/active-profile";
import { findStudentTarget, requireAdmin, requireAuth, requireStudentOwnerOrAdmin, requireStudentTarget } from "@/lib/auth-guard";
import { toKstDateInputValue } from "@/lib/date-input";
import { parseDiggingDate, parseDiggingFeedbackBody } from "@/lib/digging-contract";
import { PAST_ROWS_STEP } from "@/lib/past-rows";
import { pushMessages } from "@/lib/push/messages";
import { notifyPush } from "@/lib/push/notify";
import { isSilentPush } from "@/lib/push/silent";
import { getUnifiedItemSpaceLabel } from "@/lib/unified-item-normalization";
import type { DiggingWaitingDay } from "@/lib/admin-work-inbox";
import {
  ackAllWaitingDiggingDays,
  countDiggingDaysAwaitingFeedback,
  DIGGING_ACK_BATCH_LIMIT,
  DIGGING_ACK_CURRENT_SQL,
  DIGGING_DAY_ACTIVITY_SQL,
  queryDiggingDaysAwaitingFeedback,
} from "@/lib/digging-waiting-query";

/** 관리자 디깅의 "피드백 전"이 보이는 최대 줄 수(최근 디깅한 날부터). 전체 수는 따로 세고, 넘치면 화면이 알린다. */
const ADMIN_DIGGING_WAITING_LIMIT = 200;
/** 학생 한 명의 디깅한 날을 읽는 최대 수(학생 상세 디깅 탭). */
const STUDENT_DIGGING_DAY_LIMIT = 366;

export type DiggingFeedback = {
  dugOn: string;
  body: string;
  createdAt: Date;
  updatedAt: Date;
};

export type DiggingDay = {
  studentId: string;
  dugOn: string;
  trackCount: number;
  playlistCount: number;
  nameCount: number;
  feedback: DiggingFeedback | null;
  /** Stann이 피드백 없이 확인한 시각. 확인한 뒤 그날 새 트랙·플레이리스트·아티스트·레이블이 생기면 null(다시 피드백 전)이다. */
  ackedAt: Date | null;
};

export type AdminDiggingStudent = { id: string; label: string };

export type AdminDiggingOverview = {
  students: AdminDiggingStudent[];
  selectedStudentId: string | null;
  /** 피드백도 확인도 없는 날(최근 순, 앞 200줄). */
  waiting: DiggingDay[];
  /** 피드백을 남기거나 확인한 날(최근 순, `pastRows`줄). */
  done: DiggingDay[];
  /** 목록 상한과 관계없이 센 전체 수. weekTracks는 최근 7일(오늘 포함, KST 날짜)에 넣은 트랙 수다. */
  totals: { waiting: number; done: number; weekTracks: number };
};

export type DiggingFeedbackResult =
  | { ok: true; feedback: DiggingFeedback | null }
  | { ok: false; error: string };

const CONFLICT_MESSAGE = "다른 곳에서 이 날 피드백을 먼저 바꿨습니다. 새로고침해 바뀐 내용을 확인한 뒤 다시 저장해 주세요.";

type DayRow = {
  student_id: string;
  dug_on: string;
  track_count: number;
  playlist_count: number;
  name_count: number;
  body: string | null;
  created_at: number | null;
  updated_at: number | null;
  acked_at: number | null;
};

/**
 * 학생들의 디깅한 날 CTE(`g`)와 피드백(`fb`)·확인(`ack`) JOIN. 학생 id 목록은 json 하나로 bind한다(D1 bind 100개 제한).
 * 트랙 날짜는 디깅 보드와 같이 created_at의 KST 날짜다.
 */
function diggingDaysSql(studentIds: readonly string[], columns: SQL): SQL {
  const ids = JSON.stringify(studentIds);
  return sql`
    WITH days AS (
      SELECT * FROM (${sql.raw(DIGGING_DAY_ACTIVITY_SQL)})
      WHERE student_id IN (SELECT value FROM json_each(${ids}))
      UNION ALL
      SELECT f.student_id, f.dug_on, 0, 0, 0, NULL
      FROM digging_feedbacks AS f
      WHERE f.student_id IN (SELECT value FROM json_each(${ids}))
    ),
    grouped AS (
      SELECT student_id, dug_on, sum(tracks) AS track_count, sum(playlists) AS playlist_count, sum(names) AS name_count, max(active_at) AS active_at
      FROM days
      GROUP BY student_id, dug_on
    )
    SELECT ${columns}
    FROM grouped AS g
    LEFT JOIN digging_feedbacks AS fb ON fb.student_id = g.student_id AND fb.dug_on = g.dug_on
    LEFT JOIN digging_day_acks AS ack ON ack.student_id = g.student_id AND ack.dug_on = g.dug_on`;
}

/** 피드백도, 아직 유효한 확인도 없는 날(업무함의 처리할 일과 같은 조건). */
const DAY_WAITING_SQL = sql.raw(`(fb.student_id IS NULL AND NOT ${DIGGING_ACK_CURRENT_SQL})`);

/** 학생들의 디깅한 날(최근 순). `state`를 주면 피드백 전 또는 끝난 날만 읽는다. */
async function loadDiggingDays(
  db: DrizzleDb,
  studentIds: readonly string[],
  limit: number,
  state?: "waiting" | "done",
): Promise<DiggingDay[]> {
  if (studentIds.length === 0) return [];
  const filter = state === "waiting" ? sql`WHERE ${DAY_WAITING_SQL}` : state === "done" ? sql`WHERE NOT ${DAY_WAITING_SQL}` : sql``;
  const rows = await db.all<DayRow>(sql`${diggingDaysSql(studentIds, sql`
      g.student_id, g.dug_on, g.track_count, g.playlist_count, g.name_count, fb.body, fb.created_at, fb.updated_at,
      CASE WHEN ${sql.raw(DIGGING_ACK_CURRENT_SQL)} THEN ack.acked_at END AS acked_at`)}
    ${filter}
    ORDER BY g.dug_on DESC, g.student_id
    LIMIT ${limit}`);
  return rows.map((row) => ({
    studentId: row.student_id,
    dugOn: row.dug_on,
    trackCount: Number(row.track_count),
    playlistCount: Number(row.playlist_count),
    nameCount: Number(row.name_count),
    feedback: row.body !== null && row.created_at !== null && row.updated_at !== null
      ? {
          dugOn: row.dug_on,
          body: row.body,
          createdAt: new Date(Number(row.created_at) * 1000),
          updatedAt: new Date(Number(row.updated_at) * 1000),
        }
      : null,
    ackedAt: row.acked_at !== null ? new Date(Number(row.acked_at) * 1000) : null,
  }));
}

/** 목록 상한과 관계없는 전체 수: 피드백 전 날·끝난 날·weekStart부터 넣은 트랙. */
async function countDiggingDays(db: DrizzleDb, studentIds: readonly string[], weekStart: string): Promise<AdminDiggingOverview["totals"]> {
  if (studentIds.length === 0) return { waiting: 0, done: 0, weekTracks: 0 };
  const [row] = await db.all<{ total: number; waiting: number | null; week_tracks: number | null }>(diggingDaysSql(studentIds, sql`
      count(*) AS total, sum(${DAY_WAITING_SQL}) AS waiting, sum(CASE WHEN g.dug_on >= ${weekStart} THEN g.track_count ELSE 0 END) AS week_tracks`));
  const waiting = Number(row?.waiting ?? 0);
  return { waiting, done: Number(row?.total ?? 0) - waiting, weekTracks: Number(row?.week_tracks ?? 0) };
}

/** 관리자 디깅 화면: 수강 중인 학생 전체(또는 고른 한 명)의 디깅한 날. 피드백 전과 끝난 날을 따로 읽어 한쪽이 많아도 다른 쪽이 잘리지 않는다. */
export async function getAdminDiggingOverview(
  input: { studentId?: string | null; pastRows?: number } = {},
  now: Date = new Date(),
): Promise<AdminDiggingOverview> {
  await requireAdmin();
  const db = createDb();
  const profiles = await listActiveStudentProfiles(db);
  const students = profiles
    .map((profile) => ({ id: profile.id, label: getUnifiedItemSpaceLabel(profile) }))
    .sort((a, b) => a.label.localeCompare(b.label, "ko"));
  const selectedStudentId = input.studentId && students.some((student) => student.id === input.studentId)
    ? input.studentId
    : null;
  const ids = selectedStudentId ? [selectedStudentId] : students.map((student) => student.id);
  const weekStart = toKstDateInputValue(new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000));
  const [waiting, done, totals] = await Promise.all([
    loadDiggingDays(db, ids, ADMIN_DIGGING_WAITING_LIMIT, "waiting"),
    loadDiggingDays(db, ids, input.pastRows ?? PAST_ROWS_STEP, "done"),
    countDiggingDays(db, ids, weekStart),
  ]);
  return { students, selectedStudentId, waiting, done, totals };
}

/** 업무함 "디깅": 피드백 전 디깅한 날(오래된 날 먼저, 최대 200줄)과 전체 수. */
export async function getAdminDiggingWaiting(): Promise<{ days: DiggingWaitingDay[]; total: number }> {
  await requireAdmin();
  const db = createDb();
  const [days, total] = await Promise.all([queryDiggingDaysAwaitingFeedback(db), countDiggingDaysAwaitingFeedback(db)]);
  return { days, total };
}

/** 관리자 학생 상세 디깅 탭: 그 학생의 디깅한 날과 피드백(최근 366일). 더 오래된 날이 있으면 truncated다. */
export async function getStudentDiggingDays(studentId: string): Promise<{ days: DiggingDay[]; truncated: boolean }> {
  await requireStudentTarget(studentId);
  const days = await loadDiggingDays(createDb(), [studentId], STUDENT_DIGGING_DAY_LIMIT + 1);
  return { days: days.slice(0, STUDENT_DIGGING_DAY_LIMIT), truncated: days.length > STUDENT_DIGGING_DAY_LIMIT };
}

/** 학생 본인(또는 관리자)이 보는 디깅 피드백 목록(최근 날짜 순). */
export async function getDiggingFeedbacks(studentId: string): Promise<DiggingFeedback[]> {
  const session = await requireAuth();
  await requireStudentOwnerOrAdmin(session, studentId);
  return createDb()
    .select({
      dugOn: diggingFeedbacks.dugOn,
      body: diggingFeedbacks.body,
      createdAt: diggingFeedbacks.createdAt,
      updatedAt: diggingFeedbacks.updatedAt,
    })
    .from(diggingFeedbacks)
    .where(eq(diggingFeedbacks.studentId, studentId))
    .orderBy(desc(diggingFeedbacks.dugOn));
}

/**
 * 피드백 남기기·고치기. `expectedUpdatedAt`(ms)이 null이면 새로 남기고, 이미 있으면 충돌로 돌려준다.
 * 값이 있으면 그 시각과 같은 피드백만 고친다. 새로 남길 때만 학생에게 알린다.
 */
export async function saveDiggingFeedback(
  studentId: string,
  input: { dugOn: string; body: string; expectedUpdatedAt: number | null; pushMode?: string },
): Promise<DiggingFeedbackResult> {
  await requireStudentTarget(studentId);
  const session = await requireAuth();
  const dugOn = parseDiggingDate(input?.dugOn, toKstDateInputValue());
  if (!dugOn.ok) return dugOn;
  const body = parseDiggingFeedbackBody(input?.body);
  if (!body.ok) return body;
  const db = createDb();
  const nowSeconds = Math.floor(Date.now() / 1000);
  const expected = input?.expectedUpdatedAt;
  let saved: DiggingFeedback | undefined;
  if (expected === null || expected === undefined) {
    [saved] = await db
      .insert(diggingFeedbacks)
      .values({ studentId, dugOn: dugOn.value, body: body.value, createdAt: new Date(nowSeconds * 1000), updatedAt: new Date(nowSeconds * 1000) })
      .onConflictDoNothing()
      .returning({ dugOn: diggingFeedbacks.dugOn, body: diggingFeedbacks.body, createdAt: diggingFeedbacks.createdAt, updatedAt: diggingFeedbacks.updatedAt });
    if (!saved) return { ok: false, error: CONFLICT_MESSAGE };
    if (!isSilentPush(session, input.pushMode)) {
      await notifyPush({ kind: "profiles", profileIds: [studentId] }, pushMessages.diggingFeedbackAdded({ dugOn: dugOn.value }));
    }
  } else {
    if (typeof expected !== "number" || !Number.isFinite(expected)) return { ok: false, error: CONFLICT_MESSAGE };
    const expectedSeconds = Math.floor(expected / 1000);
    // 같은 초에 다시 고쳐도 updated_at이 늘 커지게 해 다음 비교가 같은 값을 보지 않게 한다.
    [saved] = await db
      .update(diggingFeedbacks)
      .set({ body: body.value, updatedAt: new Date(Math.max(nowSeconds, expectedSeconds + 1) * 1000) })
      .where(and(
        eq(diggingFeedbacks.studentId, studentId),
        eq(diggingFeedbacks.dugOn, dugOn.value),
        eq(diggingFeedbacks.updatedAt, new Date(expectedSeconds * 1000)),
      ))
      .returning({ dugOn: diggingFeedbacks.dugOn, body: diggingFeedbacks.body, createdAt: diggingFeedbacks.createdAt, updatedAt: diggingFeedbacks.updatedAt });
    if (!saved) return { ok: false, error: CONFLICT_MESSAGE };
  }
  revalidateDiggingFeedback(studentId);
  return { ok: true, feedback: saved };
}

/** 피드백 지우기. 화면이 읽은 updated_at과 같을 때만 지운다. */
export async function deleteDiggingFeedback(
  studentId: string,
  input: { dugOn: string; expectedUpdatedAt: number },
): Promise<DiggingFeedbackResult> {
  await requireStudentTarget(studentId);
  const dugOn = parseDiggingDate(input?.dugOn, toKstDateInputValue());
  if (!dugOn.ok) return dugOn;
  const expected = input?.expectedUpdatedAt;
  if (typeof expected !== "number" || !Number.isFinite(expected)) return { ok: false, error: CONFLICT_MESSAGE };
  const deleted = await createDb()
    .delete(diggingFeedbacks)
    .where(and(
      eq(diggingFeedbacks.studentId, studentId),
      eq(diggingFeedbacks.dugOn, dugOn.value),
      eq(diggingFeedbacks.updatedAt, new Date(Math.floor(expected / 1000) * 1000)),
    ))
    .returning({ dugOn: diggingFeedbacks.dugOn });
  if (deleted.length === 0) return { ok: false, error: CONFLICT_MESSAGE };
  revalidateDiggingFeedback(studentId);
  return { ok: true, feedback: null };
}

export type DiggingDayAckResult = { success: true } | { success: false; error: string };
export type DiggingDayRef = { studentId: string; dugOn: string };
export type AckAllDiggingDaysResult = { success: true; days: DiggingDayRef[] } | { success: false; error: string };

const ACK_STUDENT_NOT_FOUND = "학생을 찾을 수 없습니다. 목록을 새로고침해 주세요.";

/** 확인·취소 대상: 활성 학생과 올바른 날짜만 받는다. */
async function resolveAckTarget(studentId: unknown, dugOn: unknown): Promise<{ ok: true; studentId: string; dugOn: string } | { ok: false; error: string }> {
  if (typeof studentId !== "string" || !studentId || !(await findStudentTarget(studentId))) return { ok: false, error: ACK_STUDENT_NOT_FOUND };
  const date = parseDiggingDate(dugOn, toKstDateInputValue());
  if (!date.ok) return date;
  return { ok: true, studentId, dugOn: date.value };
}

/**
 * 디깅한 날을 확인함으로 표시한다(피드백 없이 처리). 다시 보내도 성공이며 확인 시각을 지금으로 바꾼다
 * (확인한 뒤 새 트랙이 올라와 다시 처리할 일에 온 날을 다시 확인하는 경우).
 */
export async function ackDiggingDay(studentId: string, dugOn: string): Promise<DiggingDayAckResult> {
  await requireAdmin();
  const target = await resolveAckTarget(studentId, dugOn);
  if (!target.ok) return { success: false, error: target.error };
  const ackedAt = new Date(Math.floor(Date.now() / 1000) * 1000);
  await createDb()
    .insert(diggingDayAcks)
    .values({ studentId: target.studentId, dugOn: target.dugOn, ackedAt })
    .onConflictDoUpdate({ target: [diggingDayAcks.studentId, diggingDayAcks.dugOn], set: { ackedAt } });
  revalidateDiggingFeedback(target.studentId);
  return { success: true };
}

/** 확인을 취소한다. 확인이 없어도 성공이다. */
export async function unackDiggingDay(studentId: string, dugOn: string): Promise<DiggingDayAckResult> {
  await requireAdmin();
  const target = await resolveAckTarget(studentId, dugOn);
  if (!target.ok) return { success: false, error: target.error };
  await createDb()
    .delete(diggingDayAcks)
    .where(and(eq(diggingDayAcks.studentId, target.studentId), eq(diggingDayAcks.dugOn, target.dugOn)));
  revalidateDiggingFeedback(target.studentId);
  return { success: true };
}

/** 업무함 디깅 "모두 확인": 지금 피드백·확인을 기다리는 날(수강 중인 학생)을 모두 확인함으로 표시하고 그 날들을 돌려준다. */
export async function ackAllDiggingDays(): Promise<AckAllDiggingDaysResult> {
  await requireAdmin();
  const days = await ackAllWaitingDiggingDays(createDb(), Date.now() / 1000);
  revalidatePath("/dashboard/admin/digging");
  revalidatePath("/dashboard/admin");
  for (const studentId of new Set(days.map((day) => day.studentId))) revalidatePath(`/dashboard/admin/students/${studentId}`);
  return { success: true, days };
}

/** "모두 확인"의 되돌리기: 돌려받은 날들의 확인을 한 번에 취소한다. 올바르지 않은 항목은 건너뛴다. */
export async function unackDiggingDays(days: DiggingDayRef[]): Promise<DiggingDayAckResult> {
  await requireAdmin();
  if (!Array.isArray(days) || days.length > DIGGING_ACK_BATCH_LIMIT) return { success: false, error: "확인 취소할 날이 너무 많습니다. 디깅 화면에서 하나씩 취소해 주세요." };
  const today = toKstDateInputValue();
  const valid = days.filter((day): day is DiggingDayRef => typeof day?.studentId === "string" && !!day.studentId && parseDiggingDate(day.dugOn, today).ok);
  if (valid.length === 0) return { success: true };
  const db = createDb();
  const payload = JSON.stringify(valid.map((day) => [day.studentId, day.dugOn]));
  await db.run(sql`
    DELETE FROM digging_day_acks
    WHERE (student_id, dug_on) IN (SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(${payload}))`);
  revalidatePath("/dashboard/admin/digging");
  revalidatePath("/dashboard/admin");
  for (const studentId of new Set(valid.map((day) => day.studentId))) revalidatePath(`/dashboard/admin/students/${studentId}`);
  return { success: true };
}

function revalidateDiggingFeedback(studentId: string): void {
  revalidatePath("/dashboard/student/digging");
  revalidatePath("/dashboard/admin/digging");
  revalidatePath("/dashboard/admin");
  revalidatePath(`/dashboard/admin/students/${studentId}`);
}
