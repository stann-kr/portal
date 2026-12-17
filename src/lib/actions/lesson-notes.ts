/**
 * @file src/lib/actions/lesson-notes.ts
 * @description Stann 레슨 행의 "수업 노트"·업무함 "수업 열기"에 쓰는 날짜별 노트 조회(Admin 전용).
 */
"use server";

import { createDb, createDbContext } from "@/db/client";
import { requireAdmin, requireStudentTarget } from "@/lib/auth-guard";
import { queryDayLessonNotes, queryGroupLessonNoteIds, queryLessonNoteIds, queryMemoDayNotes } from "@/lib/lesson-note-query";
import { validNoteMemoDate } from "@/lib/note-memo-date";
import type { DayLessonNote } from "@/lib/admin-work-inbox";
import { readStudentLessonGroupId } from "@/lib/lesson-groups";

/**
 * 학생 한 명의 레슨 목록 노트 id(학생 상세). 개인 노트는 "학생:KST 날짜", 그 학생이 지금 속한 그룹의 그룹 노트는
 * "group:그룹:KST 날짜" 열쇠다(그룹레슨 줄은 그룹 노트만 본다, 캔버스 UxReview1120Policies ⑪). 그룹은 서버가 학생에게서 정한다.
 */
export async function getLessonNoteIdsForStudent(studentId: string): Promise<Record<string, string>> {
  const student = await requireStudentTarget(studentId);
  const db = createDb();
  const groupId = await readStudentLessonGroupId(createDbContext(), student.id);
  const [personal, grouped] = await Promise.all([
    queryLessonNoteIds(db, [student.id]),
    groupId ? queryGroupLessonNoteIds(db, { groupId }) : Promise.resolve({}),
  ]);
  return { ...personal, ...grouped };
}

/** 하루 동안의 개인·그룹 노트(업무함 오늘 레슨 "수업 열기"가 열거나 고른다). */
export async function getDayLessonNotes(range: { from: Date; to: Date }): Promise<DayLessonNote[]> {
  await requireAdmin();
  return queryDayLessonNotes(createDb(), range);
}

/** 날짜 메모의 학생과 그 학생의 현재 그룹만 조회한다. */
export async function getMemoDayNotes(studentId: string, date: string, page = 0) {
  const student = await requireStudentTarget(studentId);
  if (!validNoteMemoDate(date) || !Number.isSafeInteger(page) || page < 0 || page > 100_000) return null;
  const groupId = await readStudentLessonGroupId(createDbContext(), student.id);
  return queryMemoDayNotes(createDb(), student.id, groupId, date, page);
}
