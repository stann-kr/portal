/** 학생 시선 탭의 브라우저 쪽 계약: 이 탭이 관리자의 다른 탭과 기기에 남긴 것을 건드리지 않고, 요청·이동에 표시를 잃지 않는다. */
import assert from "node:assert/strict";
import { mock, test, type TestContext } from "node:test";
import React, { act } from "react";
import { ACCOUNT_LOGOUT_LOCK_STORAGE_KEY_PREFIX } from "@/lib/account-logout-lock";
import { STUDENT_VIEW_HEADER, STUDENT_VIEW_RETURN_KEY, STUDENT_VIEW_WRITE_MESSAGE } from "@/lib/student-view";
import {
  AppSidebar, AssignmentView, browser, button, navigateWithinPage, navigationProgress, portalMocks, render, routerPushes, settle,
} from "@/test/portal-interaction-fixture";

mock.module("@/lib/actions/studentView", { namedExports: {
  getStudentViewChoice: async () => ({ current: null, students: [{ id: "student-1", name: "김학생", ownsPage: true }, { id: "student-2", name: "박학생", ownsPage: false }] }),
} });

const ADMIN_KEYS = {
  "portal:work-tabs:owner": "admin-1",
  "portal:push-owner": "admin-1",
  "portal-form-draft:v2:admin-1:note": "{\"title\":\"쓰던 글\"}",
  "portal:work-tabs:recent": "{\"tabs\":[]}",
};

/** 표준처럼 method를 prototype에서 찾는 저장소(happy-dom은 저장소마다 method를 묶어 두어 prototype 교체가 닿지 않는다). */
class DeviceStorage {
  static writes: string[] = [];
  readonly entries = new Map<string, string>();
  get length() { return this.entries.size; }
  key(index: number) { return [...this.entries.keys()][index] ?? null; }
  getItem(key: string) { return this.entries.get(key) ?? null; }
  setItem(key: string, value: string) { DeviceStorage.writes.push(key); this.entries.set(key, value); }
  removeItem(key: string) { DeviceStorage.writes.push(key); this.entries.delete(key); }
  clear() { DeviceStorage.writes.push("*"); this.entries.clear(); }
}

/** 관리자의 자료가 남은 기기에서 김학생의 시선 탭을 연다. */
async function openStudentViewTab(context: TestContext) {
  const local = new DeviceStorage();
  const session = new DeviceStorage();
  const previousStorage = (["localStorage", "sessionStorage"] as const).map((name) => [name, Object.getOwnPropertyDescriptor(browser, name)] as const);
  Object.defineProperty(browser, "localStorage", { configurable: true, value: local });
  Object.defineProperty(browser, "sessionStorage", { configurable: true, value: session });
  for (const [key, value] of Object.entries(ADMIN_KEYS)) local.setItem(key, value);
  session.setItem("portal:work-tabs:window", "{\"tabs\":[]}");
  session.setItem(STUDENT_VIEW_RETURN_KEY, "/dashboard/admin?section=work");
  const { writes } = DeviceStorage;
  writes.length = 0;
  const databases: string[] = [];
  class DeviceDatabases {
    open(name: string) { databases.push(`open ${name}`); return {}; }
    deleteDatabase(name: string) { databases.push(`delete ${name}`); return {}; }
  }
  Object.defineProperty(globalThis, "IDBFactory", { configurable: true, value: DeviceDatabases });
  const push = { unsubscribed: 0 };
  Object.defineProperty(browser.navigator, "serviceWorker", { configurable: true, value: {
    register: async () => ({}), addEventListener() {}, removeEventListener() {},
    getRegistration: async () => ({ pushManager: { getSubscription: async () => ({ endpoint: "https://push.test", unsubscribe: async () => { push.unsubscribed += 1; return true; } }) } }),
  } });
  const requests: { url: string; view: string | null }[] = [];
  const previousFetch = browser.window.fetch;
  Object.assign(browser.window, { fetch: async (input: string, init?: RequestInit) => {
    requests.push({ url: input, view: new Headers(init?.headers).get(STUDENT_VIEW_HEADER) });
    return new Response(init?.method === "POST" ? "1:E{\"digest\":\"STUDENT_VIEW_READ_ONLY\"}" : "");
  } });
  // Node의 BroadcastChannel은 열려 있으면 test process가 끝나지 않는다(테마 메뉴의 탭 동기화는 이 test 범위 밖).
  const channel = Object.getOwnPropertyDescriptor(globalThis, "BroadcastChannel")!;
  Object.defineProperty(globalThis, "BroadcastChannel", { configurable: true, writable: true, value: undefined });
  const address = browser.location.href;
  browser.history.replaceState(null, "", "/dashboard/student?viewAs=student-1");

  const { StudentViewProvider } = await import("@/components/student-view/StudentViewContext");
  const { StudentViewBand } = await import("@/components/student-view/StudentViewBand");
  const { resetStudentViewTab } = await import("@/components/student-view/tab-isolation");
  const { NavigationProgress } = navigationProgress;
  context.after(() => {
    resetStudentViewTab();
    for (const [name, descriptor] of previousStorage) {
      if (descriptor) Object.defineProperty(browser, name, descriptor);
      else Reflect.deleteProperty(browser, name);
    }
    Object.assign(browser.window, { fetch: previousFetch });
    Object.defineProperty(globalThis, "BroadcastChannel", channel);
    Reflect.deleteProperty(globalThis, "IDBFactory");
    Reflect.deleteProperty(browser.navigator, "serviceWorker");
    browser.history.replaceState(null, "", address);
  });

  await render(context, (
    <StudentViewProvider view={{ studentId: "student-1", studentName: "김학생", adminId: "admin-1" }}>
      <NavigationProgress />
      <StudentViewBand />
      <AppSidebar role="student" ownerId="student-1" displayName="김학생" canDeleteAccount={false} pendingPage={null}>
        <AssignmentView initialTasks={[]} initialAssignments={[]} actorId="student-1" />
      </AppSidebar>
    </StudentViewProvider>
  ));
  return { local, writes, databases, push, requests, DeviceDatabases };
}

async function openAccountMenu() {
  await act(async () => {
    const trigger = button("계정 메뉴");
    trigger.focus();
    trigger.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  });
  await settle();
  return [...browser.document.querySelectorAll('[role="menuitem"]')];
}

test("학생 시선 셸은 관리자의 저장소·기기 보관·푸시를 그대로 두고 요청과 이동에 표시를 붙인다", async (context) => {
  const { local, writes, databases, push, requests, DeviceDatabases } = await openStudentViewTab(context);
  const { pushInApp } = navigationProgress;

  // 화면이 저장하려 한 값은 이 문서의 메모리에만 남는다.
  local.setItem("portal:notesView:student-1", "list");
  local.removeItem("portal:push-owner");
  assert.equal(local.getItem("portal:notesView:student-1"), "list");
  assert.throws(() => new DeviceDatabases().open("portal-collab:student-1:note"));
  const items = await openAccountMenu();
  const state = (label: string) => items.find((item) => item.textContent === label)?.hasAttribute("data-disabled");
  assert.deepEqual(["캘린더 연결", "초안", "알림 설정", "비밀번호 변경", "로그아웃"].map(state), [true, true, true, true, false]);
  assert.equal(items.some((item) => item.textContent === "학생 시선으로 보기"), false);
  await settle();
  assert.deepEqual([writes, databases, push.unsubscribed], [[], [], 0]);

  // 표시: 메뉴 링크, 라우터 이동, 화면 안 이동, 모든 fetch.
  const menu = [...browser.document.querySelectorAll('nav[aria-label="주요 메뉴"] a')].map((link) => link.getAttribute("href")!);
  assert.ok(menu.length > 5 && menu.every((href) => new URL(href, "https://portal.test").searchParams.get("viewAs") === "student-1"), menu.join());
  await act(async () => { pushInApp("/community/post-1#comment-1"); });
  assert.equal(routerPushes.at(-1), "/community/post-1?viewAs=student-1#comment-1");
  await act(async () => { navigateWithinPage("/dashboard/student?section=workspace"); });
  assert.equal(browser.location.search, "?section=workspace&viewAs=student-1");
  await browser.window.fetch("/api/media/1" as never);
  await browser.window.fetch("https://other.test/" as never);
  assert.deepEqual(requests.slice(-2), [{ url: "/api/media/1", view: "student-1" }, { url: "https://other.test/", view: null }]);

  // 작성 칸은 보이지만 꺼져 있고, 거절된 저장은 띠가 알린다.
  const fields = [...browser.document.querySelectorAll("form")].flatMap((form) => [...form.elements]);
  assert.ok(browser.document.querySelector("[aria-label='학생 시선']")?.textContent?.includes("김학생 시선보기만 됩니다"));
  assert.ok(fields.length > 0 && fields.every((field) => (field as unknown as Element).closest("fieldset[disabled]")));
  await act(async () => { await browser.window.fetch("/dashboard/student" as never, { method: "POST", headers: { "next-action": "x" } } as never); });
  await settle();
  assert.ok(browser.document.querySelector("[aria-label='학생 시선']")?.textContent?.includes(STUDENT_VIEW_WRITE_MESSAGE));

  assert.deepEqual([writes, databases, push.unsubscribed], [[], [], 0]);
  assert.deepEqual(Object.fromEntries(local.entries), ADMIN_KEYS);
});

test("보기 탭의 로그아웃은 확정된 뒤에만 저장소 격리를 풀고, 실패하면 관리자의 자료와 격리가 그대로다", async (context) => {
  const { local, writes, databases, push, DeviceDatabases } = await openStudentViewTab(context);
  let fail = () => {};
  portalMocks.logout = () => new Promise((_, reject) => { fail = () => reject(new Error("offline")); });
  context.after(() => { portalMocks.logout = async () => {}; });
  const chooseLogout = async () => {
    const item = (await openAccountMenu()).find((entry) => entry.textContent === "로그아웃");
    await act(async () => { (item as unknown as HTMLElement).click(); });
    await settle();
  };
  const isLock = (key: string) => key.startsWith(ACCOUNT_LOGOUT_LOCK_STORAGE_KEY_PREFIX);

  // 답을 기다리는 동안: 다른 탭의 초안 저장을 멈추는 잠금만 기기에 닿는다.
  await chooseLogout();
  local.setItem("portal:calendarTab:student-1", "daily");
  assert.ok(writes.length > 0 && writes.every(isLock), writes.join());
  assert.ok([...local.entries.keys()].some(isLock), "잠금은 다른 탭이 볼 수 있어야 한다");

  await act(async () => { fail(); });
  await settle();
  local.setItem("portal:calendarTab:student-1", "all");
  assert.throws(() => new DeviceDatabases().open("portal-collab:student-1:note"));
  assert.ok(writes.every(isLock), writes.join());
  assert.deepEqual([Object.fromEntries(local.entries), databases, push.unsubscribed], [ADMIN_KEYS, [], 0]);

  portalMocks.logout = async () => {};
  await chooseLogout();
  assert.equal(local.entries.get("portal:work-tabs:owner"), "signed-out", "확정되면 이 기기에 남은 관리자 정보를 실제로 정리한다");
});

test("활동명 미선택 창은 열린 창을 기다리고 같은 세션의 닫기 선택을 계정별로 기억한다", async (context) => {
  const { NicknameProvider } = await import("@/components/auth/NicknameProvider");
  const screen = (ownerId: string, nickname: string | null = null) => (
    <NicknameProvider key={ownerId} ownerId={ownerId} nickname={nickname}><span>본문</span></NicknameProvider>
  );
  const other = browser.document.createElement("div");
  other.setAttribute("role", "dialog");
  browser.document.body.append(other);
  context.after(() => other.remove());
  const isOpen = () => !!browser.document.querySelector('input[autocomplete="nickname"]');
  const nextFrame = () => act(async () => {
    await new Promise<void>((resolve) => browser.requestAnimationFrame(() => resolve()));
  });
  const root = await render(context, screen("nickname-a"));
  await nextFrame();
  assert.equal(isOpen(), false);
  await act(async () => { other.remove(); });
  await nextFrame();
  assert.equal(isOpen(), true);
  await act(async () => { button("닫기").click(); });
  await settle();
  for (const [owner, nickname, expected] of [
    ["nickname-b", "", false], ["nickname-c", "Orbit", false], ["nickname-a", null, false], ["nickname-b", null, true],
  ] as const) {
    await act(async () => root.render(screen(owner, nickname)));
    await nextFrame();
    assert.equal(isOpen(), expected);
  }
});

function pushDevice(context: TestContext) {
  const original = browser.location.href;
  const notification = { permission: "default" };
  const restore: (() => void)[] = [];
  context.after(() => { for (const undo of restore.reverse()) undo(); });
  function set(target: object, key: string, value: unknown) {
    const before = Object.getOwnPropertyDescriptor(target, key);
    Object.defineProperty(target, key, { configurable: true, value });
    restore.push(() => {
      if (before) Object.defineProperty(target, key, before);
      else Reflect.deleteProperty(target, key);
    });
  }
  set(browser, "Notification", notification);
  set(globalThis, "Notification", notification);
  set(browser, "PushManager", {});
  set(browser.navigator, "serviceWorker", {});
  const go = (path: string) => browser.history.replaceState(null, "", path);
  go("/dashboard/student");
  context.after(() => {
    go(original);
    browser.localStorage.removeItem("portal:push-owner");
    browser.localStorage.removeItem("portal:push-prompt-dismissed-at");
  });
  return { go, notification, ua: (value: string, installed = false) => {
    set(browser.navigator, "userAgent", value);
    set(browser.navigator, "standalone", installed);
  } };
}

test("알림 안내는 앱 안 브라우저·홈 화면 설치·허용 상태를 함께 판정한다", async context => {
  const { notification, ua } = pushDevice(context);
  const { readPromptKind } = await import("@/components/push/prompt");
  const { readPushPlatform } = await import("@/components/push/push-client");
  for (const [agent, installed, permission, platform, expected] of [
    ["iPhone Safari", false, "default", "iphone", "install"],
    ["iPhone Safari", true, "default", "iphone", "ask"],
    ["iPhone Safari", true, "denied", "iphone", "blocked"],
    ["Android Chrome", false, "granted", "android", "ask"],
    ["Android Chrome", false, "denied", "android", "blocked"],
    ["Macintosh Safari", false, "default", "computer", "ask"],
    ["Android WebView", false, "default", "android", "ask"],
    ...["KAKAOTALK", "Instagram", "FBAN", "FBAV", "NAVER", "Line"].map(app => ["iPhone " + app + "/1", false, "default", "iphone", "in-app"] as const),
  ] as const) {
    ua(agent, installed);
    notification.permission = permission;
    assert.equal(readPushPlatform(), platform, agent);
    assert.equal(readPromptKind("a", false), expected, agent);
  }
  assert.equal(readPromptKind("a", true), "install", "관리자 업무함의 기존 설치 안내");
  ua("Android Chrome");
  notification.permission = "denied";
  assert.equal(readPromptKind("a", true), "hidden");
  notification.permission = "default";
  assert.equal(readPromptKind("a", true), "ask");
});

test("학생 홈은 차단·앱 안에서 방법을 보이고 켠 기기·학생 시선·나중에 7일 동안 숨긴다", async context => {
  const { go, notification, ua } = pushDevice(context);
  const { PushPromptBanner } = await import("@/components/push/PushPromptBanner");
  const banner = (key: string) => <PushPromptBanner key={key} ownerId="a" isAdmin={false} />;
  ua("Android Chrome");
  notification.permission = "denied";
  const root = await render(context, banner("blocked"));
  const visible = () => !!browser.document.querySelector("#push-prompt-title");
  assert.ok(button("켜는 방법"));
  assert.doesNotMatch(browser.document.body.textContent, /알림 받기/u);
  ua("iPhone Instagram");
  await act(async () => root.render(banner("app")));
  assert.ok(button("켜는 방법"));
  go("/dashboard/student?viewAs=a");
  await act(async () => root.render(banner("view")));
  assert.equal(visible(), false);
  go("/dashboard/student");
  ua("Android Chrome");
  notification.permission = "granted";
  browser.localStorage.setItem("portal:push-owner", "a");
  await act(async () => root.render(banner("on")));
  assert.equal(visible(), false);
  notification.permission = "denied";
  await act(async () => root.render(banner("off")));
  await act(async () => button("나중에").click());
  await act(async () => root.render(banner("later")));
  assert.equal(visible(), false);
  browser.localStorage.setItem("portal:push-prompt-dismissed-at", String(Date.now() - 7 * 86_400_000));
  await act(async () => root.render(banner("week")));
  assert.ok(visible());
});

test("알림 링크는 활동명을 닫은 뒤 설정 하나를 열고 다른 쿼리와 해시를 남긴다", async context => {
  const { go, ua } = pushDevice(context);
  ua("iPhone Safari");
  go("/dashboard/student?section=today&notifications=1#home");
  const { NicknameProvider } = await import("@/components/auth/NicknameProvider");
  const { NotificationSettingsControl } = await import("@/components/push/NotificationSettingsControl");
  const { NotificationLink } = await import("@/components/push/NotificationLink");
  const screen = (key: string) => (
    <NicknameProvider ownerId="push-link" nickname={null}>
      <NotificationSettingsControl ownerId="push-link" isAdmin={false} />
      <NotificationSettingsControl ownerId="push-link" isAdmin={false} />
      <NotificationLink key={key} />
    </NicknameProvider>
  );
  const root = await render(context, screen("first"));
  assert.ok(browser.document.querySelector('input[autocomplete="nickname"]'));
  assert.match(browser.location.search, /notifications=1/u);
  await act(async () => button("닫기").click());
  await settle();
  assert.equal(browser.document.querySelectorAll('[role="dialog"]').length, 1);
  assert.ok(button("다음"));
  assert.equal(browser.location.search + browser.location.hash, "?section=today#home");
  await act(async () => button("닫기").click());
  await act(async () => root.render(screen("again")));
  await settle();
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
});

test("켜는 방법은 기기에 맞는 단계부터 시작하고 이전·다음·번호로 이동한다", async context => {
  const { ua } = pushDevice(context);
  const { NotificationGuide } = await import("@/components/push/NotificationGuide");
  const step = () => browser.document.querySelector('[aria-current="step"]')?.textContent;
  ua("iPhone", true);
  const root = await render(context, <NotificationGuide blocked={false} />);
  assert.equal(step(), "6");
  await act(async () => button("이전").click());
  assert.equal(step(), "5");
  await act(async () => button("2단계").click());
  await act(async () => button("다음").click());
  assert.equal(step(), "3");
  for (const name of ["Android", "컴퓨터"]) {
    await act(async () => button(name).click());
    assert.equal(step(), "1");
  }
  ua("iPhone", false);
  await act(async () => root.render(<NotificationGuide key="tab" blocked={false} />));
  assert.equal(step(), "1");
});
