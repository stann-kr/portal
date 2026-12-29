/**
 * @file src/lib/actions/today-lesson-briefs.ts
 * @description 업무함 "오늘 레슨" 줄에 붙이는 수업 준비 요약(관리자 전용): 학생마다 오늘보다 앞선 가장 최근 날짜 메모 한 줄과
 * 마감이 지난 미제출 과제 수. 비공개 메모라 원문 HTML은 내려보내지 않고 서버에서 짧은 평문으로 바꾼다.
 */
"use server";

import { and, count, eq, inArray, isNull, lt, max, ne, notExists } from "drizzle-orm";
import { createDb } from "@/db/client";
import { assignments, assignmentTasks, instructorMemos } from "@/db/schema";
import type { TodayLessonBrief } from "@/lib/admin-work-inbox";
import { kstTodayKey } from "@/lib/assignment-recurrence";
import { requireAdmin } from "@/lib/auth-guard";
import { mentionExcerpt } from "@/lib/mentions";

/** 한 줄 말줄임이라 넓은 화면을 채울 만큼만 내려보낸다. */
const MEMO_EXCERPT_LENGTH = 100;
/** D1 bind 제한(100) 안에서 한 번에 읽는 학생 수. */
const STUDENT_LIMIT = 90;

/** 오늘 레슨이 있는 학생들의 요약을 한 번에 읽는다. 메모도 밀린 과제도 없는 학생은 결과에 없다. */
export async function getTodayLessonBriefs(studentIds: readonly string[], now: Date): Promise<Record<string, TodayLessonBrief>> {
  await requireAdmin();
  const ids = [...new Set(studentIds)].slice(0, STUDENT_LIMIT);
  if (ids.length === 0) return {};
  const db = createDb();
  // 학생마다 최근 날짜 하나를 먼저 고른다. 전체 개수 제한으로 읽으면 메모가 많은 학생이 다른 학생을 밀어낸다.
  const latest = db
    .select({ studentId: instructorMemos.studentId, memoDate: max(instructorMemos.memoDate).as("latest_memo_date") })
    .from(instructorMemos)
    .where(and(
      inArray(instructorMemos.studentId, ids),
      lt(instructorMemos.memoDate, kstTodayKey(now)),
      ne(instructorMemos.contentHtml, ""),
    ))
    .groupBy(instructorMemos.studentId)
    .as("latest_memo");
  const [memos, overdue] = await Promise.all([
    db
      .select({ studentId: instructorMemos.studentId, date: instructorMemos.memoDate, contentHtml: instructorMemos.contentHtml })
      .from(instructorMemos)
      .innerJoin(latest, and(eq(latest.studentId, instructorMemos.studentId), eq(latest.memoDate, instructorMemos.memoDate))),
    db
      .select({ studentId: assignmentTasks.studentId, total: count() })
      .from(assignmentTasks)
      .where(and(
        inArray(assignmentTasks.studentId, ids),
        isNull(assignmentTasks.closedAt),
        lt(assignmentTasks.dueAt, now),
        notExists(db.select({ id: assignments.id }).from(assignments)
          .where(and(eq(assignments.taskId, assignmentTasks.id), eq(assignments.studentId, assignmentTasks.studentId)))),
      ))
      .groupBy(assignmentTasks.studentId),
  ]);
  const briefs: Record<string, TodayLessonBrief> = {};
  for (const memo of memos) {
    if (memo.date) briefs[memo.studentId] = { memo: { date: memo.date, text: mentionExcerpt(memo.contentHtml, MEMO_EXCERPT_LENGTH) }, overdueCount: 0 };
  }
  for (const row of overdue) briefs[row.studentId] = { memo: briefs[row.studentId]?.memo ?? null, overdueCount: row.total };
  return briefs;
}
