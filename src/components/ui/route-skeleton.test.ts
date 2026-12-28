import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import test from "node:test";
import React from "react";
import { renderToReadableStream } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import AuthLoading from "@/app/(auth)/loading";
import { AppShellSkeleton } from "@/components/app-shell/AppShellSkeleton";
import { PanelPreferencesProvider } from "@/components/app-shell/PanelPreferencesProvider";
import { readPanelPreferences } from "@/components/app-shell/panel-preferences";
import { LessonToolsButton } from "@/components/notes/LessonToolsButton";
import { PanelToggle } from "@/components/ui/PanelToggle";
import { StudentHubFrame } from "@/components/admin/hub/StudentHubRail";
import { RouteSkeleton } from "./route-skeletons";
import { ROUTE_SKELETON_LABELS, resolveRouteSkeletonKind, type RouteSkeletonKind } from "./route-skeleton-kind";

const root = process.cwd();
const appRoot = join(root, "src", "app");

function collectPages(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return entry.name === "api" ? [] : collectPages(path);
    return entry.name === "page.tsx" ? [path] : [];
  });
}

function nearestLoading(pageFile: string): string | null {
  for (let directory = dirname(pageFile); directory.startsWith(appRoot); directory = dirname(directory)) {
    const candidate = join(directory, "loading.tsx");
    if (existsSync(candidate)) return candidate;
    if (directory === appRoot) break;
  }
  return null;
}

/** app 경로를 주소로 바꾼다. (group)은 주소에서 빠지고 [param]은 예시 값으로 채운다. */
function routePathOf(pageFile: string) {
  const segments = relative(appRoot, dirname(pageFile)).split(/[\\/]/u).filter(Boolean)
    .filter((segment) => !/^\(.+\)$/u.test(segment))
    .map((segment) => (/^\[.+\]$/u.test(segment) ? "sample-id" : segment));
  return `/${segments.join("/")}`;
}

/** 다른 화면으로 보내기만 하는 page는 이동한 화면의 스켈레톤이 보이므로 자기 모양이 없다. */
function isRedirectOnly(pageFile: string) {
  const source = readFileSync(pageFile, "utf8");
  return !/return\s*\(?\s*</u.test(source);
}

test("모든 화면에는 가장 가까운 loading.tsx가 있다(루트 redirect page 제외)", () => {
  const missing = collectPages(appRoot)
    .filter((page) => dirname(page) !== appRoot)
    .filter((page) => nearestLoading(page) === null)
    .map((page) => relative(root, page));
  assert.deepEqual(missing, []);
});

test("내용을 그리는 모든 page는 셸과 같은 주소 분기 또는 정적 본문을 사용한다", () => {
  for (const page of collectPages(appRoot)) {
    if (dirname(page) === appRoot || isRedirectOnly(page)) continue;
    const loading = nearestLoading(page);
    assert.ok(loading, relative(root, page));
    const source = readFileSync(loading, "utf8");
    const kind = resolveRouteSkeletonKind(routePathOf(page));
    assert.notEqual(kind, "generic", relative(root, page));
    if (kind === "lesson-info" || kind === "privacy") {
      assert.match(source, /export \{ default \} from "\.\/page"/u);
    } else if (kind === "login" || kind === "password" || kind === "invite") {
      assert.match(source, /resolveRouteSkeletonKind\(usePathname\(\)\)/u);
    } else {
      const loadingSource = source.includes('export { default } from "../loading"')
        ? readFileSync(join(dirname(loading), "..", "loading.tsx"), "utf8") : source;
      assert.match(loadingSource, /SectionRouteSkeleton/u, relative(root, loading));
      assert.equal(loadingSource.includes("guideArticleOnly"), kind === "guide-page", relative(root, page));
    }
  }
});

function failNavigation(): never {
  throw new Error("로딩 화면이 이동 또는 미리 읽기를 요청했습니다.");
}

async function renderAt(element: React.ReactElement, address = "/") {
  const url = new URL(address, "https://portal.test");
  const globals = globalThis as { React?: typeof React };
  const saved = globals.React;
  globals.React = React;
  try {
    const value = {
      back: failNavigation, forward: failNavigation, refresh: failNavigation,
      push: failNavigation, replace: failNavigation, prefetch: failNavigation, bfcacheId: "test",
    };
    const stream = await renderToReadableStream(React.createElement(AppRouterContext.Provider, { value },
      React.createElement(PathnameContext.Provider, { value: url.pathname },
        React.createElement(SearchParamsContext.Provider, { value: url.searchParams }, element))));
    await stream.allReady;
    return new Response(stream).text();
  } finally {
    if (saved) globals.React = saved;
    else delete globals.React;
  }
}

function renderPending(kind: RouteSkeletonKind, role: "student" | "admin" = "student", query = "", guideArticleOnly = false) {
  return renderAt(React.createElement(RouteSkeleton, { kind, role, search: new URLSearchParams(query), guideArticleOnly }));
}

test("조회 전에는 접근 가능한 상태 한 개만 두고 실제 컨트롤은 조작할 수 없다", async () => {
  for (const kind of Object.keys(ROUTE_SKELETON_LABELS) as RouteSkeletonKind[]) {
    if (["login", "password", "invite", "privacy", "lesson-info"].includes(kind)) continue;
    const markup = await renderPending(kind);
    assert.equal(markup.match(/role="status"/gu)?.length, 1, kind);
    assert.match(markup, /aria-busy="true"/u, kind);
    assert.ok(markup.includes(`aria-label="${ROUTE_SKELETON_LABELS[kind].replaceAll("&", "&amp;")}"`), kind);
    assert.match(markup, /class="skeleton-region/u, kind);
    assert.match(markup, /<div aria-hidden="true" inert=""/u, kind);
    assert.doesNotMatch(markup, /autofocus=""|contenteditable="true"/iu, kind);
    for (const bar of markup.matchAll(/<span[^>]*class="skeleton-bar[^"]*"[^>]*>/gu)) {
      assert.match(bar[0], /aria-hidden="true"/u, `${kind}: ${bar[0]}`);
    }
  }
});

const skeletonCss = readFileSync(join(root, "src/components/ui/skeleton.css"), "utf8");

test("스켈레톤 움직임: 왼쪽→오른쪽 1.4초 빛 띠, 앱 안 이동은 기다림 없이 120ms 또렷해짐(첫 진입은 바로), 움직임 줄이기에서는 정지", () => {
  const css = skeletonCss;
  assert.match(css, /animation:\s*skeleton-sweep 1\.4s ease-in-out infinite/u);
  assert.match(css, /@keyframes skeleton-sweep\s*\{\s*from \{ background-position: -100% 0; \}\s*to \{ background-position: 200% 0; \}/u);
  assert.match(css, /html\[data-client-nav\] \.skeleton-region \{\s*animation:\s*skeleton-appear 120ms ease-out both;/u);
  assert.match(css, /@keyframes skeleton-appear \{\s*from \{ opacity: 0\.4; \}/u, "빈 화면에서 시작하지 않는다");
  // 첫 진입(표시 없음)에는 기다림 규칙이 걸리지 않는다.
  assert.doesNotMatch(css, /(^|\n)\.skeleton-region \{/u);
  assert.match(readFileSync(join(root, "src/components/app-shell/NavigationProgress.tsx"), "utf8"), /dataset\.clientNav = ""/u);
  const reduced = /@media \(prefers-reduced-motion: reduce\) \{([\s\S]*)\}\s*$/u.exec(css)?.[1] ?? "";
  assert.match(reduced, /html\[data-client-nav\] \.skeleton-region,\s*\.skeleton-bar\s*\{\s*animation: none;/u);
  // 다크 값은 시스템 설정과 data-theme 두 곳 모두에 둔다.
  assert.match(css, /:root:not\(\[data-theme="light"\]\)\s*\{\s*--color-skeleton: #22211e;/u);
  assert.match(css, /:root\[data-theme="dark"\]\s*\{\s*--color-skeleton: #22211e;/u);
  assert.match(readFileSync(join(root, "src/app/globals.css"), "utf8"), /@import "\.\.\/components\/ui\/skeleton\.css";/u);
});

test("다크 스켈레톤 빛 띠는 어두운 막대 위에서 보이는 진하기다", () => {
  const darkShines = [...skeletonCss.matchAll(/--color-skeleton: #22211e;\s*--color-skeleton-shine: rgb\(255 255 255 \/ ([\d.]+)\)/g)].map((match) => Number(match[1]));
  assert.equal(darkShines.length, 2);
  for (const alpha of darkShines) assert.ok(alpha >= 0.12, `빛 띠 ${alpha}`);
});

test("첫 진입 셸 fallback은 화면(children)을 다른 자리에 그리지 않고 서버 쿠키 선호를 스켈레톤과 공유한다", () => {
  const source = readFileSync(join(root, "src/components/app-shell/AppShell.tsx"), "utf8");
  assert.match(source, /readPanelPreferences\(cookieStore\)/u);
  assert.match(source, /<PanelPreferencesProvider initial=\{initialPreferences\}>/u);
  assert.match(source, /<Suspense fallback=\{<AppShellSkeleton role=\{loadingRole\} workTabsEnabled=\{!previewing && isWorkTabsEnabled\(loadingRole\)\} \/>\}>/u);
  assert.equal(source.match(/\{children\}/gu)?.length, 2, "AppShell→AuthenticatedShell→AppSidebar 한 경로로만 전달");
});

test("스켈레톤은 서버 쿠키의 왼쪽 레일과 오른쪽 수업 도구 접기 상태를 첫 HTML에 그대로 반영한다", async () => {
  const railShell = await renderAt(
    React.createElement(
      PanelPreferencesProvider,
      { initial: { navRail: true, toolsFolded: true } },
      React.createElement(AppShellSkeleton, { role: "admin" }),
    ),
    "/dashboard/notes/sample-note",
  );
  assert.match(railShell, /data-nav-rail="collapsed"/u);
  assert.match(railShell, /aria-label="메뉴 펼치기"/u);
  assert.match(railShell, /aria-expanded="false"/u);
  assert.match(railShell, /data-create-menu-placeholder="rail"/u);
  assert.match(railShell, /aria-label="사이드바"[^>]*inert/u);
  assert.match(railShell, /aria-current="page"[^>]*>(?:<svg[\s\S]*?<\/svg>)?<span[^>]*class="sr-only"[^>]*>노트</u);
  // 오른쪽 수업 도구가 접힌 상태면 노트 로딩도 340px aside를 그리지 않고 머리줄 '수업 도구' 키만 남긴다.
  assert.match(railShell, /data-lesson-tools-toggle=""[^>]*>[\s\S]*수업 도구/u);
  assert.doesNotMatch(railShell, /xl:w-\[340px\]/u);

  const openNote = await renderAt(
    React.createElement(
      PanelPreferencesProvider,
      { initial: { navRail: false, toolsFolded: false } },
      React.createElement(RouteSkeleton, { kind: "note", role: "admin", search: new URLSearchParams() }),
    ),
    "/dashboard/notes/sample-note",
  );
  assert.match(openNote, /xl:w-\[340px\]/u);
  assert.match(openNote, /data-lesson-tools-toggle=""/u);
});

test("관리자와 학생의 서로 다른 요청 쿠키로 같은 노트 주소를 렌더해도 요청별 스켈레톤 폭이 섞이지 않는다", async () => {
  const adminPrefs = readPanelPreferences({
    get: (name: string) => (name === "portal-nav-rail" || name === "portal-tools-fold" ? { value: "1" } : undefined),
  });
  const studentPrefs = readPanelPreferences({
    get: (name: string) => (name === "portal-nav-rail" ? { value: "0" } : undefined),
  });
  const [adminHtml, studentHtml] = await Promise.all([
    renderAt(
      React.createElement(PanelPreferencesProvider, { initial: adminPrefs }, React.createElement(AppShellSkeleton, { role: "admin" })),
      "/dashboard/notes/shared-note-1",
    ),
    renderAt(
      React.createElement(PanelPreferencesProvider, { initial: studentPrefs }, React.createElement(AppShellSkeleton, { role: "student" })),
      "/dashboard/notes/shared-note-1",
    ),
  ]);
  assert.match(adminHtml, /data-nav-rail="collapsed"/u);
  assert.doesNotMatch(adminHtml, /xl:w-\[340px\]/u);
  assert.match(adminHtml, /data-lesson-tools-toggle=""/u);

  assert.match(studentHtml, /data-nav-rail="expanded"/u);
  assert.doesNotMatch(studentHtml, /data-lesson-tools-toggle=""/u);
  assert.doesNotMatch(studentHtml, /xl:w-\[340px\]/u);
});

test("PanelToggle과 LessonToolsButton의 모든 분기가 접근 가능한 이름과 ARIA 관계를 유지한다", async () => {
  for (const [side, expanded, label] of [
    ["left", true, "메뉴 접기"],
    ["left", false, "메뉴 펼치기"],
    ["right", true, "수업 도구 접기"],
    ["right", false, "수업 도구 펼치기"],
  ] as const) {
    const html = await renderAt(
      React.createElement(PanelToggle, { side, expanded, controls: "panel-target", label }),
      "/dashboard/notes/sample-note",
    );
    assert.match(html, new RegExp(`aria-label="${label}"`, "u"));
    assert.match(html, new RegExp(`aria-expanded="${String(expanded)}"`, "u"));
    assert.match(html, /aria-controls="panel-target"/u);
  }
  for (const size of ["sm", "touch"] as const) {
    const closedHtml = await renderAt(
      React.createElement(LessonToolsButton, {
        size,
        open: false,
        controls: "tools-aside",
        status: { timerRunning: true, memoFailed: true },
        onToggle: () => {},
      }),
      "/dashboard/notes/sample-note",
    );
    assert.match(closedHtml, /수업 도구/u);
    assert.match(closedHtml, /aria-expanded="false"/u);
    assert.match(closedHtml, /aria-controls="tools-aside"/u);
    assert.match(closedHtml, /타이머 실행 중/u);
    assert.match(closedHtml, /메모 저장 실패/u);

    const openHtml = await renderAt(
      React.createElement(LessonToolsButton, {
        size,
        open: true,
        controls: "tools-aside",
        status: { timerRunning: true, memoFailed: true },
        onToggle: () => {},
      }),
      "/dashboard/notes/sample-note",
    );
    assert.match(openHtml, /수업 도구/u);
    assert.match(openHtml, /aria-expanded="true"/u);
    assert.match(openHtml, /aria-controls="tools-aside"/u);
    assert.doesNotMatch(openHtml, /타이머 실행 중|메모 저장 실패/u);
  }
});

test("같은 목록 모양을 쓰더라도 업무함·학생 상세·노트와 다른 화면 이름을 알린다", async () => {
  for (const [path, label] of [
    ["/dashboard/admin/assignments", "과제를 불러오는 중"],
    ["/dashboard/admin/digging", "디깅 기록을 불러오는 중"],
    ["/dashboard/admin/students/archived", "수강 종료한 학생을 불러오는 중"],
    ["/dashboard/admin/memos", "메모를 불러오는 중"],
    ["/dashboard/student?section=workspace&view=assignments", "과제를 불러오는 중"],
  ] as const) {
    const url = new URL(path, "https://portal.test");
    const kind = resolveRouteSkeletonKind(url.pathname, url.search);
    assert.ok((await renderPending(kind)).includes(`aria-label="${label}"`), path);
  }
  assert.equal(resolveRouteSkeletonKind("/dashboard/admin/students/archived/abc"), "archived-detail");
  assert.equal(resolveRouteSkeletonKind("/dashboard/admin/assignments/new"), "pick-assignment");
});

test("주소 대응 대표 사례", () => {
  assert.equal(resolveRouteSkeletonKind("/dashboard/admin"), "work-queue");
  assert.equal(resolveRouteSkeletonKind("/dashboard/admin/students/abc/digging"), "student-detail");
  assert.equal(resolveRouteSkeletonKind("/dashboard/student/assignments"), "student-assignments");
  assert.equal(resolveRouteSkeletonKind("/dashboard/qna/"), "qna");
  assert.equal(resolveRouteSkeletonKind("/dashboard/calendar"), "generic");
});

test("포탈 첫 화면은 ?section=·?view=까지 보고 모양을 고른다(다른 화면 스켈레톤이 먼저 보이지 않게)", () => {
  assert.equal(resolveRouteSkeletonKind("/dashboard/admin"), "work-queue");
  assert.equal(resolveRouteSkeletonKind("/dashboard/admin", "section=work"), "work-queue");
  assert.equal(resolveRouteSkeletonKind("/dashboard/admin", "section=schedule"), "calendar-admin");
  assert.equal(resolveRouteSkeletonKind("/dashboard/admin", "section=students"), "students");
  assert.equal(resolveRouteSkeletonKind("/dashboard/student", "section=today"), "today");
  assert.equal(resolveRouteSkeletonKind("/dashboard/student", "section=workspace"), "calendar");
  assert.equal(resolveRouteSkeletonKind("/dashboard/student", "section=workspace&view=assignments"), "student-assignments");
  assert.equal(resolveRouteSkeletonKind("/dashboard/guide"), "guide-page", "가이드 첫 화면은 첫 페이지를 바로 그린다");
  for (const path of ["src/app/(app)/dashboard/admin/loading.tsx", "src/app/(app)/dashboard/student/loading.tsx"]) {
    assert.match(readFileSync(join(root, path), "utf8"), /SectionRouteSkeleton as default/u, path);
  }
});

test("첫 응답에 역할과 주소로 정해진 메뉴·제목·탭·필터를 바로 배치한다", async () => {
  const student = await renderAt(React.createElement(AppShellSkeleton, { role: "student" }),
    "/dashboard/student?section=workspace&view=all");
  assert.match(student, /aria-label="사이드바"[^>]*inert/u);
  assert.match(student, /aria-label="보기"/u);
  // 위쪽 탭·하위 탭 없이(2026-12-17) 사이드바의 "캘린더"가 첫 응답부터 현재 위치로 보인다.
  assert.match(student, /aria-current="page"[^>]*>(?:<svg[\s\S]*?<\/svg>)?<span[^>]*>캘린더</u);
  assert.doesNotMatch(student, /data-route-chrome|aria-label="[^"]*탭"/u);
  assert.match(student, /data-state="active"[^>]*>전체</u);
  assert.match(student, /type="search"/u);
  assert.doesNotMatch(student, /운영 도구|레슨 예약|오늘의 흐름|href="\/dashboard\/guide"/u);
  const manager = await renderAt(React.createElement(AppShellSkeleton, { role: "admin" }),
    "/dashboard/admin?section=schedule&view=daily&student=secret-student");
  assert.match(manager, /레슨 예약/u);
  assert.match(manager, /data-state="active"[^>]*>일별</u);
  assert.match(manager, /불러오는 중/u);
  assert.doesNotMatch(manager, /secret-student|오늘 처리할 일|전체 학생의 포탈 일정입니다/u);
});

test("공유 화면은 승인 전 주소의 ID 대신 자리만 보이고 편집기·초안을 열지 않는다", async () => {
  const sensitive = "private-student-id";
  const detail = await renderAt(React.createElement(AppShellSkeleton, { role: "admin" }),
    `/dashboard/admin/students/${sensitive}?tab=assignments`);
  assert.match(detail, /과제 내기/u);
  assert.match(detail, /aria-current="page"[^>]*>과제/u);
  assert.ok(!detail.includes(sensitive));
  const note = await renderPending("note", "student");
  assert.match(note, /aria-label="제목"/u);
  assert.doesNotMatch(note, /수업 도구|ProseMirror|contenteditable|[가-힣]님/u);
  assert.match(await renderPending("note", "admin"), /수업 도구/u);
  assert.match(await renderPending("guide-page", "student"), /가이드 페이지/u);
  assert.doesNotMatch(await renderPending("guide-page", "student", "", true), /가이드 페이지/u);
  assert.match(await renderPending("qna", "student"), /새 질문/u);
  assert.doesNotMatch(await renderPending("qna", "admin"), /새 질문/u);
  assert.match(await renderPending("qna", "admin", "qnaQuery=kick&qnaStudent=hidden-id"), /value="kick"/u);
  assert.doesNotMatch(await renderPending("qna", "admin", "qnaStudent=hidden-id"), /hidden-id/u);
});

test("인증 전 이름·해시·저장 동작 없이 제목과 입력란 자리를 둔다", async () => {
  for (const [path, copy] of [["/login", "로그인 유지"], ["/account/password", "새 비밀번호 저장"], ["/invite", "가입 링크를 확인"]] as const) {
    const markup = await renderAt(React.createElement(AuthLoading), path);
    assert.ok(markup.includes(copy), path);
    assert.equal(markup.match(/role="status"/gu)?.length, 1, path);
    assert.doesNotMatch(markup, /name="token"|\$ACTION_|name="callbackUrl"|autofocus=""/iu, path);
    if (path !== "/invite") assert.match(markup, /<fieldset disabled=""/u);
  }
});

test("달력은 주소의 실제 월과 주 수를 그리며 일별에서 같은 날짜를 중복하지 않는다", async () => {
  const february = await renderPending("calendar", "student", "view=calendar&date=2026-02-14");
  const august = await renderPending("calendar", "student", "view=calendar&date=2026-08-07");
  assert.match(february, /2026년 2월/u);
  assert.equal(february.match(/class="fc-daygrid-day[ "]/gu)?.length, 28);
  assert.equal(august.match(/class="fc-daygrid-day[ "]/gu)?.length, 42);
  const daily = await renderPending("calendar-admin", "admin", "view=daily&date=2026-02-14");
  assert.equal(daily.match(/id="day-2026-02-14"/gu)?.length, 1);
  assert.match(daily, /전체 학생의 포탈 일정입니다/u);
});

test("작성 화면은 편집기·업로드를 시작하지 않고 도구와 제출 줄을 유지한다", async () => {
  const question = await renderPending("new-question");
  assert.match(question, /질문 등록/u);
  assert.match(question, /파일 첨부/u);
  assert.match(question, /aria-label="굵게"/u);
  const mix = await renderPending("new-post", "student", "boardType=FEEDBACK");
  assert.match(mix, /믹스셋 첨부 방식/u);
  assert.match(mix, /오디오 파일 선택/u);
  assert.match(mix, /게시하기/u);
  for (const html of [question, mix]) {
    assert.doesNotMatch(html, /ProseMirror|contenteditable|type="file"|data-collab-pending/u);
  }
  const trash = await renderPending("note-trash", "admin");
  assert.match(trash, /학생 노트 화면에서 학생을 고른 뒤/u);
  assert.doesNotMatch(await renderPending("note-trash", "admin", "studentId=hidden"), /학생 노트 화면에서 학생을 고른 뒤|hidden<\/span>/u);
});

test("학생의 디깅 검색 위 동작 줄과 받은 과제 설명을 같은 자리에 둔다", async () => {
  const board = await renderPending("board");
  assert.match(board, /트랙 가져오기[\s\S]*type="search"/u);
  assert.doesNotMatch(board, /aria-controls=.*-import-|textarea/u);
  assert.match(await renderPending("student-assignments"), /<button[^>]*aria-expanded="false"[^>]*>과제 설명/u);
});

test("관리자 학생 상세는 계정 값과 탭 건수만 가리고 각 탭의 주요 조작을 유지한다", async () => {
  const overview = await renderPending("student-detail", "admin");
  assert.match(overview, /레슨 예약/u);
  assert.match(overview, /수강 종료[\s\S]*캘린더 동기화[\s\S]*레슨 캘린더 가져오기[\s\S]*캘린더 내보내기[\s\S]*가이드 열람/u);
  assert.doesNotMatch(overview, /가입 링크 다시 발급|임시 비밀번호 발급|구독 URL 발급|발급 전|발급 · 사용 중/u);
  const digging = await renderPending("student-detail", "admin", "tab=digging");
  assert.match(digging, /디깅한 날 · 피드백[\s\S]*플레이리스트 추가[\s\S]*type="search"/u);
  assert.doesNotMatch(digging, /트랙 가져오기|트랙 추가/u);
  const tasks = await renderPending("student-detail", "admin", "tab=assignments");
  // "제출 기록"은 과제 없이 낸 제출이 있을 때만 보이므로 기다리는 화면에는 "낸 과제"만 둔다.
  assert.match(tasks, /과제 내기[\s\S]*낸 과제[\s\S]*마감이 가까운 순/u);
  assert.doesNotMatch(tasks, /제출 기록/u);
});

test("이전 주소에서도 이동 예정인 화면의 역할과 탭으로 시작한다", async () => {
  for (const [role, path, kind] of [
    ["student", "/dashboard", "today"],
    ["admin", "/dashboard", "work-queue"],
    ["admin", "/dashboard?section=schedule&view=calendar", "calendar-admin"],
    ["student", "/dashboard/calendar", "calendar"],
    ["admin", "/dashboard/calendar", "calendar-admin"],
    ["student", "/dashboard/student/curriculum", "calendar"],
    ["student", "/dashboard/student/assignments?task=private-task", "student-assignments"],
    ["admin", "/dashboard/admin?section=announcements", "community"],
    ["admin", "/dashboard/admin/students/hidden/digging", "student-detail"],
    ["admin", "/dashboard/admin/students/archived/digging", "archived-detail"],
  ] as const) {
    const markup = await renderAt(React.createElement(AppShellSkeleton, { role }), path);
    assert.ok(markup.includes(`aria-label="${ROUTE_SKELETON_LABELS[kind]}"`), path);
    if (kind === "student-detail") assert.match(markup, /aria-current="page"[^>]*>디깅/u);
    if (kind === "calendar-admin") assert.match(markup, /레슨 예약/u);
    assert.doesNotMatch(markup, /private-task/u);
  }
});

test("셸은 어느 메뉴 첫 화면에도 위쪽 탭·하위 탭을 그리지 않는다(2026-12-17 평평한 메뉴)", async () => {
  for (const [role, path, current] of [
    ["student", "/dashboard/student?section=workspace&view=assignments", "과제"],
    ["student", "/dashboard/student/digging", "디깅"],
    ["student", "/dashboard/qna", "1:1 질문"],
    ["student", "/community", "커뮤니티"],
    ["admin", "/dashboard/admin?section=students", "학생"],
    ["admin", "/dashboard/admin/notes", "노트"],
    ["admin", "/dashboard/admin/assignments", "과제"],
    ["admin", "/dashboard/admin/digging", "디깅"],
    ["admin", "/dashboard/admin/students/hidden?tab=digging", "학생"],
  ] as const) {
    const markup = await renderAt(React.createElement(AppShellSkeleton, { role }), path);
    assert.doesNotMatch(markup, /data-route-chrome|aria-label="(?:레슨|소통|학생|과제)(?: 하위)? 탭"|하위 탭/u, path);
    const sidebar = markup.slice(markup.indexOf('aria-label="주요 메뉴"'));
    assert.match(sidebar, new RegExp(`aria-current="page"[^>]*>(?:<svg[\\s\\S]*?<\\/svg>)?<span[^>]*>${current}<`, "u"), path);
    assert.equal(sidebar.slice(0, sidebar.indexOf("</nav>")).match(/aria-current="page"/gu)?.length, 1, `${path}: 켜진 메뉴는 하나`);
  }
});

test("이력과 초안의 제목·행을 먼저 그리고 삭제·복원·첨부 동작은 연결하지 않는다", async () => {
  const note = await renderPending("note-history");
  assert.match(note, /저장된 내용 보기/u);
  assert.doesNotMatch(note, /이 버전 복원|현재 버전<|\$ACTION_/u);
  assert.match(await renderPending("guide-history", "admin"), /이 판 본문 보기/u);
  const guideTrash = await renderPending("guide-trash", "admin");
  assert.match(guideTrash, /되살리기[\s\S]*영구 삭제/u);
  assert.doesNotMatch(guideTrash, /영구 삭제 확인|\$ACTION_/u);
  const archive = await renderPending("drafts");
  assert.match(archive, /이 기기에 남은 초안[\s\S]*계정에 남은 초안/u);
  const conversation = await renderPending("qna-thread");
  assert.match(conversation, /<ol [^>]*>[\s\S]*<li [^>]*>[\s\S]*<\/ol>/u);
  assert.doesNotMatch(conversation, /첨부 파일|contenteditable|type="file"/iu);
});

test("공지와 믹스셋은 주소·역할에 맞는 상단 조작과 게시물 행을 사용한다", async () => {
  const shell = (role: "admin" | "student", search: string) =>
    renderAt(React.createElement(AppShellSkeleton, { role }), `/community?${search}`);
  const announcement = await shell("admin", "boardType=ANNOUNCEMENT");
  assert.match(announcement, /aria-label="알림 보내기"/u);
  // 위쪽 막대 +는 "+ 만들기" 목록을 연다(캔버스 Simplify1216 ⑤). 계정 확인 전에는 같은 자리의 빈 모양이다.
  assert.match(announcement, /data-create-menu-placeholder="topbar"/u);
  assert.match(announcement, /md:h-14 md:gap-2.5/u);
  assert.doesNotMatch(await shell("student", "boardType=ANNOUNCEMENT"), /aria-label="알림 보내기"|data-create-menu-placeholder="topbar"/u);
  assert.doesNotMatch(await shell("admin", "boardType=ANNOUNCEMENT&q=kick"), /aria-label="알림 보내기"/u);
  assert.match(await shell("student", "boardType=FEEDBACK"), /skeleton-bar[^"]*md:size-9/u);
});

test("학생 허브 로딩: 허브 밖(첫 진입·다른 메뉴에서)은 넓은 화면 왼쪽 학생 목록 자리를 함께, 허브 안은 본문만 그린다", async () => {
  const hubKinds: RouteSkeletonKind[] = ["student-detail", "student-notes"];
  for (const kind of hubKinds) {
    const outside = await renderPending(kind, "admin");
    assert.match(outside, /<aside aria-hidden="true" class="sticky top-0 hidden[^"]*xl:flex"[\s\S]*학생 찾기/u, kind);
    const body = React.createElement(RouteSkeleton, { kind, role: "admin", search: new URLSearchParams() });
    const inside = await renderAt(React.createElement(StudentHubFrame, { rail: null }, body));
    assert.doesNotMatch(inside, /학생 찾기/u, kind);
  }
  // 모든 학생의 노트·과제·디깅은 사이드바 항목이라 학생 목록을 두지 않는다.
  for (const kind of ["students", "all-notes", "assignment-list", "digging-list", "new-note", "pick-note", "pick-assignment", "work-queue"] as const) {
    assert.doesNotMatch(await renderPending(kind, "admin"), /학생 찾기/u, kind);
  }
  assert.match(await renderAt(React.createElement(AppShellSkeleton, { role: "admin" }), "/dashboard/admin/students/s1?tab=digging"), /학생 찾기/u);
});
