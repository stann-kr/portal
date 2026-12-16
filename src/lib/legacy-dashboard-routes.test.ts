import assert from "node:assert/strict";
import test from "node:test";
import {
  canonicalInAppHref,
  getLegacyCalendarRedirect,
  getLegacyCurriculumRedirect,
  legacyRedirectTarget,
  STUDENT_LEGACY_REDIRECTS,
} from "./legacy-dashboard-routes";

test("legacy dashboard route는 정확한 canonical section과 view를 보존한다", () => {
  assert.equal(getLegacyCalendarRedirect("student"), "/dashboard/student?section=workspace&view=calendar");
  assert.equal(getLegacyCalendarRedirect("admin"), "/dashboard/admin?section=schedule&view=calendar");
  assert.match(STUDENT_LEGACY_REDIRECTS.curriculum, /view=curriculum/u);
  assert.match(STUDENT_LEGACY_REDIRECTS.assignments, /view=assignments/u);
});

test("커리큘럼을 숨기면 예전 커리큘럼 주소는 학생 캘린더로 간다", () => {
  assert.equal(getLegacyCurriculumRedirect(false), "/dashboard/student?section=workspace&view=calendar");
  assert.equal(getLegacyCurriculumRedirect(true), STUDENT_LEGACY_REDIRECTS.curriculum);
  assert.equal(getLegacyCurriculumRedirect(), "/dashboard/student?section=workspace&view=calendar");
});

const go = (pathname: string, search = "", role: "admin" | "student" | null = "student") =>
  legacyRedirectTarget({ role, pathname, search });

test("예전 캘린더 주소는 역할의 캘린더로 가며 날짜·항목(관리자는 학생도)을 넘긴다", () => {
  assert.equal(go("/dashboard/calendar"), "/dashboard/student?section=workspace&view=calendar");
  assert.equal(go("/dashboard/calendar/"), "/dashboard/student?section=workspace&view=calendar", "끝 / 도 같다");
  assert.equal(
    go("/dashboard/calendar", "?date=2026-12-01&item=PORTAL%3ALESSON%3Al1&student=s1&junk=1"),
    "/dashboard/student?section=workspace&view=calendar&date=2026-12-01&item=PORTAL%3ALESSON%3Al1",
  );
  assert.equal(
    go("/dashboard/calendar", "?student=s1&date=2026-12-01&item=x", "admin"),
    "/dashboard/admin?section=schedule&view=calendar&student=s1&date=2026-12-01&item=x",
  );
  assert.equal(go("/dashboard/calendar", "", null), null, "역할을 모르면(앱 안 알림 이동) 서버에 맡긴다");
});

test("예전 학생 과제·커리큘럼 주소는 학생 워크스페이스 보기로 간다(task를 넘긴다)", () => {
  assert.equal(go("/dashboard/student/assignments", "?task=t-1&returnTo=%2Fx"), "/dashboard/student?section=workspace&view=assignments&task=t-1");
  assert.equal(go("/dashboard/student/assignments"), "/dashboard/student?section=workspace&view=assignments");
  assert.equal(go("/dashboard/student/curriculum"), getLegacyCurriculumRedirect());
  assert.equal(go("/dashboard/student/assignments/a-1"), null, "과제 상세는 관리자도 쓰는 정식 주소");
  assert.equal(go("/dashboard/student/assignments/analysis/t-1"), null);
});

test("예전 관리자 학생 디깅 주소는 디깅 탭으로 가고 나머지 query를 넘긴다", () => {
  assert.equal(go("/dashboard/admin/students/s-1/digging", "", "admin"), "/dashboard/admin/students/s-1?tab=digging");
  assert.equal(
    go("/dashboard/admin/students/s%201/digging", "?returnTo=%2Fdashboard%2Fadmin%2Fdigging&tab=overview", "admin"),
    "/dashboard/admin/students/s%201?tab=digging&returnTo=%2Fdashboard%2Fadmin%2Fdigging",
  );
  assert.equal(go("/dashboard/admin/students/archived/digging", "", "admin"), null, "수강 종료 목록은 학생이 아니다");
  assert.equal(go("/dashboard/admin/students/s-1/digging", "", null), "/dashboard/admin/students/s-1?tab=digging", "역할과 상관없다");
});

test("예전 학생 상세 노트 탭(?tab=notes)은 학생 노트 화면으로 가고 검색어·돌아갈 곳을 넘긴다", () => {
  assert.equal(go("/dashboard/admin/students/s-1", "?tab=notes", "admin"), "/dashboard/admin/students/s-1/notes");
  assert.equal(
    go("/dashboard/admin/students/s-1", "?tab=notes&q=eq&returnTo=%2Fdashboard%2Fadmin", "admin"),
    "/dashboard/admin/students/s-1/notes?q=eq&returnTo=%2Fdashboard%2Fadmin",
  );
  for (const tab of ["overview", "assignments", "digging", "qna"]) {
    assert.equal(go("/dashboard/admin/students/s-1", `?tab=${tab}`, "admin"), null, tab);
  }
  assert.equal(go("/dashboard/admin/students/new", "?tab=notes", "admin"), null);
  assert.equal(go("/dashboard/admin/students/s-1/notes", "?tab=notes", "admin"), null);
});

test("예전 포탈 구역(커뮤니티·공지)은 /community로 가고 검색어를 넘긴다", () => {
  assert.equal(go("/dashboard/student", "?section=community"), "/community");
  assert.equal(go("/dashboard/student", "?section=community&q=%EB%AF%B9%EC%8A%A4"), "/community?q=%EB%AF%B9%EC%8A%A4");
  assert.equal(go("/dashboard/admin", "?section=announcements", "admin"), "/community?boardType=ANNOUNCEMENT");
  assert.equal(go("/dashboard/admin", "?section=community", "admin"), "/community");
});

test("예전 위쪽 막대 + 주소(create=)는 create만 빼고 같은 화면으로 간다", () => {
  assert.equal(go("/dashboard/student", "?section=workspace&view=calendar&create=today"), "/dashboard/student?section=workspace&view=calendar");
  assert.equal(go("/dashboard/student", "?section=workspace&create=today"), "/dashboard/student?section=workspace");
  assert.equal(
    go("/dashboard/admin", "?section=schedule&student=s2&create=lesson", "admin"),
    "/dashboard/admin?section=schedule&student=s2",
  );
  assert.equal(go("/dashboard/admin", "?create=lesson", "admin"), "/dashboard/admin");
});

test("정식 주소는 그대로 둔다", () => {
  for (const [path, search] of [
    ["/dashboard/student", "?section=today&notice=n1"],
    ["/dashboard/student", "?section=workspace&view=assignments&task=t1"],
    ["/dashboard/student/digging", ""],
    ["/dashboard/admin", "?section=work"],
    ["/dashboard/admin/students/s1", "?tab=digging"],
    ["/dashboard/admin/students/s1/notes", "?q=x"],
    ["/dashboard/admin/memos", "?date=2026-12-01&student=s1"],
    ["/community/p1", ""],
    ["/dashboard/qna/t1", "?returnTo=%2Fdashboard"],
  ] as const) {
    assert.equal(go(path, search, "admin"), null, `${path}${search}`);
    assert.equal(go(path, search, "student"), null, `${path}${search}`);
  }
});

test("앱 안 이동은 예전 주소를 먼저 정식 주소로 바꾸고 hash를 그대로 붙인다", () => {
  assert.equal(
    canonicalInAppHref("/dashboard/admin/students/s1/digging#digging-day-2026-12-01"),
    "/dashboard/admin/students/s1?tab=digging#digging-day-2026-12-01",
  );
  assert.equal(
    canonicalInAppHref("/dashboard/admin/students/s1?tab=notes&q=eq#top"),
    "/dashboard/admin/students/s1/notes?q=eq#top",
  );
  assert.equal(canonicalInAppHref("/dashboard/student/digging#digging-day-2026-12-01"), "/dashboard/student/digging#digging-day-2026-12-01");
  assert.equal(canonicalInAppHref("/community/p1#comment-c1"), "/community/p1#comment-c1");
  assert.equal(canonicalInAppHref("/dashboard/calendar?date=2026-12-01"), "/dashboard/calendar?date=2026-12-01", "역할마다 다른 주소는 서버에 맡긴다");
  assert.equal(canonicalInAppHref("/dashboard/calendar?date=2026-12-01", "admin"), "/dashboard/admin?section=schedule&view=calendar&date=2026-12-01");
});
