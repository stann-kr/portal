import assert from "node:assert/strict";
import test from "node:test";
import {
  CREATE_MENU_ITEMS,
  createItemHref,
  createMenuReturnTo,
  createTargetHref,
  resolveCreatePresetStudentId,
  STUDENT_FREE_SUBMISSION_HREF,
} from "./create-menu";

test("+ 만들기 항목: 학생 6개, Stann 5개(캔버스 Simplify1216 ⑤)", () => {
  assert.deepEqual(CREATE_MENU_ITEMS.student.map((item) => item.label), ["노트 쓰기", "질문하기", "디깅 트랙 추가", "자유 제출", "일정 추가", "글쓰기"]);
  assert.deepEqual(CREATE_MENU_ITEMS.admin.map((item) => item.label), ["수업 노트", "레슨 예약", "과제 내기", "공지·글쓰기", "수강생 추가"]);
  // 디깅 트랙 추가는 디깅 탭을 거치지 않고 입력창(대화상자)을 바로 연다.
  assert.equal(CREATE_MENU_ITEMS.student.find((item) => item.id === "digging")?.action, "dialog");
  assert.equal(createItemHref("student", "digging", "/dashboard/student"), null);
  // 대상이 필요한 Stann 항목은 같은 창에서 고른다.
  assert.deepEqual(CREATE_MENU_ITEMS.admin.filter((item) => item.action === "target").map((item) => item.id), ["lesson-note", "assignment"]);
});

test("주소로 여는 항목은 기존 작성 화면으로 가고 연 화면으로 돌아온다", () => {
  const back = "/dashboard/student?section=today";
  assert.equal(createItemHref("student", "qna", back), `/dashboard/qna/new?returnTo=${encodeURIComponent(back)}`);
  assert.equal(createItemHref("student", "post", back), `/community/new?returnTo=${encodeURIComponent(back)}`);
  assert.equal(createItemHref("student", "free", back), STUDENT_FREE_SUBMISSION_HREF);
  assert.match(createItemHref("student", "note", back) ?? "", /^\/dashboard\/student\/notes\/new\?returnTo=/u);
  assert.equal(createItemHref("admin", "student", back), "/dashboard/admin/students/new");
  assert.equal(createItemHref("admin", "lesson", back), null, "레슨 예약은 대화상자");
});

test("돌아올 주소에는 한 번 쓰는 값(create·compose·returnTo)을 남기지 않는다", () => {
  assert.equal(createMenuReturnTo("/dashboard/admin", "?section=schedule&create=lesson&student=s1"), "/dashboard/admin?section=schedule&student=s1");
  assert.equal(createMenuReturnTo("/dashboard/admin/students/s1", "?tab=assignments&compose=task&returnTo=%2Fx"), "/dashboard/admin/students/s1?tab=assignments");
  assert.equal(createMenuReturnTo("/community", ""), "/community");
});

test("학생 화면(그 아래 노트 화면 포함) 안에서 연 만들기는 그 학생으로 정해진다", () => {
  assert.equal(resolveCreatePresetStudentId("/dashboard/admin/students/s%201"), "s 1");
  assert.equal(resolveCreatePresetStudentId("/dashboard/admin/students/s1/notes"), "s1");
  assert.equal(resolveCreatePresetStudentId("/dashboard/admin/students/s1/notes/new"), "s1");
  assert.equal(resolveCreatePresetStudentId("/dashboard/admin/students/new"), null, "수강생 추가 화면");
  assert.equal(resolveCreatePresetStudentId("/dashboard/admin/students/archived"), null);
  assert.equal(resolveCreatePresetStudentId("/dashboard/admin/students/archived/s1"), null);
  assert.equal(resolveCreatePresetStudentId("/dashboard/admin"), null);
  assert.equal(resolveCreatePresetStudentId("/dashboard/admin/notes"), null);
});

test("그룹 노트(함께 보는 노트 하나)와 그룹 과제(학생마다 따로)는 다른 작성 화면을 연다", () => {
  const back = "/dashboard/admin?section=work";
  const group = { kind: "group" as const, memberIds: ["a", "b"] };
  assert.equal(createTargetHref("lesson-note", group, back), `/dashboard/admin/students/a/notes/new?space=group&returnTo=${encodeURIComponent(back)}`);
  assert.equal(createTargetHref("lesson-note", { kind: "student", id: "b" }, back), `/dashboard/admin/students/b/notes/new?returnTo=${encodeURIComponent(back)}`);
  assert.equal(createTargetHref("assignment", group, back), `/dashboard/admin/students/a?tab=assignments&compose=task&returnTo=${encodeURIComponent(back)}&recipients=group`);
  assert.equal(createTargetHref("assignment", { kind: "student", id: "b" }, back), `/dashboard/admin/students/b?tab=assignments&compose=task&returnTo=${encodeURIComponent(back)}`);
  assert.equal(createTargetHref("assignment", { kind: "group", memberIds: [] }, back), null, "멤버 없는 그룹");
});
