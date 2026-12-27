/**
 * 학생 홈 "오늘 할 것"의 도착한 것(캔버스 Simplify1216 ④): 과제 피드백, 디깅 피드백, 질문 답변.
 * 실제로 도착한 시각(피드백·답글이 생긴 시각)을 함께 읽어 홈이 그 순서로 섞는다. 학생 본인 것만 읽는다.
 * 학생이 줄을 열거나 "확인"을 누르면 student_home_arrival_reads(0047)에 화면에 보인 도착 시각을 남기고, 그 뒤에 새로 도착한 것만 다시 보인다.
 */
import { and, desc, eq, gt, gte, isNull, max, ne, or, sql, type SQLWrapper } from "drizzle-orm";
import type { DrizzleDb } from "@/db/client";
import {
  assignments,
  assignmentTasks,
  diggingFeedbacks,
  feedbacks,
  qnaReplies,
  qnaThreads,
  STUDENT_HOME_ARRIVAL_KINDS,
  studentHomeArrivalReads,
} from "@/db/schema";
import { describeAssignmentSubmission } from "./unified-item-normalization";

export type StudentHomeArrivalKind = (typeof STUDENT_HOME_ARRIVAL_KINDS)[number];

export function isStudentHomeArrivalKind(value: unknown): value is StudentHomeArrivalKind {
  return typeof value === "string" && (STUDENT_HOME_ARRIVAL_KINDS as readonly string[]).includes(value);
}

export type StudentHomeArrival = {
  kind: StudentHomeArrivalKind;
  /** 과제 제출 id, 디깅 날짜(YYYY-MM-DD), 질문 스레드 id. */
  id: string;
  title: string;
  arrivedAt: Date;
};

/** 홈에 두는 도착 기간. 그보다 오래된 피드백·답변은 과제·디깅·소통 화면에서 본다. */
export const HOME_ARRIVAL_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;
/** 종류마다 최근 몇 건까지 읽는다. */
export const HOME_ARRIVAL_PER_KIND = 3;

function toDate(value: Date | number | null | undefined): Date | null {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value * 1000);
  return Number.isFinite(date.getTime()) ? date : null;
}

/** 최근 도착한 피드백·답변(종류마다 최신 몇 건). 기간 안에 도착한 것만 돌려준다. */
export async function queryStudentHomeArrivals(
  db: DrizzleDb,
  studentId: string,
  referenceTime: Date,
): Promise<StudentHomeArrival[]> {
  const since = new Date(referenceTime.getTime() - HOME_ARRIVAL_WINDOW_MS);
  const feedbackArrived = max(feedbacks.createdAt);
  const answerArrived = max(qnaReplies.createdAt);
  // 확인 기록은 학생·종류·항목마다 한 줄이라 left join해도 피드백·답글 줄 수가 늘지 않는다. 확인 뒤에 새로 도착한 것만 남긴다.
  const seenAt = max(studentHomeArrivalReads.seenAt);
  const readJoin = (kind: StudentHomeArrivalKind, itemId: SQLWrapper) => and(
    eq(studentHomeArrivalReads.studentId, studentId),
    eq(studentHomeArrivalReads.kind, kind),
    eq(studentHomeArrivalReads.itemId, itemId),
  );
  const [assignmentRows, diggingRows, answerRows] = await Promise.all([
    db
      .select({
        id: assignments.id,
        mediaUrl: assignments.mediaUrl,
        taskTitle: assignmentTasks.title,
        arrivedAt: feedbackArrived,
      })
      .from(feedbacks)
      .innerJoin(assignments, eq(assignments.id, feedbacks.assignmentId))
      .leftJoin(assignmentTasks, eq(assignmentTasks.id, assignments.taskId))
      .leftJoin(studentHomeArrivalReads, readJoin("assignmentFeedback", assignments.id))
      .where(and(eq(assignments.studentId, studentId), gte(feedbacks.createdAt, since)))
      .groupBy(assignments.id)
      .having(or(isNull(seenAt), gt(feedbackArrived, seenAt)))
      .orderBy(desc(feedbackArrived))
      .limit(HOME_ARRIVAL_PER_KIND),
    db
      .select({ dugOn: diggingFeedbacks.dugOn, createdAt: diggingFeedbacks.createdAt })
      .from(diggingFeedbacks)
      .leftJoin(studentHomeArrivalReads, readJoin("diggingFeedback", diggingFeedbacks.dugOn))
      .where(and(
        eq(diggingFeedbacks.studentId, studentId),
        gte(diggingFeedbacks.createdAt, since),
        or(isNull(studentHomeArrivalReads.seenAt), gt(diggingFeedbacks.createdAt, studentHomeArrivalReads.seenAt)),
      ))
      .orderBy(desc(diggingFeedbacks.createdAt))
      .limit(HOME_ARRIVAL_PER_KIND),
    // 답이 온 질문: 학생이 아닌 사람(Stann)이 남긴 가장 최근 답글 시각. 답변 완료 상태인 질문만 본다.
    db
      .select({ id: qnaThreads.id, title: qnaThreads.title, arrivedAt: answerArrived })
      .from(qnaReplies)
      .innerJoin(qnaThreads, eq(qnaThreads.id, qnaReplies.threadId))
      .leftJoin(studentHomeArrivalReads, readJoin("qnaAnswer", qnaThreads.id))
      .where(and(
        eq(qnaThreads.studentId, studentId),
        isNull(qnaThreads.deletedAt),
        eq(qnaThreads.status, "ANSWERED"),
        ne(qnaReplies.authorId, studentId),
        gte(qnaReplies.createdAt, since),
      ))
      .groupBy(qnaThreads.id)
      .having(or(isNull(seenAt), gt(answerArrived, seenAt)))
      .orderBy(desc(answerArrived))
      .limit(HOME_ARRIVAL_PER_KIND),
  ]);

  const arrivals: StudentHomeArrival[] = [];
  for (const row of assignmentRows) {
    const arrivedAt = toDate(row.arrivedAt);
    if (arrivedAt) arrivals.push({ kind: "assignmentFeedback", id: row.id, title: describeAssignmentSubmission(row), arrivedAt });
  }
  for (const row of diggingRows) {
    const arrivedAt = toDate(row.createdAt);
    if (arrivedAt) arrivals.push({ kind: "diggingFeedback", id: row.dugOn, title: `${row.dugOn.slice(5).replace("-", ".")} 디깅`, arrivedAt });
  }
  for (const row of answerRows) {
    const arrivedAt = toDate(row.arrivedAt);
    if (arrivedAt) arrivals.push({ kind: "qnaAnswer", id: row.id, title: row.title, arrivedAt });
  }
  return arrivals.sort((a, b) => b.arrivedAt.getTime() - a.arrivedAt.getTime());
}

/**
 * 학생이 도착한 것 하나를 확인했다(줄을 열었거나 "확인"을 눌렀다). 학생 본인의 항목일 때만 남기고, 아니면 false.
 * 학생 소유와 화면에 보인 도착 시각을 함께 확인한다. 늦은 요청은 더 최근의 확인을 되돌리지 않는다.
 */
export async function recordStudentHomeArrivalSeen(
  db: DrizzleDb,
  studentId: string,
  kind: StudentHomeArrivalKind,
  itemId: string,
  seenAt: Date,
): Promise<boolean> {
  if (!itemId || itemId.length > 200) return false;
  const owned = kind === "assignmentFeedback"
    ? await db.select({ id: assignments.id }).from(assignments)
      .innerJoin(feedbacks, eq(feedbacks.assignmentId, assignments.id))
      .where(and(eq(assignments.id, itemId), eq(assignments.studentId, studentId), eq(feedbacks.createdAt, seenAt))).limit(1)
    : kind === "diggingFeedback"
      ? await db.select({ id: diggingFeedbacks.dugOn }).from(diggingFeedbacks)
        .where(and(eq(diggingFeedbacks.studentId, studentId), eq(diggingFeedbacks.dugOn, itemId), eq(diggingFeedbacks.createdAt, seenAt))).limit(1)
      : await db.select({ id: qnaThreads.id }).from(qnaThreads)
        .innerJoin(qnaReplies, eq(qnaReplies.threadId, qnaThreads.id))
        .where(and(eq(qnaThreads.id, itemId), eq(qnaThreads.studentId, studentId), isNull(qnaThreads.deletedAt),
          eq(qnaThreads.status, "ANSWERED"), ne(qnaReplies.authorId, studentId), eq(qnaReplies.createdAt, seenAt))).limit(1);
  if (owned.length === 0) return false;
  await db
    .insert(studentHomeArrivalReads)
    .values({ studentId, kind, itemId, seenAt })
    .onConflictDoUpdate({
      target: [studentHomeArrivalReads.studentId, studentHomeArrivalReads.kind, studentHomeArrivalReads.itemId],
      set: { seenAt: sql`max(${studentHomeArrivalReads.seenAt}, excluded.seen_at)` },
    });
  return true;
}

/**
 * 방금 남긴 확인을 되돌린다(홈 "확인" 뒤 6초 되돌리기). 그 학생 본인의 확인 기록만 지우므로 남의 기록은 건드리지 않는다.
 * 기록이 없어지면 그 줄은 확인 전처럼 다시 보인다(확인 전에도 보이던 줄이라 보이는 범위는 같다).
 */
export async function clearStudentHomeArrivalSeen(
  db: DrizzleDb,
  studentId: string,
  kind: StudentHomeArrivalKind,
  itemId: string,
  seenAt: Date,
): Promise<boolean> {
  if (!itemId || itemId.length > 200) return false;
  const removed = await db.delete(studentHomeArrivalReads).where(and(
    eq(studentHomeArrivalReads.studentId, studentId),
    eq(studentHomeArrivalReads.kind, kind),
    eq(studentHomeArrivalReads.itemId, itemId),
    eq(studentHomeArrivalReads.seenAt, seenAt),
  )).returning({ id: studentHomeArrivalReads.itemId });
  return removed.length > 0;
}
