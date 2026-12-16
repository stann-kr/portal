/**
 * 학생 홈 "오늘 할 것"의 도착한 것(캔버스 Simplify1216 ④): 과제 피드백, 디깅 피드백, 질문 답변.
 * 실제로 도착한 시각(피드백·답글이 생긴 시각)을 함께 읽어 홈이 그 순서로 섞는다. 학생 본인 것만 읽는다.
 */
import { and, desc, eq, gte, isNull, max, ne } from "drizzle-orm";
import type { DrizzleDb } from "@/db/client";
import { assignments, assignmentTasks, diggingFeedbacks, feedbacks, qnaReplies, qnaThreads } from "@/db/schema";
import { describeAssignmentSubmission } from "./unified-item-normalization";

export type StudentHomeArrivalKind = "assignmentFeedback" | "diggingFeedback" | "qnaAnswer";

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
      .where(and(eq(assignments.studentId, studentId), gte(feedbacks.createdAt, since)))
      .groupBy(assignments.id)
      .orderBy(desc(feedbackArrived))
      .limit(HOME_ARRIVAL_PER_KIND),
    db
      .select({ dugOn: diggingFeedbacks.dugOn, createdAt: diggingFeedbacks.createdAt })
      .from(diggingFeedbacks)
      .where(and(eq(diggingFeedbacks.studentId, studentId), gte(diggingFeedbacks.createdAt, since)))
      .orderBy(desc(diggingFeedbacks.createdAt))
      .limit(HOME_ARRIVAL_PER_KIND),
    // 답이 온 질문: 학생이 아닌 사람(Stann)이 남긴 가장 최근 답글 시각. 답변 완료 상태인 질문만 본다.
    db
      .select({ id: qnaThreads.id, title: qnaThreads.title, arrivedAt: answerArrived })
      .from(qnaReplies)
      .innerJoin(qnaThreads, eq(qnaThreads.id, qnaReplies.threadId))
      .where(and(
        eq(qnaThreads.studentId, studentId),
        isNull(qnaThreads.deletedAt),
        eq(qnaThreads.status, "ANSWERED"),
        ne(qnaReplies.authorId, studentId),
        gte(qnaReplies.createdAt, since),
      ))
      .groupBy(qnaThreads.id)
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
