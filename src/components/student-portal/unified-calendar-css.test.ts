import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const css = readFileSync(join(process.cwd(), "src/components/student-portal/unified-calendar.css"), "utf8");

test("주 보기 블록: 좁으면 시간을 숨겨 학생 이름 칩에 자리를 주고, 칩은 말줄임한다", () => {
  assert.match(css, /\.calendar-chip-block \{\s*container-type: inline-size;/);
  assert.match(css, /@container \(max-width: \d+px\) \{\s*\.fc-notion \.calendar-chip-block \.calendar-chip-time \{\s*display: none;/);
  assert.match(css, /\.calendar-chip-block \[data-student-chip\] \{[^}]*flex-shrink: 1;[^}]*text-overflow: ellipsis;/);
});
