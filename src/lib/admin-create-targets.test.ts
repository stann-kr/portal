import assert from "node:assert/strict";
import test from "node:test";
import { buildCreateMenuTargets } from "./admin-create-targets";
import type { StudentRosterStat } from "./student-roster";

const NOW = new Date("2026-12-17T03:00:00.000Z"); // KST 12:00

function student(id: string, name: string, nextLesson: string | null = null): StudentRosterStat {
  return {
    id,
    email: `${id}@example.com`,
    displayName: name,
    createdAt: NOW,
    currentModule: null,
    nextLessonDate: nextLesson ? new Date(nextLesson) : null,
    pendingFeedbackCount: 0,
    openQnaCount: 0,
  };
}

test("+ 만들기 대상: 오늘 레슨이 있는 학생·그룹이 맨 위(시각순), 이미 시작한 오늘 수업도 오늘이다", () => {
  const targets = buildCreateMenuTargets({
    students: [
      student("none", "가학생"),
      student("next", "나학생", "2026-12-18T06:00:00.000Z"),
      student("late", "다학생", "2026-12-24T01:00:00.000Z"),
      student("evening", "라학생"),
      student("morning", "마학생", "2026-12-24T01:00:00.000Z"),
    ],
    groups: [
      { id: "g-empty", name: "빈 그룹", memberIds: ["gone"] },
      { id: "g-other", name: "가 그룹", memberIds: ["none"] },
      { id: "g-today", name: "화요 그룹", memberIds: ["evening", "next"] },
    ],
    todayLessons: [
      { studentId: "evening", at: new Date("2026-12-17T05:00:00.000Z") }, // KST 14:00 라학생 개인 레슨
      { studentId: "evening", at: new Date("2026-12-17T10:00:00.000Z") }, // KST 19:00 화요 그룹레슨
      { studentId: "next", at: new Date("2026-12-17T10:00:00.000Z") },
      { studentId: "morning", at: new Date("2026-12-17T01:00:00.000Z") }, // KST 10:00, 이미 지남
      { studentId: "gone", at: new Date("2026-12-17T02:00:00.000Z") }, // 수강 중이 아닌 학생
    ],
    now: NOW,
  });

  assert.deepEqual(targets.students.map((target) => target.id), ["morning", "evening", "next", "late", "none"]);
  assert.equal(targets.students[0]?.meta, "오늘 10:00");
  assert.equal(targets.students[1]?.meta, "오늘 14:00");
  assert.equal(targets.students[2]?.meta, "오늘 19:00");
  assert.equal(targets.students[4]?.meta, "예정 레슨 없음");
  // 멤버가 남지 않은 그룹은 뺀다. 오늘 레슨이 있는 그룹이 위다.
  assert.deepEqual(targets.groups.map((group) => group.id), ["g-today", "g-other"]);
  // 그룹 시각은 멤버 모두에게 같은 시각으로 있는 레슨(그룹레슨)이다. 라학생의 14:00 개인 레슨은 그룹 시각이 아니다.
  assert.equal(targets.groups[0]?.meta, "오늘 19:00 · 라학생 · 나학생");
  assert.deepEqual(targets.groups[0]?.memberIds, ["evening", "next"]);
});
