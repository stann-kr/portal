import assert from "node:assert/strict";
import { test } from "node:test";
import { groupNoteShareLine, sharedLessonStarts } from "@/lib/lesson-group-rules";
import { formatGroupLessonLabel, selectNextStudentLesson } from "@/components/student-portal/TodaySection";
import type { UnifiedItem } from "@/lib/utils/unifiedItemUtils";

test("그룹레슨은 멤버 모두에게 같은 시작 시각으로 있는 레슨만 묶는다", () => {
  assert.deepEqual(sharedLessonStarts([[300, 100, 200], [200, 100, 400]]), [100, 200]);
  assert.deepEqual(sharedLessonStarts([[100, 200]]), []);
  assert.deepEqual(sharedLessonStarts([[100], [100], [200]]), []);
});

test("학생 홈 다음 레슨 줄은 같은 시각 레슨일 때만 그룹과 함께하는 학생을 덧붙인다", () => {
  const at = new Date("2026-11-18T10:00:00.000Z");
  const group = { name: "화요일반", partnerNames: ["이학생"], sharedLessonStarts: [at.getTime()] };
  assert.equal(formatGroupLessonLabel(group, at), "그룹레슨 · 화요일반 · 이학생님과 함께");
  assert.equal(formatGroupLessonLabel(group, new Date("2026-11-19T10:00:00.000Z")), null);
});

test("그룹 노트 안내 줄은 학생 편집을 막으면 읽기 전용으로 바뀐다", () => {
  const group = { name: "화요 그룹", members: [{ id: "s1", name: "김학생" }, { id: "s2", name: "이학생" }] };
  assert.match(groupNoteShareLine(group, { id: "admin", isAdmin: true }), /함께 고칠 수 있어요/u);
  assert.equal(
    groupNoteShareLine(group, { id: "admin", isAdmin: true }, { studentReadOnly: true }),
    "화요 그룹 노트 · 읽기 전용 · 김학생·이학생에게는 보기만 열려 있어요.",
  );
  assert.equal(groupNoteShareLine(group, { id: "s1", isAdmin: false }, { studentReadOnly: true }), "화요 그룹 노트 · Stann이 읽기 전용으로 두었어요.");
});

test("학생 홈 다음 레슨은 오늘 남은 포탈 레슨을 먼저 고르고 지난 레슨·외부 일정은 건너뛴다", () => {
  const ref = new Date("2026-12-30T03:00:00.000Z"); // 2026-12-30 12:00 KST
  const makeLesson = (id: string, iso: string, kind: "PORTAL" | "GOOGLE_CALENDAR" = "PORTAL"): UnifiedItem => ({
    id,
    type: "EVENT",
    subType: "LESSON",
    title: id,
    date: new Date(iso),
    metadata: {},
    space: { studentId: "student-1", label: "학생" },
    source: { kind, entity: kind === "PORTAL" ? "LESSON" : "EXTERNAL_CALENDAR_EVENT", label: kind === "PORTAL" ? "포탈" : "Google" },
  });
  const pastToday = makeLesson("past-today", "2026-12-30T01:00:00.000Z"); // 10:00 KST
  const externalToday = makeLesson("ext-today", "2026-12-30T04:00:00.000Z", "GOOGLE_CALENDAR"); // 13:00 KST
  const remainToday = makeLesson("remain-today", "2026-12-30T05:00:00.000Z"); // 14:00 KST
  const nextWeek = makeLesson("next-week", "2027-01-06T05:00:00.000Z"); // 1월 6일 14:00 KST

  assert.equal(selectNextStudentLesson([pastToday, externalToday, nextWeek, remainToday], ref)?.id, "remain-today");
  assert.equal(selectNextStudentLesson([pastToday, externalToday, nextWeek], ref)?.id, "next-week");
});
