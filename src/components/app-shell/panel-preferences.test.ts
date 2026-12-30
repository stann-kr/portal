import assert from "node:assert/strict";
import test from "node:test";
import {
  applyTemporaryNavRail,
  clearTemporaryNavRail,
  createNavRailState,
  isNavRailCollapsed,
  NAV_RAIL_COOKIE,
  PANEL_COOKIE_MAX_AGE,
  parsePanelCookieFlag,
  readPanelCookie,
  readPanelPreferences,
  readTabPanelPreference,
  resetTabPanelPreferences,
  serializePanelCookie,
  toggleManualNavRail,
  TOOLS_FOLD_COOKIE,
  writePanelPreference,
} from "./panel-preferences";

test("패널 쿠키 값은 0과 1만 허용하고 없거나 잘못된 값은 기본값(펼침)이다", () => {
  assert.equal(parsePanelCookieFlag("1"), true);
  assert.equal(parsePanelCookieFlag("0"), false);
  for (const invalid of [null, undefined, "", "true", "false", "2", "collapsed", "1 ", " 1"]) {
    assert.equal(parsePanelCookieFlag(invalid), null, String(invalid));
  }

  assert.equal(readPanelCookie("", NAV_RAIL_COOKIE), false);
  assert.equal(readPanelCookie(`${NAV_RAIL_COOKIE}=invalid; ${TOOLS_FOLD_COOKIE}=true`, NAV_RAIL_COOKIE), false);
  assert.equal(readPanelCookie(`${NAV_RAIL_COOKIE}=invalid; ${TOOLS_FOLD_COOKIE}=true`, TOOLS_FOLD_COOKIE), false);
  assert.equal(readPanelCookie(`other=1; ${NAV_RAIL_COOKIE}=1; ${TOOLS_FOLD_COOKIE}=0`, NAV_RAIL_COOKIE), true);
  assert.equal(readPanelCookie(`other=1; ${NAV_RAIL_COOKIE}=1; ${TOOLS_FOLD_COOKIE}=0`, TOOLS_FOLD_COOKIE), false);

  const store = new Map([
    [NAV_RAIL_COOKIE, { value: "1" }],
    [TOOLS_FOLD_COOKIE, { value: "garbage" }],
  ]);
  assert.deepEqual(readPanelPreferences(store), { navRail: true, navRailSaved: true, toolsFolded: false, boardsFolded: false });
  // 저장된 메뉴 선택이 없으면 화면 폭으로 기본 접힘을 정하도록 표시한다.
  assert.deepEqual(readPanelPreferences(new Map()), { navRail: false, navRailSaved: false, toolsFolded: false, boardsFolded: false });
  assert.deepEqual(readPanelPreferences(null), { navRail: false, toolsFolded: false, boardsFolded: false });
});

test("패널 쿠키 직렬화는 host 전용, Path=/, SameSite=Lax, 180일, HTTPS일 때만 Secure를 붙인다", () => {
  assert.equal(PANEL_COOKIE_MAX_AGE, 60 * 60 * 24 * 180);
  const httpCookie = serializePanelCookie(NAV_RAIL_COOKIE, true, { secure: false });
  assert.equal(httpCookie, "portal-nav-rail=1; Max-Age=15552000; Path=/; SameSite=Lax");
  assert.doesNotMatch(httpCookie, /Domain=|Secure/u);

  const httpsCookie = serializePanelCookie(TOOLS_FOLD_COOKIE, false, { secure: true });
  assert.equal(httpsCookie, "portal-tools-fold=0; Max-Age=15552000; Path=/; SameSite=Lax; Secure");
  assert.doesNotMatch(httpsCookie, /Domain=/u);
});

test("쿠키 쓰기가 예외를 던지거나 저장이 차단돼도 탭 메모리에 선택한 값을 남긴다", () => {
  resetTabPanelPreferences();

  const throwingDoc = {
    get cookie() {
      return "";
    },
    set cookie(_value: string) {
      throw new Error("SecurityError: cookies blocked");
    },
  };
  const blockedThrow = writePanelPreference("navRail", true, { target: throwingDoc, secure: false });
  assert.deepEqual(blockedThrow, { persisted: false, value: true });
  assert.equal(readTabPanelPreference("navRail", false), true);

  // 예외 없이 쿠키를 무시하는 브라우저 환경
  const silentDropDoc = {
    get cookie() {
      return "";
    },
    set cookie(_value: string) {
      // no-op
    },
  };
  const blockedSilent = writePanelPreference("toolsFolded", true, { target: silentDropDoc, secure: true });
  assert.deepEqual(blockedSilent, { persisted: false, value: true });
  assert.equal(readTabPanelPreference("toolsFolded", false), true);

  // 정상 저장 환경
  let jar = "";
  const workingDoc = {
    get cookie() {
      return jar;
    },
    set cookie(value: string) {
      const pair = value.split(";")[0] ?? "";
      jar = jar ? `${jar}; ${pair}` : pair;
    },
  };
  const saved = writePanelPreference("navRail", false, { target: workingDoc, secure: false });
  assert.deepEqual(saved, { persisted: true, value: false });
  assert.equal(readPanelCookie(jar, NAV_RAIL_COOKIE), false);
  assert.equal(readTabPanelPreference("navRail", true), false);

  resetTabPanelPreferences();
});

test("왼쪽 메뉴 임시 접기와 수동 토글 우선순위: 임시 접기는 원복하고, 임시 중 수동 토글은 수동 선택이 우선한다", () => {
  // 펼침 선호에서 임시 접기 -> 해제하면 원래 펼침으로 돌아온다.
  const initial = createNavRailState(false);
  assert.equal(isNavRailCollapsed(initial), false);
  const temporary = applyTemporaryNavRail(initial);
  assert.equal(temporary.savedCollapsed, false);
  assert.equal(temporary.temporaryCollapsed, true);
  assert.equal(isNavRailCollapsed(temporary), true);
  const restored = clearTemporaryNavRail(temporary);
  assert.deepEqual(restored, { savedCollapsed: false, temporaryCollapsed: false });
  assert.equal(isNavRailCollapsed(restored), false);

  // 이미 접힘 선호라면 임시 접기를 눌러도 저장 선호가 그대로이고 해제해도 접힘이 남는다.
  const alreadyCollapsed = createNavRailState(true);
  assert.deepEqual(clearTemporaryNavRail(applyTemporaryNavRail(alreadyCollapsed)), {
    savedCollapsed: true,
    temporaryCollapsed: false,
  });

  // 임시 접기 중에 사용자가 직접 펼치면 수동 선택(펼침)이 우선하고 임시 상태가 비워진다.
  const manualExpand = toggleManualNavRail(temporary);
  assert.deepEqual(manualExpand, { savedCollapsed: false, temporaryCollapsed: false });
  assert.equal(isNavRailCollapsed(clearTemporaryNavRail(manualExpand)), false);

  // 그 뒤 수동으로 다시 접으면 저장 선호가 접힘으로 바뀌어 임시 해제 뒤에도 접힘을 유지한다.
  const manualCollapse = toggleManualNavRail(manualExpand);
  assert.deepEqual(manualCollapse, { savedCollapsed: true, temporaryCollapsed: false });
  assert.equal(isNavRailCollapsed(clearTemporaryNavRail(manualCollapse)), true);
});
