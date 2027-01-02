import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveEditorLink } from "./editor-link";

test("본문 링크는 바깥 주소와 포탈 안 주소를 나누고 실행되는 주소는 열지 않는다", () => {
  const origin = "https://portal.test";
  assert.deepEqual(resolveEditorLink("https://www.youtube.com/watch?v=1", origin), {
    href: "https://www.youtube.com/watch?v=1", path: null, label: "youtube.com",
  });
  assert.equal(resolveEditorLink("https://portal.test/dashboard/notes/1#a", origin)?.path, "/dashboard/notes/1#a");
  assert.equal(resolveEditorLink("/community", origin)?.path, "/community");
  assert.equal(resolveEditorLink("mailto:a@b.test", origin)?.label, "a@b.test");
  for (const href of ["javascript:alert(1)", "data:text/html,x", "", null]) assert.equal(resolveEditorLink(href, origin), null);
});
