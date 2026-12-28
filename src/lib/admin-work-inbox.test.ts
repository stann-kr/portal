import assert from "node:assert/strict";
import test from "node:test";
import type { StudentRosterStat } from "./actions/students";
import { buildTodayLessons, buildWorkItems, countWorkItems, kstDayRange, lessonNoteChoices } from "./admin-work-inbox";

function student(id: string): StudentRosterStat {
  return {
    id, email: `${id}@example.com`, displayName: id, createdAt: null, currentModule: null,
    nextLessonDate: null, pendingFeedbackCount: 0, openQnaCount: 0,
  };
}

test("KST 하루는 자정부터 다음 자정까지다(UTC로 오전 9시 전후도 같은 날)", () => {
  assert.deepEqual(kstDayRange(new Date("2026-12-16T14:59:59.000Z")), {
    from: new Date("2026-12-15T15:00:00.000Z"),
    to: new Date("2026-12-16T15:00:00.000Z"),
  });
  assert.equal(kstDayRange(new Date("2026-12-16T15:00:00.000Z")).from.toISOString(), "2026-12-16T15:00:00.000Z");
});

test("오늘 레슨은 같은 학생의 같은 시각을 한 번만 세고, 그룹은 모든 멤버가 같은 시각일 때만 한 줄로 묶는다", () => {
  const students = ["a", "b", "c"].map(student);
  const at = (hour: number) => new Date(Date.UTC(2026, 11, 16, hour));
  const rows = buildTodayLessons([
    { id: "1", studentId: "a", at: at(10) },
    { id: "next:a", studentId: "a", at: at(10) },
    { id: "2", studentId: "b", at: at(10) },
    { id: "3", studentId: "a", at: at(12) },
    { id: "4", studentId: "c", at: at(1) },
    { id: "5", studentId: "gone", at: at(2) },
  ], students, [{ id: "g", name: "화요일반", memberIds: ["a", "b"] }]);
  assert.deepEqual(rows.map((row) => [row.kind, row.kind === "group" ? row.group.name : row.student.id, row.at.getUTCHours()]), [
    ["student", "c", 1],
    ["group", "화요일반", 10],
    ["student", "a", 12],
  ]);
});

test("수업 열기 후보: 학생 줄은 개인 노트와 그 학생 그룹의 노트, 그룹 줄은 그 그룹 노트만", () => {
  const groups = [{ id: "g", name: "화요일반", memberIds: ["a", "b"] }, { id: "h", name: "목요일반", memberIds: ["c", "d"] }];
  const notes = [
    { id: "pa", title: "개인", studentId: "a", groupId: null },
    { id: "pb", title: "다른 학생", studentId: "b", groupId: null },
    { id: "gg", title: "그룹", studentId: null, groupId: "g" },
    { id: "gh", title: "다른 그룹", studentId: null, groupId: "h" },
  ];
  const at = new Date();
  assert.deepEqual(lessonNoteChoices({ kind: "student", id: "1", at, student: student("a") }, notes, groups).map((choice) => [choice.id, choice.space]), [
    ["pa", "개인"],
    ["gg", "그룹"],
  ]);
  assert.deepEqual(
    lessonNoteChoices({ kind: "group", id: "2", at, group: { id: "g", name: "화요일반" }, members: [student("a"), student("b")] }, notes, groups).map((choice) => choice.id),
    ["gg"],
  );
});

test("처리할 일은 종류 순서로 한 목록이고, 개수는 서버가 센 전체 수가 더 크면 그 수를 쓴다", () => {
  const items = buildWorkItems({
    pendingAssignments: [
      { id: "late", mediaUrl: null, submittedAt: new Date("2026-12-02"), studentId: "a", studentName: "a", studentEmail: "a@x" },
      { id: "early", mediaUrl: null, submittedAt: new Date("2026-12-01"), studentId: "a", studentName: "a", studentEmail: "a@x" },
    ],
    threads: [
      { id: "t", title: "질문", status: "OPEN", createdAt: null, updatedAt: null, studentId: "a", studentName: "a", studentEmail: "a@x" },
      { id: "done", title: "답함", status: "ANSWERED", createdAt: null, updatedAt: null, studentId: "a", studentName: "a", studentEmail: "a@x" },
    ],
    diggingDays: [
      { studentId: "a", dugOn: "2026-12-10", trackCount: 1, playlistCount: 0, nameCount: 0 },
      { studentId: "a", dugOn: "2026-12-03", trackCount: 2, playlistCount: 0, nameCount: 0 },
    ],
    mentions: [{ id: "m", postId: "p", commentId: null, postTitle: "글", authorName: "b", excerpt: "", createdAt: new Date() }],
  });
  assert.deepEqual(items.map((item) => item.id), [
    "feedback:early", "feedback:late", "question:t", "digging:a:2026-12-03", "digging:a:2026-12-10", "mention:m",
  ]);
  assert.deepEqual(countWorkItems(items, { mention: 21, digging: 1 }), { feedback: 2, question: 1, digging: 2, mention: 21, all: 26 });
});
