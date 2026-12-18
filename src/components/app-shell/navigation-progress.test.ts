import assert from "node:assert/strict";
import test from "node:test";
import { isProgressNavigationClick, workTabNavigationClick } from "./navigation-progress";

const location = { origin: "https://portal.test", pathname: "/dashboard/student", search: "?section=today" };

function anchor(href: string, attrs: Record<string, string> = {}) {
  const element = {
    target: attrs.target ?? "",
    getAttribute: (name: string) => (name === "href" ? href : attrs[name] ?? null),
    hasAttribute: (name: string) => name in attrs,
  };
  return { closest: () => element };
}

function click(href: string, overrides: Partial<{ button: number; metaKey: boolean; attrs: Record<string, string> }> = {}) {
  return {
    button: overrides.button ?? 0,
    metaKey: overrides.metaKey ?? false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    target: anchor(href, overrides.attrs) as unknown as EventTarget,
  };
}

test("다른 앱 주소로 가는 왼쪽 클릭만 위쪽 진행 막대를 켠다", () => {
  assert.equal(isProgressNavigationClick(click("/community"), location), true);
  assert.equal(isProgressNavigationClick(click("/dashboard/student?section=workspace"), location), true, "query만 달라도 이동이다");
  assert.equal(isProgressNavigationClick(click("/dashboard/student?section=today"), location), false, "같은 주소");
  assert.equal(isProgressNavigationClick(click("#notes"), location), false, "같은 주소의 # 이동");
  assert.equal(isProgressNavigationClick(click("https://example.com/"), location), false, "외부 주소");
  assert.equal(isProgressNavigationClick(click("/community", { metaKey: true }), location), false, "새 탭");
  assert.equal(isProgressNavigationClick(click("/community", { button: 1 }), location), false, "가운데 버튼");
  assert.equal(isProgressNavigationClick(click("/community", { attrs: { target: "_blank" } }), location), false);
  assert.equal(isProgressNavigationClick(click("/files/a.pdf", { attrs: { download: "" } }), location), false);
  assert.equal(isProgressNavigationClick(click("/community?boardType=GENERAL", { attrs: { "data-progress-skip": "" } }), location), false, "화면 안에서 처리하는 링크");
  assert.equal(
    isProgressNavigationClick({ ...click("/community"), target: { closest: () => null } as unknown as EventTarget }, location),
    false,
    "링크가 아닌 곳",
  );
});

test("위쪽 이동 막대는 루트 layout에 한 번만 둔다(대시보드↔커뮤니티처럼 셸이 바뀌는 이동에도 켠 상태가 남는다)", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (path: string) => readFileSync(`${process.cwd()}/${path}`, "utf8");
  assert.match(read("src/app/layout.tsx"), /<Suspense fallback=\{null\}>\s*<NavigationProgress \/>\s*<\/Suspense>/u);
  assert.doesNotMatch(read("src/components/app-shell/AppSidebar.tsx"), /<NavigationProgress/u);
});

test("대시보드·커뮤니티는 한 셸(src/app/(app)/layout.tsx)을 함께 써서 오갈 때 사이드바를 다시 그리지 않는다", async () => {
  const { readdirSync, readFileSync } = await import("node:fs");
  const { join, relative } = await import("node:path");
  const root = process.cwd();
  const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? walk(path) : entry.name.endsWith(".tsx") ? [path] : [];
  });
  const files = walk(join(root, "src", "app")).filter((file) => readFileSync(file, "utf8").includes("<AppShell>")).map((file) => relative(root, file));
  assert.deepEqual(files, ["src/app/(app)/layout.tsx"]);
});


test("작업 지원 여부를 판정하기 전 수정키의 새 작업 의도만 구별한다", () => {
  const base = click("/community");
  assert.equal(workTabNavigationClick(base, location), null);
  assert.equal(workTabNavigationClick({ ...base, metaKey: true }, location), "background");
  assert.equal(workTabNavigationClick({ ...base, ctrlKey: true }, location), "background");
  assert.equal(workTabNavigationClick({ ...base, metaKey: true, shiftKey: true }, location), "foreground");
  assert.equal(workTabNavigationClick({ ...base, ctrlKey: true, shiftKey: true }, location), "foreground");
  assert.equal(workTabNavigationClick({ ...base, button: 1, metaKey: true }, location), null);
  assert.equal(workTabNavigationClick({ ...base, shiftKey: true }, location), null);
  assert.equal(workTabNavigationClick({ ...base, altKey: true, ctrlKey: true }, location), null);
  assert.equal(workTabNavigationClick(click("https://outside.test", { metaKey: true }), location), null);
  assert.equal(workTabNavigationClick(click("/community", { metaKey: true, attrs: { target: "_blank" } }), location), null);
  assert.equal(workTabNavigationClick(click("/community", { metaKey: true, attrs: { download: "" } }), location), null);
});
