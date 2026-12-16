import assert from "node:assert/strict";
import test from "node:test";
import { APP_NAV_ITEMS, WORK_BADGE_NAV_ID, formatWorkBadge, resolveActiveNavItem, resolveMobileTopBar, resolveSectionTabs, visibleNavItems } from "./navigation";

const at = (url: string) => {
  const parsed = new URL(url, "http://portal.test");
  return { pathname: parsed.pathname, searchParams: parsed.searchParams };
};

test("이전 초안 보관함은 두 역할 모두 같은 이름으로 연다", () => {
  for (const role of ["student", "admin"] as const) {
    assert.deepEqual(resolveMobileTopBar(role, at("/dashboard/drafts")), {
      title: "이전 초안 보관함",
      back: { href: `/dashboard/${role}`, label: "홈으로 돌아가기" },
    });
  }
});

test("사이드바는 학생·Stann 모두 5개 메뉴다(캔버스 Simplify1216 ①)", () => {
  assert.deepEqual(APP_NAV_ITEMS.student.map((item) => item.label), ["홈", "레슨", "노트", "소통", "가이드"]);
  assert.deepEqual(APP_NAV_ITEMS.admin.map((item) => item.label), ["업무함", "학생", "일정", "소통", "가이드"]);
  assert.equal(APP_NAV_ITEMS.student.find((item) => item.id === "lesson")?.hint, "캘린더·과제");
  for (const role of ["student", "admin"] as const) {
    assert.equal(APP_NAV_ITEMS[role].find((item) => item.id === "talk")?.href, "/community");
  }
});

test("학생 사이드바는 캘린더·과제·디깅과 그 상세를 레슨으로, Q&A·커뮤니티를 소통으로 표시한다", () => {
  assert.equal(resolveActiveNavItem("student", at("/dashboard/student")), "today");
  assert.equal(resolveActiveNavItem("student", at("/dashboard/student?section=workspace&view=daily")), "lesson");
  assert.equal(resolveActiveNavItem("student", at("/dashboard/student?section=workspace&view=assignments")), "lesson");
  assert.equal(resolveActiveNavItem("student", at("/dashboard/student/assignments/a1")), "lesson");
  assert.equal(resolveActiveNavItem("student", at("/dashboard/student/digging?returnTo=%2Fdashboard%2Fstudent")), "lesson");
  assert.equal(resolveActiveNavItem("student", at("/dashboard/notes/n1")), "notes");
  assert.equal(resolveActiveNavItem("student", at("/dashboard/qna/t1/history")), "talk");
  assert.equal(resolveActiveNavItem("student", at("/community/p1")), "talk");
});

test("레슨 탭은 캘린더·과제이고 디깅은 과제의 하위 탭, 달력·일별·전체 보기는 캘린더 탭이다", () => {
  const tabs = (url: string) => resolveSectionTabs("student", at(url));
  assert.deepEqual(tabs("/dashboard/student?section=workspace")?.tabs.map((tab) => [tab.id, tab.label, tab.href]), [
    ["calendar", "캘린더", "/dashboard/student?section=workspace"],
    ["assignments", "과제", "/dashboard/student?section=workspace&view=assignments"],
  ]);
  assert.equal(tabs("/dashboard/student?section=workspace&view=all")?.activeId, "calendar");
  assert.equal(tabs("/dashboard/student?section=workspace")?.sub, undefined, "캘린더에는 하위 탭이 없다");
  const assignments = tabs("/dashboard/student?section=workspace&view=assignments");
  assert.equal(assignments?.activeId, "assignments");
  assert.deepEqual(assignments?.sub?.tabs.map((tab) => [tab.label, tab.href]), [
    ["과제", "/dashboard/student?section=workspace&view=assignments"],
    ["디깅", "/dashboard/student/digging"],
  ]);
  assert.equal(assignments?.sub?.activeId, "assignments");
  assert.equal(tabs("/dashboard/student/digging")?.activeId, "assignments");
  assert.equal(tabs("/dashboard/student/digging")?.sub?.activeId, "digging");
  assert.equal(tabs("/dashboard/student/digging")?.label, "레슨");
  // 홈과 상세·작성 화면에는 탭을 두지 않는다.
  assert.equal(tabs("/dashboard/student?section=today"), null);
  assert.equal(tabs("/dashboard/student/assignments/a1"), null);
  assert.equal(tabs("/dashboard/student/notes"), null);
});

test("소통 탭은 두 역할 모두 1:1 질문·커뮤니티 목록에만 있다", () => {
  for (const role of ["student", "admin"] as const) {
    const qna = resolveSectionTabs(role, at("/dashboard/qna?qnaStatus=OPEN"));
    assert.deepEqual(qna?.tabs.map((tab) => tab.label), ["1:1 질문", "커뮤니티"]);
    assert.equal(qna?.activeId, "qna");
    assert.equal(resolveSectionTabs(role, at("/community?boardType=GENERAL"))?.activeId, "community");
    assert.equal(resolveSectionTabs(role, at("/community/p1")), null);
    assert.equal(resolveSectionTabs(role, at("/dashboard/qna/new")), null);
  }
  assert.equal(resolveMobileTopBar("student", at("/dashboard/qna")).title, "1:1 질문");
});
test("커리큘럼이 숨겨져 있으면 레슨 탭에 없고 예전 커리큘럼 주소는 캘린더 탭으로 표시한다", () => {
  const curriculumUrl = at("/dashboard/student?section=workspace&view=curriculum");
  assert.equal(resolveSectionTabs("student", curriculumUrl)?.tabs.some((tab) => tab.id === "curriculum"), false);
  assert.equal(resolveSectionTabs("student", curriculumUrl)?.activeId, "calendar");
  assert.equal(resolveActiveNavItem("student", curriculumUrl), "lesson");
  assert.equal(resolveMobileTopBar("student", curriculumUrl).title, "캘린더");
  assert.equal(resolveMobileTopBar("student", at("/dashboard/student?section=workspace&view=assignments")).title, "과제");
});
test("Stann 사이드바는 학생별 화면과 전체 노트·과제·디깅을 학생으로, 메모를 업무함으로, 채널 관리를 소통으로 표시한다", () => {
  assert.equal(resolveActiveNavItem("admin", at("/dashboard/admin?section=schedule")), "schedule");
  assert.equal(resolveActiveNavItem("admin", at("/dashboard/admin/students/s1?tab=notes")), "students");
  assert.equal(resolveActiveNavItem("admin", at("/dashboard/admin/categories")), "talk");
  assert.equal(resolveActiveNavItem("admin", at("/dashboard/admin/memos?date=2026-12-01")), "work");
  for (const url of [
    "/dashboard/admin/notes?student=s1&q=eq",
    "/dashboard/admin/notes/new",
    "/dashboard/admin/assignments?student=s1",
    "/dashboard/admin/assignments/new",
    "/dashboard/admin/digging?student=s1",
    "/dashboard/student/assignments/a1?from=work",
    `/dashboard/notes/n1?returnTo=${encodeURIComponent("/dashboard/admin/notes?student=s1")}`,
    "/dashboard/notes/n1/history",
  ]) {
    assert.equal(resolveActiveNavItem("admin", at(url)), "students", url);
  }
  // 비슷하지만 다른 주소는 학생 메뉴가 아니다.
  assert.equal(resolveActiveNavItem("admin", at("/dashboard/admin/assignmentsx")), null);
  assert.equal(resolveActiveNavItem("admin", at("/dashboard/admin/diggingx")), null);
});

test("Stann 학생 탭은 학생 목록·노트·과제(하위 과제·디깅) 첫 화면에만 있다", () => {
  const tabs = (url: string) => resolveSectionTabs("admin", at(url));
  assert.deepEqual(tabs("/dashboard/admin?section=students")?.tabs.map((tab) => [tab.label, tab.href]), [
    ["학생 목록", "/dashboard/admin?section=students"],
    ["노트", "/dashboard/admin/notes"],
    ["과제", "/dashboard/admin/assignments"],
  ]);
  assert.equal(tabs("/dashboard/admin?section=students")?.activeId, "list");
  assert.equal(tabs("/dashboard/admin/notes?student=s1")?.activeId, "notes");
  assert.equal(tabs("/dashboard/admin/notes?student=s1")?.sub, undefined);
  assert.equal(tabs("/dashboard/admin/assignments")?.activeId, "assignments");
  assert.deepEqual(tabs("/dashboard/admin/assignments")?.sub?.tabs.map((tab) => [tab.label, tab.href]), [
    ["과제", "/dashboard/admin/assignments"],
    ["디깅", "/dashboard/admin/digging"],
  ]);
  assert.equal(tabs("/dashboard/admin/digging")?.activeId, "assignments");
  assert.equal(tabs("/dashboard/admin/digging")?.sub?.activeId, "digging");
  assert.equal(tabs("/dashboard/admin/notes/new"), null);
  assert.equal(tabs("/dashboard/admin/students/s1"), null);
  assert.equal(tabs("/dashboard/admin?section=work"), null);
  assert.equal(tabs("/dashboard/admin/memos"), null);
});

test("Stann 메모 보드는 좁은 화면에서 업무함으로 돌아간다", () => {
  assert.deepEqual(resolveMobileTopBar("admin", at("/dashboard/admin/memos")), {
    title: "메모",
    back: { href: "/dashboard/admin?section=work", label: "업무함으로 돌아가기" },
  });
});
test("전체 노트는 좁은 화면에서 뒤로 가기 없이 제목과 새 노트(대상 고르기)를 둔다", () => {
  assert.deepEqual(resolveMobileTopBar("admin", at("/dashboard/admin/notes?student=s1")), {
    title: "전체 노트",
    action: { href: "/dashboard/admin/notes/new", label: "새 노트" },
  });
  assert.deepEqual(resolveMobileTopBar("admin", at("/dashboard/admin/notes/new")).back?.href, "/dashboard/admin/notes");
});
test("전체 과제는 좁은 화면에서 과제 내기를 두고 대상 고르기는 과제로 돌아간다", () => {
  assert.deepEqual(resolveMobileTopBar("admin", at("/dashboard/admin/assignments")), {
    title: "과제",
    action: { href: "/dashboard/admin/assignments/new", label: "과제 내기" },
  });
  assert.equal(resolveMobileTopBar("admin", at("/dashboard/admin/assignments/new")).back?.href, "/dashboard/admin/assignments");
});
test("운영 도구와 캘린더 동기화는 사이드바에 없고(계정 메뉴), 좁은 화면에서 캘린더 동기화는 운영 도구로 돌아간다", () => {
  const settings = at("/dashboard/admin/calendar-sync?google=connected");
  assert.equal(resolveActiveNavItem("admin", settings), null);
  assert.equal(resolveActiveNavItem("admin", at("/dashboard/admin/operations")), null);
  assert.equal(APP_NAV_ITEMS.admin.some((item) => item.href.startsWith("/dashboard/admin/operations")), false);
  assert.equal(APP_NAV_ITEMS.admin.some((item) => item.href.startsWith("/dashboard/admin/calendar-sync")), false);
  assert.deepEqual(resolveMobileTopBar("admin", settings), {
    title: "캘린더 동기화",
    back: { href: "/dashboard/admin/operations", label: "운영 도구로 돌아가기" },
  });
  assert.equal(resolveMobileTopBar("admin", at("/dashboard/admin/operations")).title, "운영 도구");
});
test("좁은 화면 위쪽 막대는 목록 화면에 메뉴와 주 행동, 상세 화면에 뒤로 가기를 둔다", () => {
  assert.deepEqual(resolveMobileTopBar("student", at("/dashboard/student/notes")), {
    title: "노트",
    action: { href: "/dashboard/student/notes/new", label: "새 노트" },
  });
  assert.deepEqual(resolveMobileTopBar("student", at("/dashboard/student?section=workspace&view=daily")).action, {
    href: "/dashboard/student?section=workspace&view=daily&create=today",
    label: "새로 만들기",
  });
  assert.equal(
    resolveMobileTopBar("student", at("/dashboard/student?section=today")).action?.href,
    "/dashboard/student?section=workspace&create=today",
  );
  assert.equal(
    resolveMobileTopBar("admin", at("/dashboard/admin?section=schedule&student=s2&create=lesson")).action?.href,
    "/dashboard/admin?section=schedule&student=s2&create=lesson",
  );
  assert.deepEqual(resolveMobileTopBar("student", at("/dashboard/notes/n1")).back, { href: "/dashboard/student/notes", label: "노트 목록으로" });
  assert.equal(resolveMobileTopBar("student", at("/dashboard/qna/new")).title, "새 질문 작성");
  assert.equal(resolveMobileTopBar("admin", at("/dashboard/qna")).action, undefined);
  assert.equal(resolveMobileTopBar("admin", at("/dashboard/admin?section=students")).action?.href, "/dashboard/admin/students/new");
  assert.equal(resolveMobileTopBar("admin", at("/dashboard/admin/students/s1")).back?.label, "학생 목록으로");
  // 수강 종료한 학생 화면은 학생 메뉴 아래에 있고, 위쪽 막대는 자기 제목과 학생 목록으로 돌아가기를 둔다.
  assert.equal(resolveActiveNavItem("admin", at("/dashboard/admin/students/archived")), "students");
  assert.deepEqual(resolveMobileTopBar("admin", at("/dashboard/admin/students/archived")), {
    title: "수강 종료한 학생",
    back: { href: "/dashboard/admin?section=students", label: "학생 목록으로" },
  });
  // 보기 전용 상세는 수강 종료한 학생 목록으로 돌아간다.
  assert.equal(resolveActiveNavItem("admin", at("/dashboard/admin/students/archived/s1")), "students");
  assert.deepEqual(resolveMobileTopBar("admin", at("/dashboard/admin/students/archived/s1")).back, {
    href: "/dashboard/admin/students/archived",
    label: "수강 종료한 학생으로",
  });
});

test("가이드는 학생·관리자 메뉴에 같은 주소로 있고 페이지·편집 화면도 가이드 메뉴로 표시한다", () => {
  for (const role of ["student", "admin"] as const) {
    const guide = APP_NAV_ITEMS[role].find((item) => item.id === "guide");
    assert.equal(guide?.label, "가이드");
    assert.equal(guide?.href, "/dashboard/guide");
    assert.equal(resolveActiveNavItem(role, at("/dashboard/guide")), "guide");
    assert.equal(resolveActiveNavItem(role, at("/dashboard/guide/guide-1")), "guide");
    assert.equal(resolveMobileTopBar(role, at("/dashboard/guide/guide-1")).title, "가이드");
  }
  assert.equal(resolveActiveNavItem("student", at("/dashboard/guidebook")), null);
  assert.deepEqual(resolveMobileTopBar("admin", at("/dashboard/guide/guide-1/edit")), {
    title: "가이드 편집",
    back: { href: "/dashboard/guide/guide-1", label: "가이드로 돌아가기" },
  });
});

test("가이드가 열리지 않은 학생의 메뉴에서는 가이드만 빠지고, 관리자 메뉴는 그대로다", () => {
  const ids = (role: "student" | "admin", guideHidden?: boolean) => visibleNavItems(role, { guideHidden }).map((item) => item.id);
  assert.deepEqual(ids("student"), APP_NAV_ITEMS.student.map((item) => item.id));
  assert.deepEqual(ids("student", false), APP_NAV_ITEMS.student.map((item) => item.id));
  assert.deepEqual(ids("student", true), APP_NAV_ITEMS.student.map((item) => item.id).filter((id) => id !== "guide"));
  assert.deepEqual(ids("admin", true), APP_NAV_ITEMS.admin.map((item) => item.id));
});

test("업무함 숫자 배지는 0이면 숨기고 99를 넘으면 99+로 줄이며 실제 건수를 읽어 준다", () => {
  assert.equal(formatWorkBadge(0), null);
  assert.equal(formatWorkBadge(null), null);
  assert.equal(formatWorkBadge(undefined), null);
  assert.deepEqual(formatWorkBadge(4), { text: "4", label: "처리할 일 4건" });
  assert.deepEqual(formatWorkBadge(99), { text: "99", label: "처리할 일 99건" });
  assert.deepEqual(formatWorkBadge(130), { text: "99+", label: "처리할 일 130건" });
  assert.ok(APP_NAV_ITEMS.admin.some((item) => item.id === WORK_BADGE_NAV_ID && item.label === "업무함"));
});

test("관리자 디깅은 좁은 화면에서 제목만 두고 학생 상세의 디깅 탭은 학생 메뉴로 남는다", () => {
  assert.equal(resolveActiveNavItem("admin", at("/dashboard/admin/students/s1?tab=digging")), "students");
  assert.deepEqual(resolveMobileTopBar("admin", at("/dashboard/admin/digging")), { title: "디깅" });
});
test("주소가 결정하는 작성·분석의 머리와 기록의 뒤로 동작을 조회 전부터 사용한다", () => {
  assert.equal(resolveMobileTopBar("student", at("/dashboard/student/notes/new")).title, "새 노트");
  assert.equal(resolveMobileTopBar("admin", at("/dashboard/admin/students/s1/notes/new")).title, "새 노트");
  assert.equal(resolveMobileTopBar("student", at("/dashboard/student/assignments/analysis/task")).title, "믹스셋 분석");
  assert.equal(resolveMobileTopBar("admin", at("/dashboard/guide/example/history")).back?.href, "/dashboard/guide/example");
  assert.equal(resolveMobileTopBar("admin", at("/dashboard/guide/trash")).back?.href, "/dashboard/guide");
});
