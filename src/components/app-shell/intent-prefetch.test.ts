import assert from "node:assert/strict";
import test from "node:test";
import { intentPrefetchHref, isDocumentHref } from "./intent-prefetch";

function target(href: string, attrs: Record<string, string> = {}) {
  return { closest: () => ({
    target: attrs.target ?? "",
    getAttribute: () => href,
    hasAttribute: (name: string) => name in attrs,
  }) } as unknown as EventTarget;
}

test("로그인한 화면으로 가는 링크만 미리 받는다", () => {
  const at = (path: string) => { const { origin, pathname, search, href } = new URL(path, "https://portal.test"); return { origin, pathname, search, href }; };
  const home = at("/dashboard/student?section=today");
  for (const [href, expected, attrs, from] of [
    ["/dashboard/notes/n1?returnTo=%2Fdashboard", "/dashboard/notes/n1?returnTo=%2Fdashboard"],
    ["/community#c1", "/community"],
    ["/dashboard/admin?section=students", "/dashboard/admin?section=students", {}, at("/dashboard/admin?section=work")],
    ["/dashboard/student?section=workspace", null],
    ["#main", null],
    ["/api/media/x", null],
    ["/login", null],
    ["https://example.com/community", null],
    ["/community", null, { target: "_blank" }],
    ["/community", null, { "data-progress-skip": "" }],
  ] as [string, string | null, Record<string, string>?, ReturnType<typeof at>?][]) {
    assert.equal(intentPrefetchHref(target(href, attrs), from ?? home), expected, href);
  }
  assert.deepEqual(["/dashboard/notes/n1?x=1", "/community/p1", "/dashboard/notes/trash", "/community/new", "/dashboard/notes/n1/history"].map(isDocumentHref),
    [true, true, false, false, false]);
});
