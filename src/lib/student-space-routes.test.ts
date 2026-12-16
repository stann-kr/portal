import assert from "node:assert/strict";
import test from "node:test";
import {
  buildAdminStudentDetailHref,
  buildHomeArrivalHref,
  buildStudentDiggingBoardHref,
  resolveStudentDetailTab,
  STUDENT_DIGGING_TIMELINE_HREF,
} from "./student-space-routes";

test("학생 상세 탭은 canonical allowlist로 닫힌다", () => {
  assert.equal(resolveStudentDetailTab("qna"), "qna");
  assert.equal(resolveStudentDetailTab("unknown"), "overview");
  assert.equal(buildAdminStudentDetailHref("student/1", "notes"), "/dashboard/admin/students/student%2F1/notes", "노트 탭은 학생 노트 화면");
});

test("학생 디깅 보드는 호출 문맥을 보존하고 기본 복귀는 워크스페이스 디깅 필터다", () => {
  assert.match(STUDENT_DIGGING_TIMELINE_HREF, /section=workspace&view=all&type=DIGGING/u);
  assert.equal(
    buildStudentDiggingBoardHref("/dashboard/student?section=workspace&view=calendar"),
    "/dashboard/student/digging?returnTo=%2Fdashboard%2Fstudent%3Fsection%3Dworkspace%26view%3Dcalendar",
  );
});

test("홈 도착 줄: 디깅 피드백은 그 날짜 줄(#digging-day-날짜)로, 과제 피드백·답변은 상세로 연다", () => {
  const back = "/dashboard/student?section=today";
  assert.equal(
    buildHomeArrivalHref({ kind: "diggingFeedback", id: "2026-12-14" }, back),
    `/dashboard/student/digging?returnTo=${encodeURIComponent(back)}#digging-day-2026-12-14`,
  );
  assert.equal(buildHomeArrivalHref({ kind: "assignmentFeedback", id: "a1" }, back), `/dashboard/student/assignments/a1?returnTo=${encodeURIComponent(back)}`);
  assert.equal(buildHomeArrivalHref({ kind: "qnaAnswer", id: "q1" }, back), `/dashboard/qna/q1?returnTo=${encodeURIComponent(back)}`);
});
