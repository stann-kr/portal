/**
 * @file src/lib/actions/createMenu.ts
 * @description "+ 만들기"(캔버스 Simplify1216 ⑤)에서 Stann이 고를 대상: 수강 중인 학생과 그룹, 오늘 레슨 시각. 관리자 전용.
 */
"use server";

import { createDb, createDbContext } from "@/db/client";
import { requireAdmin } from "@/lib/auth-guard";
import { buildCreateMenuTargets, type CreateMenuTargets } from "@/lib/admin-create-targets";
import { kstDayRange } from "@/lib/admin-work-inbox";
import { listLessonGroups } from "@/lib/lesson-groups";
import { queryLessonsInRange, queryStudentRosterStats } from "@/lib/student-roster";

/** 메뉴를 열 때 한 번 읽는다. 바깥 캘린더 구독은 읽지 않는다(포탈 레슨만으로 오늘·다음 레슨을 정한다). */
export async function getCreateMenuTargets(): Promise<CreateMenuTargets> {
  await requireAdmin();
  const db = createDb();
  const now = new Date();
  const [students, groups, todayLessons] = await Promise.all([
    queryStudentRosterStats(db, now),
    listLessonGroups(createDbContext()),
    queryLessonsInRange(db, kstDayRange(now)),
  ]);
  return buildCreateMenuTargets({ students, groups, todayLessons, now });
}
