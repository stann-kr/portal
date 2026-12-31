import assert from "node:assert/strict";
import test from "node:test";
import { APP_NAV_ITEMS, WORK_BADGE_NAV_ID, formatWorkBadge, resolveActiveNavItem, resolveMobileTopBar, studentNavItems, visibleNavItems } from "./navigation";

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

test("사이드바는 묶음·힌트 없이 갈 곳을 모두 평평하게 둔다(2026-12-17 사용자 결정)", () => {
  const rows = (role: "student" | "admin") => APP_NAV_ITEMS[role].map((item) => [item.label, item.href]);
  assert.deepEqual(rows("student"), [
    ["홈", "/dashboard/student?section=today"],
    ["캘린더", "/dashboard/student?section=workspace"],
    ["과제", "/dashboard/student?section=workspace&view=assignments"],
    ["디깅", "/dashboard/student/digging"],
    ["노트", "/dashboard/student/notes"],
    ["1:1 질문", "/dashboard/qna"],
    ["커뮤니티", "/community"],
    ["가이드", "/dashboard/guide"],
  ]);
  assert.deepEqual(rows("admin"), [
    ["업무함", "/dashboard/admin?section=work"],
    ["학생", "/dashboard/admin?section=students"],
    ["일정", "/dashboard/admin?section=schedule"],
    ["메모", "/dashboard/admin/memos"],
    ["노트", "/dashboard/admin/notes"],
    ["과제", "/dashboard/admin/assignments"],
    ["디깅", "/dashboard/admin/digging"],
    ["1:1 질문", "/dashboard/qna"],
    ["커뮤니티", "/community"],
    ["가이드", "/dashboard/guide"],
  ]);
  for (const role of ["student", "admin"] as const) {
    for (const item of APP_NAV_ITEMS[role]) assert.deepEqual(Object.keys(item).sort(), ["Icon", "href", "id", "label"], `${role} ${item.id}`);
    assert.equal(new Set(APP_NAV_ITEMS[role].map((item) => item.id)).size, APP_NAV_ITEMS[role].length);
  }
  // 메모는 자주 쓰므로 사이드바 일정 다음에 둔다(2026-12-17). 운영 도구는 계정 메뉴에서 연다.
  assert.deepEqual(APP_NAV_ITEMS.admin.slice(2, 4).map((item) => [item.id, item.href]), [
    ["schedule", "/dashboard/admin?section=schedule"],
    ["memos", "/dashboard/admin/memos"],
  ]);
});

test("커리큘럼은 스위치가 켜졌을 때만 디깅 다음에 메뉴로 두고, 꺼져 있으면 예전 주소를 캘린더로 표시한다", () => {
  assert.deepEqual(studentNavItems(true).map((item) => item.id), ["today", "calendar", "assignments", "digging", "curriculum", "notes", "qna", "community", "guide"]);
  assert.equal(studentNavItems(true).find((item) => item.id === "curriculum")?.href, "/dashboard/student?section=workspace&view=curriculum");
  assert.equal(studentNavItems(false).some((item) => item.id === "curriculum"), false);
  const curriculumUrl = at("/dashboard/student?section=workspace&view=curriculum");
  assert.equal(resolveActiveNavItem("student", curriculumUrl, true), "curriculum");
  assert.equal(resolveActiveNavItem("student", curriculumUrl, false), "calendar");
  assert.equal(resolveActiveNavItem("student", curriculumUrl), "calendar", "지금은 커리큘럼이 숨겨져 있다");
  assert.equal(resolveMobileTopBar("student", curriculumUrl).title, "캘린더");
});

test("학생 메뉴는 주소마다 자기 메뉴 하나만 켜고 상세 화면은 부모 메뉴를 켠다", () => {
  const cases: [string, string | null][] = [
    ["/dashboard/student", "today"],
    ["/dashboard/student?section=today", "today"],
    ["/dashboard/student?section=workspace", "calendar"],
    ["/dashboard/student?section=workspace&view=month", "calendar"],
    ["/dashboard/student?section=workspace&view=week", "calendar"],
    ["/dashboard/student?section=workspace&view=daily", "calendar"],
    ["/dashboard/student?section=workspace&view=day", "calendar"],
    ["/dashboard/student?section=workspace&view=all", "calendar"],
    ["/dashboard/student?section=workspace&view=assignments", "assignments"],
    ["/dashboard/student/assignments/a1", "assignments"],
    ["/dashboard/student/assignments/analysis/t1", "assignments"],
    ["/dashboard/student/digging", "digging"],
    ["/dashboard/student/digging?returnTo=%2Fdashboard%2Fstudent", "digging"],
    ["/dashboard/student/notes", "notes"],
    ["/dashboard/student/notes/new", "notes"],
    ["/dashboard/notes/n1", "notes"],
    ["/dashboard/notes/n1/history", "notes"],
    ["/dashboard/qna", "qna"],
    ["/dashboard/qna/new", "qna"],
    ["/dashboard/qna/t1/history", "qna"],
    ["/community", "community"],
    ["/community/p1", "community"],
    ["/community/new", "community"],
    ["/dashboard/guide/g1", "guide"],
    ["/dashboard/drafts", null],
    ["/communityx", null],
    ["/dashboard/qnax", null],
    ["/dashboard/student/diggingx", null],
  ];
  for (const [url, id] of cases) assert.equal(resolveActiveNavItem("student", at(url)), id, url);
});

test("Stann 메뉴는 주소마다 자기 메뉴 하나만 켜고 상세 화면은 부모 메뉴를 켠다", () => {
  const cases: [string, string | null][] = [
    ["/dashboard/admin", "work"],
    ["/dashboard/admin?section=work", "work"],
    ["/dashboard/admin/memos?date=2026-12-01", "memos"],
    ["/dashboard/admin?section=students", "students"],
    ["/dashboard/admin/students/s1", "students"],
    ["/dashboard/admin/students/s1?tab=assignments", "students"],
    ["/dashboard/admin/students/s1?tab=digging", "students"],
    ["/dashboard/admin/students/s1/notes", "students"],
    ["/dashboard/admin/students/s1/notes/new", "students"],
    ["/dashboard/admin/students/new", "students"],
    ["/dashboard/admin/students/archived/s1", "students"],
    [`/dashboard/notes/n1?returnTo=${encodeURIComponent("/dashboard/admin/students/s1/notes")}`, "students"],
    ["/dashboard/admin?section=schedule&view=daily", "schedule"],
    ["/dashboard/admin/notes?student=s1&q=eq", "notes"],
    ["/dashboard/admin/notes/new", "notes"],
    ["/dashboard/notes/n1", "notes"],
    [`/dashboard/notes/n1?returnTo=${encodeURIComponent("/dashboard/admin/notes?student=s1")}`, "notes"],
    ["/dashboard/notes/n1/history", "notes"],
    ["/dashboard/admin/assignments?student=s1", "assignments"],
    ["/dashboard/admin/assignments/new", "assignments"],
    ["/dashboard/student/assignments/a1?from=work", "assignments"],
    [`/dashboard/student/assignments/a1?returnTo=${encodeURIComponent("/dashboard/admin/students/s1?tab=assignments")}`, "students"],
    [`/dashboard/student/assignments/a1?from=work&returnTo=${encodeURIComponent("/dashboard/admin")}`, "work"],
    [`/dashboard/student/assignments/a1?returnTo=${encodeURIComponent("/dashboard/admin/assignments")}`, "assignments"],
    ["/dashboard/admin/digging?student=s1", "digging"],
    ["/dashboard/qna?qnaStatus=OPEN", "qna"],
    ["/dashboard/qna/t1", "qna"],
    // 질문 상세도 제출 상세처럼 들어온 곳의 메뉴를 켠다. 목록에서 열었거나 휴지통이면 1:1 질문이다.
    [`/dashboard/qna/t1?from=work&returnTo=${encodeURIComponent("/dashboard/admin?section=work")}`, "work"],
    [`/dashboard/qna/t1/history?returnTo=${encodeURIComponent("/dashboard/admin/students/s1?tab=qna")}`, "students"],
    [`/dashboard/qna/t1?returnTo=${encodeURIComponent("/dashboard/qna?qnaStatus=OPEN")}`, "qna"],
    [`/dashboard/qna/trash?returnTo=${encodeURIComponent("/dashboard/admin?section=work")}`, "qna"],
    ["/community/p1", "community"],
    ["/dashboard/admin/categories", "community"],
    ["/dashboard/guide/g1/edit", "guide"],
    ["/dashboard/admin/operations", null],
    ["/dashboard/admin/calendar-sync?google=connected", null],
    ["/dashboard/admin/assignmentsx", null],
    ["/dashboard/admin/diggingx", null],
  ];
  for (const [url, id] of cases) assert.equal(resolveActiveNavItem("admin", at(url)), id, url);
});

test("켜진 메뉴는 늘 그 역할의 메뉴 목록에 있다(없는 메뉴를 켜지 않는다)", () => {
  const urls = [
    "/dashboard/student?section=workspace&view=curriculum", "/dashboard/student/digging", "/dashboard/qna/t1", "/community/p1",
    "/dashboard/admin/categories", "/dashboard/admin/memos", "/dashboard/notes/n1", "/dashboard/student/assignments/a1",
  ];
  for (const role of ["student", "admin"] as const) {
    const ids = new Set(APP_NAV_ITEMS[role].map((item) => item.id));
    for (const url of urls) {
      const active = resolveActiveNavItem(role, at(url));
      if (active !== null) assert.ok(ids.has(active), `${role} ${url} → ${active}`);
    }
  }
});

test("좁은 화면 위쪽 막대 제목은 평평한 메뉴 이름을 따른다", () => {
  const title = (role: "student" | "admin", url: string) => resolveMobileTopBar(role, at(url)).title;
  assert.equal(title("student", "/dashboard/student?section=workspace&view=all"), "캘린더");
  assert.equal(title("student", "/dashboard/student?section=workspace&view=assignments"), "과제");
  assert.equal(resolveMobileTopBar("student", at("/dashboard/student?section=workspace&view=assignments")).back, undefined);
  assert.equal(title("student", "/dashboard/student/digging"), "디깅");
  assert.equal(resolveMobileTopBar("student", at("/dashboard/student/digging")).back, undefined);
  for (const role of ["student", "admin"] as const) {
    assert.equal(title(role, "/dashboard/qna"), "1:1 질문");
    assert.equal(title(role, "/community"), "커뮤니티");
    assert.equal(resolveMobileTopBar(role, at("/community/p1")).back?.href, "/community");
    assert.deepEqual(resolveMobileTopBar(role, at("/dashboard/qna/t1")), { title: "1:1 질문", back: { href: "/dashboard/qna", label: "1:1 질문 목록으로" } });
  }
  assert.equal(title("admin", "/dashboard/admin/notes"), "노트");
  assert.equal(title("admin", "/dashboard/admin/assignments"), "과제");
  assert.equal(title("admin", "/dashboard/admin/digging"), "디깅");
  assert.deepEqual(resolveMobileTopBar("admin", at("/dashboard/notes/n1")).back, { href: "/dashboard/admin/notes", label: "노트 목록으로" });
  assert.deepEqual(
    resolveMobileTopBar("admin", at(`/dashboard/notes/n1?returnTo=${encodeURIComponent("/dashboard/admin/students/s1/notes")}`)).back,
    { href: "/dashboard/admin?section=students", label: "학생 목록으로" },
  );
  assert.deepEqual(resolveMobileTopBar("student", at("/dashboard/student/assignments/a1")).back, {
    href: "/dashboard/student?section=workspace&view=assignments",
    label: "과제 목록으로",
  });
  assert.equal(resolveMobileTopBar("admin", at("/dashboard/student/assignments/a1")).back?.href, "/dashboard/admin/assignments");
});

test("Stann 메모는 사이드바 메뉴라 좁은 화면에서 뒤로 가기 없이 제목만 둔다", () => {
  assert.deepEqual(resolveMobileTopBar("admin", at("/dashboard/admin/memos")), { title: "메모" });
});
test("전체 노트는 좁은 화면에서 뒤로 가기 없이 제목과 새 노트(대상 고르기)를 둔다", () => {
  assert.deepEqual(resolveMobileTopBar("admin", at("/dashboard/admin/notes?student=s1")), {
    title: "노트",
    create: true,
  });
  assert.deepEqual(resolveMobileTopBar("admin", at("/dashboard/admin/notes/new")).back?.href, "/dashboard/admin/notes");
});
test("전체 과제는 좁은 화면에서 과제 내기를 두고 대상 고르기는 과제로 돌아간다", () => {
  assert.deepEqual(resolveMobileTopBar("admin", at("/dashboard/admin/assignments")), {
    title: "과제",
    create: true,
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
    create: true,
  });
  // 오른쪽 +는 어느 화면에서나 같은 "+ 만들기" 목록을 연다. 주소(`create=`)로 만들기를 열지 않는다.
  assert.deepEqual(resolveMobileTopBar("student", at("/dashboard/student?section=workspace&view=daily")), { title: "캘린더", create: true });
  assert.deepEqual(resolveMobileTopBar("student", at("/dashboard/student?section=today")), { title: "홈", create: true });
  assert.deepEqual(resolveMobileTopBar("admin", at("/dashboard/admin?section=schedule&student=s2")), { title: "일정", create: true });
  assert.equal(resolveMobileTopBar("student", at("/dashboard/qna")).create, true);
  assert.deepEqual(resolveMobileTopBar("student", at("/dashboard/notes/n1")).back, { href: "/dashboard/student/notes", label: "노트 목록으로" });
  assert.equal(resolveMobileTopBar("student", at("/dashboard/qna/new")).title, "새 질문 작성");
  assert.equal(resolveMobileTopBar("admin", at("/dashboard/qna")).create, undefined);
  assert.equal(resolveMobileTopBar("admin", at("/dashboard/admin?section=students")).create, true);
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

test("관리자 디깅은 좁은 화면에서 제목만 둔다", () => {
  assert.deepEqual(resolveMobileTopBar("admin", at("/dashboard/admin/digging")), { title: "디깅" });
});
test("주소가 결정하는 작성·분석의 머리와 기록의 뒤로 동작을 조회 전부터 사용한다", () => {
  assert.equal(resolveMobileTopBar("student", at("/dashboard/student/notes/new")).title, "새 노트");
  assert.equal(resolveMobileTopBar("admin", at("/dashboard/admin/students/s1/notes/new")).title, "새 노트");
  assert.equal(resolveMobileTopBar("student", at("/dashboard/student/assignments/analysis/task")).title, "믹스셋 분석");
  assert.equal(resolveMobileTopBar("admin", at("/dashboard/guide/example/history")).back?.href, "/dashboard/guide/example");
  assert.equal(resolveMobileTopBar("admin", at("/dashboard/guide/trash")).back?.href, "/dashboard/guide");
});

test("모바일 머리줄은 내릴 때 숨고 조금 올리면 다시 보인다", async () => {
  const { mobileBarScroll } = await import("./mobile-topbar");
  let state = { hidden: false, edge: 0 };
  const move = (top: number) => (state = mobileBarScroll(state, top, 600, false)).hidden;
  assert.deepEqual([5, 10, 16, 60, 55, 58, 52, 59, 68].map(move),
    [false, false, true, true, true, true, false, false, true]);
});

test("입력·메뉴, 짧은 문서, 양끝의 튕김에서는 머리줄을 보인다", async () => {
  const { mobileBarScroll } = await import("./mobile-topbar");
  const hidden = { hidden: true, edge: 30 };
  assert.equal(mobileBarScroll(hidden, 40, 500, true).hidden, false);
  assert.equal(mobileBarScroll(hidden, 40, 90, false).hidden, false);
  assert.equal(mobileBarScroll(hidden, -10, 500, false).hidden, false);
  assert.deepEqual(mobileBarScroll(hidden, 520, 500, false), { hidden: false, edge: 500 });
});
