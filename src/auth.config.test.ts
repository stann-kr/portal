import assert from "node:assert/strict";
import test from "node:test";
import {
  AUTH_SESSION_MAX_AGE_SECONDS,
  authConfig,
  isCoarseRequestAuthorized,
  PASSWORD_CHANGE_PATH,
  legacyRouteRedirectPath,
  roleHomeRedirectPath,
  shouldRedirectToPasswordChange,
} from "./auth.config";
import { ACCOUNT_RAW_ID_RETENTION_SECONDS } from "./lib/account-privacy-atomic";

test("JWT와 session 수명은 raw subject ID 보존 기간보다 짧다", () => {
  assert.equal(AUTH_SESSION_MAX_AGE_SECONDS, 28 * 24 * 60 * 60);
  assert.equal(authConfig.session?.maxAge, AUTH_SESSION_MAX_AGE_SECONDS);
  assert.equal(authConfig.jwt?.maxAge, AUTH_SESSION_MAX_AGE_SECONDS);
  assert.ok(AUTH_SESSION_MAX_AGE_SECONDS < ACCOUNT_RAW_ID_RETENTION_SECONDS);
});

test("login은 stale JWT 유무와 관계없이 통과시켜 redirect loop를 막는다", () => {
  assert.equal(
    isCoarseRequestAuthorized({ isLoggedIn: false, pathname: "/login" }),
    true,
  );
  assert.equal(
    isCoarseRequestAuthorized({
      isLoggedIn: true,
      pathname: "/login?callbackUrl=%2Fdashboard",
    }),
    true,
  );
});

test("가입 링크 화면은 로그인 전에도 열린다", () => {
  assert.equal(isCoarseRequestAuthorized({ isLoggedIn: false, pathname: "/invite" }), true);
  assert.equal(isCoarseRequestAuthorized({ isLoggedIn: false, pathname: "/invite/other" }), false);
});

test("개인정보처리방침은 로그인 전에도 열린다", () => {
  assert.equal(isCoarseRequestAuthorized({ isLoggedIn: false, pathname: "/privacy" }), true);
  assert.equal(isCoarseRequestAuthorized({ isLoggedIn: false, pathname: "/privacy/other" }), false);
});

test("레슨 상담 안내는 로그인 전에도 열린다", () => {
  assert.equal(isCoarseRequestAuthorized({ isLoggedIn: false, pathname: "/lesson" }), true);
  assert.equal(isCoarseRequestAuthorized({ isLoggedIn: false, pathname: "/lesson/other" }), false);
});

test("calendar feed는 route token gate에 도달할 수 있다", () => {
  assert.equal(
    isCoarseRequestAuthorized({
      isLoggedIn: false,
      pathname: "/api/calendar/student-1",
    }),
    true,
  );
});

test("익명 cleanup status만 route의 token gate에 도달할 수 있다", () => {
  assert.equal(
    isCoarseRequestAuthorized({
      isLoggedIn: false,
      pathname: "/api/account-cleanup/status",
    }),
    true,
  );
  assert.equal(
    isCoarseRequestAuthorized({
      isLoggedIn: false,
      pathname: "/api/account-cleanup/register",
    }),
    false,
  );
});

test("보호 UI의 coarse gate는 JWT token 존재를 요구한다", () => {
  assert.equal(
    isCoarseRequestAuthorized({ isLoggedIn: false, pathname: "/dashboard" }),
    false,
  );
  assert.equal(
    isCoarseRequestAuthorized({ isLoggedIn: true, pathname: "/dashboard" }),
    true,
  );
});

test("임시 비밀번호 session의 화면 이동만 새 비밀번호 설정으로 돌리고 login·API는 server gate에 맡긴다", () => {
  const redirect = (pathname: string, passwordChangeRequired = true) =>
    shouldRedirectToPasswordChange({ passwordChangeRequired, pathname });

  assert.equal(redirect("/dashboard/student"), true);
  assert.equal(redirect("/"), true);
  assert.equal(redirect("/community"), true);
  assert.equal(redirect(PASSWORD_CHANGE_PATH), false);
  assert.equal(redirect("/login"), false);
  assert.equal(redirect("/api/media/media-1"), false);
  assert.equal(redirect("/dashboard/student", false), false);
});

test("서버 초안 폐기 API는 login redirect 대신 route의 403·401 판정을 받는다", () => {
  assert.equal(isCoarseRequestAuthorized({ isLoggedIn: false, pathname: "/api/document-drafts/discard" }), true);
  assert.equal(isCoarseRequestAuthorized({ isLoggedIn: false, pathname: "/api/document-drafts/other" }), false);
});

test("/dashboard 시작 주소는 화면을 그리기 전에 역할별 첫 화면으로 보낸다", async () => {
  assert.equal(roleHomeRedirectPath({ isLoggedIn: true, role: "admin", pathname: "/dashboard" }), "/dashboard/admin");
  assert.equal(roleHomeRedirectPath({ isLoggedIn: true, role: "student", pathname: "/dashboard/" }), "/dashboard/student");
  assert.equal(roleHomeRedirectPath({ isLoggedIn: true, role: undefined, pathname: "/dashboard" }), "/dashboard/student");
  assert.equal(roleHomeRedirectPath({ isLoggedIn: true, role: "admin", pathname: "/" }), "/dashboard/admin");
  assert.equal(roleHomeRedirectPath({ isLoggedIn: false, role: "admin", pathname: "/dashboard" }), null);
  assert.equal(roleHomeRedirectPath({ isLoggedIn: true, role: "admin", pathname: "/dashboard/admin" }), null);

  const authorized = authConfig.callbacks!.authorized! as unknown as (input: {
    auth: { user: { role?: string; passwordChangeRequired?: boolean } } | null;
    request: { method?: string; nextUrl: URL; headers: Headers };
  }) => unknown;
  const admin = await authorized({
    auth: { user: { role: "admin" } },
    request: { nextUrl: new URL("https://portal.example/dashboard?task=t1"), headers: new Headers() },
  });
  assert.ok(admin instanceof Response);
  assert.equal(admin.headers.get("location"), "https://portal.example/dashboard/admin?task=t1");
  // 임시 비밀번호 session은 새 비밀번호 화면이 먼저다.
  assert.equal(await authorized({
    auth: { user: { role: "student" } },
    request: { method: "POST", nextUrl: new URL("https://portal.example/dashboard"), headers: new Headers() },
  }), true, "저장 요청은 홈으로 넘기지 않는다");
  const pending = await authorized({
    auth: { user: { role: "student", passwordChangeRequired: true } },
    request: { nextUrl: new URL("https://portal.example/dashboard"), headers: new Headers() },
  });
  assert.ok(pending instanceof Response);
  assert.equal(pending.headers.get("location"), `https://portal.example${PASSWORD_CHANGE_PATH}`);
  for (const [passwordChangeRequired, path] of [[false, "/dashboard/student"], [true, PASSWORD_CHANGE_PATH]] as const) {
    const linked = await authorized({
      auth: { user: { role: "student", passwordChangeRequired } },
      request: { nextUrl: new URL("https://portal.example/dashboard?notifications=1"), headers: new Headers() },
    });
    assert.ok(linked instanceof Response);
    assert.equal(linked.headers.get("location"), `https://portal.example${path}?notifications=1`);
  }
  assert.equal(await authorized({ auth: null, request: { nextUrl: new URL("https://portal.example/dashboard"), headers: new Headers() } }), false);
});

test("예전 주소는 화면을 그리기 전에 정식 주소로 보낸다", () => {
  const go = (pathname: string, search = "", role: string = "student") => legacyRouteRedirectPath({ isLoggedIn: true, role, pathname, search });
  assert.equal(go("/dashboard/student/assignments", "?task=t-1"), "/dashboard/student?section=workspace&view=assignments&task=t-1");
  assert.equal(go("/dashboard/student/assignments"), "/dashboard/student?section=workspace&view=assignments");
  assert.equal(go("/dashboard/calendar", "", "admin"), "/dashboard/admin?section=schedule&view=calendar");
  assert.equal(go("/dashboard/calendar"), "/dashboard/student?section=workspace&view=calendar");
  assert.equal(go("/dashboard/student/assignments/a-1"), null, "과제 상세는 그대로");
  assert.equal(go("/dashboard/admin"), "/dashboard/student", "학생이 관리자 첫 화면");
  assert.equal(go("/dashboard/student", "", "admin"), "/dashboard/admin", "관리자가 학생 첫 화면");
  assert.equal(go("/dashboard/admin", "", "admin"), null);
  assert.equal(go("/dashboard/admin/students/s-1/digging", "", "admin"), "/dashboard/admin/students/s-1?tab=digging");
  assert.equal(legacyRouteRedirectPath({ isLoggedIn: false, role: "student", pathname: "/dashboard/calendar", search: "" }), null);
  // query를 넘긴다(이미 보낸 알림·북마크의 날짜·항목·학생·검색어).
  assert.equal(go("/dashboard/calendar", "?date=2026-12-01&item=x", "student"), "/dashboard/student?section=workspace&view=calendar&date=2026-12-01&item=x");
  assert.equal(go("/dashboard/admin/students/s-1", "?tab=notes&q=eq", "admin"), "/dashboard/admin/students/s-1/notes?q=eq");
  assert.equal(go("/dashboard/student", "?section=workspace&create=today"), "/dashboard/student?section=workspace");
  assert.equal(go("/dashboard/student", "?section=community&q=x"), "/community?q=x");
  assert.equal(go("/dashboard/student", "?section=community", "admin"), "/dashboard/admin", "역할이 다른 첫 화면이 먼저");
});

test("proxy는 예전 주소를 307로 정식 주소에 보내고 query를 그대로 싣는다", async () => {
  const authorized = authConfig.callbacks!.authorized! as unknown as (input: {
    auth: { user: { role?: string } } | null;
    request: { nextUrl: URL; headers: Headers };
  }) => unknown;
  const cases: Array<[string, string, string]> = [
    ["admin", "/dashboard/admin/students/s1/digging?returnTo=%2Fdashboard%2Fadmin%2Fdigging", "/dashboard/admin/students/s1?tab=digging&returnTo=%2Fdashboard%2Fadmin%2Fdigging"],
    ["admin", "/dashboard/admin/students/s1?tab=notes&q=eq", "/dashboard/admin/students/s1/notes?q=eq"],
    ["admin", "/dashboard/calendar?student=s1&date=2026-12-01&item=PORTAL%3ALESSON%3Al1", "/dashboard/admin?section=schedule&view=calendar&student=s1&date=2026-12-01&item=PORTAL%3ALESSON%3Al1"],
    ["admin", "/dashboard/admin?section=schedule&student=s2&create=lesson", "/dashboard/admin?section=schedule&student=s2"],
    ["admin", "/dashboard/admin?section=announcements", "/community?boardType=ANNOUNCEMENT"],
    ["student", "/dashboard/student/assignments?task=t1", "/dashboard/student?section=workspace&view=assignments&task=t1"],
    ["student", "/dashboard/student/curriculum", "/dashboard/student?section=workspace&view=calendar"],
    ["student", "/dashboard/student?section=workspace&view=calendar&create=today", "/dashboard/student?section=workspace&view=calendar"],
    ["student", "/dashboard/student?section=community", "/community"],
  ];
  for (const [role, from, to] of cases) {
    const response = await authorized({ auth: { user: { role } }, request: { nextUrl: new URL(`https://portal.example${from}`), headers: new Headers() } });
    assert.ok(response instanceof Response, from);
    assert.equal(response.status, 307, from);
    assert.equal(response.headers.get("location"), `https://portal.example${to}`, from);
  }
  // 정식 주소는 넘기지 않는다.
  for (const [role, path] of [["admin", "/dashboard/admin/students/s1?tab=digging"], ["student", "/dashboard/student/digging"], ["student", "/dashboard/student/assignments/a1"]] as const) {
    assert.equal(await authorized({ auth: { user: { role } }, request: { nextUrl: new URL(`https://portal.example${path}`), headers: new Headers() } }), true, path);
  }
});
