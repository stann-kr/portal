import assert from "node:assert/strict";
import test from "node:test";
import { APP_NAV_ITEMS, WORK_BADGE_NAV_ID, formatWorkBadge, resolveActiveNavItem, resolveMobileTopBar, visibleNavItems } from "./navigation";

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

test("학생 사이드바는 워크스페이스 보기와 상세 화면을 상위 메뉴로 표시한다", () => {
  assert.equal(resolveActiveNavItem("student", at("/dashboard/student")), "today");
  assert.equal(resolveActiveNavItem("student", at("/dashboard/student?section=workspace&view=daily")), "calendar");
  assert.equal(resolveActiveNavItem("student", at("/dashboard/student?section=workspace&view=assignments")), "assignments");
  assert.equal(resolveActiveNavItem("student", at("/dashboard/notes/n1")), "notes");
  assert.equal(resolveActiveNavItem("student", at("/dashboard/qna/t1/history")), "qna");
  assert.equal(resolveActiveNavItem("student", at("/community/p1")), "community");
});

test("커리큘럼이 숨겨져 있으면 학생 메뉴에 없고 예전 커리큘럼 주소는 캘린더로 표시한다", () => {
  assert.equal(APP_NAV_ITEMS.student.some((item) => item.id === "curriculum"), false);
  const curriculumUrl = at("/dashboard/student?section=workspace&view=curriculum");
  assert.equal(resolveActiveNavItem("student", curriculumUrl), "calendar");
  assert.equal(resolveMobileTopBar("student", curriculumUrl).title, "캘린더");
});

test("관리자 사이드바는 학생별 화면을 학생 메뉴로, 분류 관리를 운영 도구로 표시한다", () => {
  assert.equal(resolveActiveNavItem("admin", at("/dashboard/admin?section=schedule")), "schedule");
  assert.equal(resolveActiveNavItem("admin", at("/dashboard/admin/students/s1?tab=notes")), "students");
  assert.equal(resolveActiveNavItem("admin", at("/dashboard/admin/categories")), "operations");
});

test("관리자 사이드바의 노트는 일정 다음에 있고 전체 노트와 거기서 연 노트를 노트 메뉴로 표시한다", () => {
  const ids = APP_NAV_ITEMS.admin.map((item) => item.id);
  assert.equal(ids.indexOf("notes"), ids.indexOf("schedule") + 1);
  const notes = APP_NAV_ITEMS.admin.find((item) => item.id === "notes");
  assert.equal(notes?.label, "노트");
  assert.equal(notes?.href, "/dashboard/admin/notes");

  assert.equal(resolveActiveNavItem("admin", at("/dashboard/admin/notes")), "notes");
  assert.equal(resolveActiveNavItem("admin", at("/dashboard/admin/notes?student=s1&q=eq")), "notes");
  const fromAllNotes = encodeURIComponent("/dashboard/admin/notes?student=s1");
  assert.equal(resolveActiveNavItem("admin", at(`/dashboard/notes/n1?returnTo=${fromAllNotes}`)), "notes");
  assert.equal(resolveActiveNavItem("admin", at(`/dashboard/notes/n1/history?returnTo=${fromAllNotes}`)), "notes");
  // 학생 상세에서 연 노트, 비슷하지만 다른 주소는 노트 메뉴가 아니다.
  const fromStudent = encodeURIComponent("/dashboard/admin/students/s1/notes");
  assert.equal(resolveActiveNavItem("admin", at(`/dashboard/notes/n1?returnTo=${fromStudent}`)), "students");
  assert.equal(resolveActiveNavItem("admin", at("/dashboard/notes/n1")), "students");
  assert.equal(resolveActiveNavItem("admin", at(`/dashboard/notes/n1?returnTo=${encodeURIComponent("/dashboard/admin/notesx")}`)), "students");

  // 좁은 화면에서도 메뉴 화면이라 뒤로 가기 없이 제목과 새 노트(대상 고르기)를 둔다.
  assert.deepEqual(resolveMobileTopBar("admin", at("/dashboard/admin/notes?student=s1")), {
    title: "전체 노트",
    action: { href: "/dashboard/admin/notes/new", label: "새 노트" },
  });
  assert.equal(resolveActiveNavItem("admin", at("/dashboard/admin/notes/new")), "notes");
  assert.deepEqual(resolveMobileTopBar("admin", at("/dashboard/admin/notes/new")).back?.href, "/dashboard/admin/notes");
});

test("관리자 사이드바의 과제는 노트 다음에 있고 전체 과제·대상 고르기·과제 상세를 과제 메뉴로 표시한다", () => {
  const ids = APP_NAV_ITEMS.admin.map((item) => item.id);
  assert.equal(ids.indexOf("assignments"), ids.indexOf("notes") + 1);
  assert.equal(APP_NAV_ITEMS.admin.find((item) => item.id === "assignments")?.href, "/dashboard/admin/assignments");

  assert.equal(resolveActiveNavItem("admin", at("/dashboard/admin/assignments?student=s1")), "assignments");
  assert.equal(resolveActiveNavItem("admin", at("/dashboard/admin/assignments/new")), "assignments");
  assert.equal(resolveActiveNavItem("admin", at("/dashboard/student/assignments/a1?from=work")), "assignments");
  // 비슷하지만 다른 주소는 과제 메뉴가 아니다.
  assert.notEqual(resolveActiveNavItem("admin", at("/dashboard/admin/assignmentsx")), "assignments");

  assert.deepEqual(resolveMobileTopBar("admin", at("/dashboard/admin/assignments")), {
    title: "과제",
    action: { href: "/dashboard/admin/assignments/new", label: "과제 내기" },
  });
  assert.equal(resolveMobileTopBar("admin", at("/dashboard/admin/assignments/new")).back?.href, "/dashboard/admin/assignments");
});

test("캘린더 동기화 설정은 운영 도구 메뉴 아래 화면이고 좁은 화면에서 운영 도구로 돌아간다", () => {
  const settings = at("/dashboard/admin/calendar-sync?google=connected");
  assert.equal(resolveActiveNavItem("admin", settings), "operations");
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

test("관리자 사이드바의 디깅은 과제 다음에 있고 관리자 디깅 화면만 디깅 메뉴로 표시한다", () => {
  const ids = APP_NAV_ITEMS.admin.map((item) => item.id);
  assert.equal(ids.indexOf("digging"), ids.indexOf("assignments") + 1);
  assert.equal(APP_NAV_ITEMS.admin.find((item) => item.id === "digging")?.href, "/dashboard/admin/digging");
  assert.equal(resolveActiveNavItem("admin", at("/dashboard/admin/digging")), "digging");
  assert.equal(resolveActiveNavItem("admin", at("/dashboard/admin/digging?student=s1")), "digging");
  assert.notEqual(resolveActiveNavItem("admin", at("/dashboard/admin/diggingx")), "digging");
  // 학생 상세의 디깅 탭은 학생 메뉴로 남는다.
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
