import assert from "node:assert/strict";
import test from "node:test";
import { resolveNoteCreateDefaultDate } from "./note-create-route";
import { savedNoteMemoDate, validNoteMemoDate } from "./note-memo-date";

test("작성 시각의 KST 자정과 지정한 날짜의 UTC 달력 날짜를 다르게 읽는다", () => {
  assert.equal(savedNoteMemoDate(null, new Date("2026-12-16T14:30:00Z")), "2026-12-16");
  assert.equal(savedNoteMemoDate(null, new Date("2026-12-16T15:00:00Z")), "2026-12-17");
  const oldNoteDate = new Date("2026-12-16T18:30:00Z");
  assert.equal(savedNoteMemoDate(oldNoteDate, new Date("2026-12-18T00:00:00Z")), "2026-12-16");
});

test("새 노트 날짜는 실제 윤일을 받아들이고 없는 날짜면 진입 시 KST 오늘을 쓴다", () => {
  const now = new Date("2026-12-16T15:00:00Z");
  assert.equal(resolveNoteCreateDefaultDate("2028-02-29", now), "2028-02-29");
  assert.equal(resolveNoteCreateDefaultDate("2026-02-29", now), "2026-12-17");
  assert.equal(resolveNoteCreateDefaultDate(undefined, now), "2026-12-17");
  assert.equal(validNoteMemoDate(""), null);
  assert.equal(validNoteMemoDate("2028-02-29"), "2028-02-29");
  assert.equal(validNoteMemoDate("2026-04-31"), null);
});
