import assert from "node:assert/strict";
import test from "node:test";
import {
  buildAdminStudentTabHref,
  buildStudentHubSections,
  filterStudentHubEntries,
  resolveStudentHubLocation,
  studentHubCounts,
} from "./student-hub";

const at = (url: string) => {
  const parsed = new URL(url, "http://portal.test");
  return resolveStudentHubLocation(parsed.pathname, parsed.searchParams);
};

test("허브 위치: 학생 상세의 탭(노트는 자기 주소)만 읽고 작성·추가·종료·모든 학생 화면은 허브가 아니다", () => {
  assert.deepEqual(at("/dashboard/admin/students/s1"), { studentId: "s1", tab: "overview" });
  assert.equal(at("/dashboard/admin/students/s1?tab=digging")?.tab, "digging");
  assert.equal(at("/dashboard/admin/students/s1?tab=unknown")?.tab, "overview");
  assert.deepEqual(at("/dashboard/admin/students/s1/notes?q=eq"), { studentId: "s1", tab: "notes" });
  assert.deepEqual(at("/dashboard/admin/students/a%20b/"), { studentId: "a b", tab: "overview" });
  for (const url of [
    "/dashboard/admin/students/s1/notes/new",
    "/dashboard/admin/students/s1/digging",
    "/dashboard/admin/students/new",
    "/dashboard/admin/students/archived",
    "/dashboard/admin/students/archived/s1",
    "/dashboard/admin/notes?student=",
    "/dashboard/admin/assignments",
    "/dashboard/admin/digging?student=s2",
    "/dashboard/admin?section=students",
    "/dashboard/admin/memos",
  ]) {
    assert.equal(at(url), null, url);
  }
});

test("학생을 바꾸면 보고 있던 탭에 머문다(노트는 학생 노트 주소)", () => {
  assert.equal(buildAdminStudentTabHref("s2", "digging"), "/dashboard/admin/students/s2?tab=digging");
  assert.equal(buildAdminStudentTabHref("s2", "notes"), "/dashboard/admin/students/s2/notes");
  assert.equal(buildAdminStudentTabHref("s2", "qna"), "/dashboard/admin/students/s2?tab=qna");
  assert.equal(buildAdminStudentTabHref("a b", "notes"), "/dashboard/admin/students/a%20b/notes");
});

test("목록 묶음: 그룹(이름순)마다 멤버, 나머지는 개인. 거르면 맞는 학생만 남고 빈 그룹은 빠진다", () => {
  const students = [
    { id: "s-kim", name: "김학생", pendingFeedbackCount: 1, openQnaCount: 0 },
    { id: "s-park", name: "박학생", pendingFeedbackCount: 0, openQnaCount: 2 },
    { id: "s-lee", name: "이학생", pendingFeedbackCount: 0, openQnaCount: 0 },
  ];
  const groups = [
    { id: "g-tue", name: "화요 그룹", memberIds: ["s-lee", "s-kim"] },
    { id: "g-empty", name: "가 그룹", memberIds: ["gone"] },
  ];
  assert.deepEqual(
    buildStudentHubSections(students, groups).map((section) => [section.label, section.students.map((student) => student.name)]),
    [["화요 그룹", ["김학생", "이학생"]], ["개인", ["박학생"]]],
  );
  assert.deepEqual(buildStudentHubSections(students, []).map((section) => section.label), ["학생"]);
  assert.deepEqual(filterStudentHubEntries(students, " 박").map((student) => student.id), ["s-park"]);
  assert.deepEqual(buildStudentHubSections(filterStudentHubEntries(students, "박"), groups).map((section) => section.label), ["개인"]);
  assert.deepEqual(studentHubCounts(students[0]!), [{ label: "피드백", value: 1 }]);
  assert.deepEqual(studentHubCounts(students[1]!), [{ label: "질문", value: 2 }]);
  assert.deepEqual(studentHubCounts(students[2]!), []);
});
