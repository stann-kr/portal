import assert from "node:assert/strict";
import test from "node:test";
import type { UnifiedItem } from "@/lib/utils/unifiedItemUtils";
import {
  AGENDA_MAX_OFFSET_DAYS,
  AUXILIARY_PANE_KINDS,
  PANE_EMPTY_MESSAGES,
  STUDENT_MEMO_PREVIEW_MAX_CHARS,
  canShiftAgendaWeek,
  createStudentMemoPreview,
  enabledAuxiliaryPaneKinds,
  filterAgendaItemsToDays,
  isAuxiliaryPaneKind,
  isAuxiliaryPaneKindEnabled,
  kstWeekStartKey,
  resolveAgendaItemDateKey,
  resolveAgendaWeekRange,
  resolveDefaultAuxiliaryPaneKind,
  truncatePlainText,
} from "./pane-views";

test("보조 보기 종류는 진입점 단위로 개별 비활성화할 수 있다", () => {
  assert.deepEqual(enabledAuxiliaryPaneKinds(), [...AUXILIARY_PANE_KINDS]);
  assert.equal(isAuxiliaryPaneKind("student"), true);
  assert.equal(isAuxiliaryPaneKind("unknown"), false);

  assert.equal(isAuxiliaryPaneKindEnabled("submissions", { submissions: false }), false);
  assert.equal(isAuxiliaryPaneKindEnabled("agenda", { submissions: false }), true);
  assert.deepEqual(
    enabledAuxiliaryPaneKinds({ submissions: false, agenda: false }),
    ["note", "student"],
  );
  assert.deepEqual(
    enabledAuxiliaryPaneKinds({ note: false, student: false, submissions: false, agenda: false }),
    [],
  );
  assert.equal(resolveDefaultAuxiliaryPaneKind(), "note");
  assert.equal(resolveDefaultAuxiliaryPaneKind({ note: false }), "student");
  assert.equal(resolveDefaultAuxiliaryPaneKind({ note: false, student: false }), "submissions");
  assert.equal(
    resolveDefaultAuxiliaryPaneKind({ note: false, student: false, submissions: false, agenda: false }),
    null,
  );
});

test("학생 전체 메모 미리보기는 빈 상태와 긴 글 잘림·이모지 경계를 안전하게 처리한다", () => {
  assert.equal(createStudentMemoPreview(null), null);
  assert.equal(createStudentMemoPreview(""), null);
  assert.equal(createStudentMemoPreview("<p>   <br></p>"), null);

  const short = createStudentMemoPreview("<p>비트매칭 <strong>안정적</strong>, 다음엔 EQ 전환 연습</p>");
  assert.deepEqual(short, { text: "비트매칭 안정적, 다음엔 EQ 전환 연습", truncated: false });

  const longText = "가".repeat(STUDENT_MEMO_PREVIEW_MAX_CHARS + 25);
  const clipped = createStudentMemoPreview(`<p>${longText}</p>`);
  assert.ok(clipped);
  assert.equal(clipped.truncated, true);
  assert.equal(Array.from(clipped.text).length, STUDENT_MEMO_PREVIEW_MAX_CHARS + 1);
  assert.ok(clipped.text.endsWith("…"));

  // 서로게이트 쌍(이모지)을 중간에서 깨뜨리지 않는다.
  const emojiText = "🎧".repeat(12);
  const emojiClipped = truncatePlainText(emojiText, 5);
  assert.deepEqual(emojiClipped, { text: "🎧🎧🎧🎧🎧…", truncated: true });
  assert.deepEqual(truncatePlainText("   ", 10), { text: "", truncated: false });
});

test("7일 일정 범위는 KST 주 시작·자정 경계·허용 기간 상한(±365일)을 검증한다", () => {
  // 2026-12-17(목) 00:30 KST = 2026-12-16T15:30:00Z
  const now = new Date("2026-12-16T15:30:00.000Z");
  const defaultRange = resolveAgendaWeekRange(null, now);
  assert.ok(defaultRange);
  assert.equal(defaultRange.todayKey, "2026-12-17");
  assert.equal(defaultRange.startKey, kstWeekStartKey("2026-12-17"));
  assert.equal(defaultRange.startKey, "2026-12-13");
  assert.equal(defaultRange.endKey, "2026-12-19");
  assert.equal(defaultRange.days.length, 7);
  assert.equal(defaultRange.start.toISOString(), "2026-12-12T15:00:00.000Z");
  assert.equal(defaultRange.end.toISOString(), "2026-12-19T14:59:59.999Z");

  // 잘못된 날짜와 ±365일 초과는 fail-closed.
  for (const invalid of ["2026-02-31", "2026-13-01", "not-a-date", "2024-01-01", "2028-12-31"]) {
    assert.equal(resolveAgendaWeekRange(invalid, now), null, invalid);
  }
  assert.equal(canShiftAgendaWeek("2026-12-13", -7, "2026-12-17"), true);
  assert.equal(canShiftAgendaWeek("2025-12-18", -7, "2026-12-17"), false);
  assert.equal(canShiftAgendaWeek("2027-12-16", 7, "2026-12-17"), false);
  assert.equal(AGENDA_MAX_OFFSET_DAYS, 365);
});

test("자정 KST 일정 항목은 UTC 전날이 아닌 KST 날짜로 분류되고 7일 밖 항목은 제외된다", () => {
  const makeItem = (id: string, iso: string, overrides: Partial<UnifiedItem> = {}): UnifiedItem => ({
    id,
    type: "EVENT",
    title: id,
    date: new Date(iso),
    metadata: {},
    space: { studentId: "s1", label: "민지" },
    source: { kind: "PORTAL", entity: "LESSON", label: "포탈" },
    ...overrides,
  });

  // 2026-12-13 00:00 KST = 2026-12-12T15:00:00Z (주의 첫날 자정)
  const startMidnight = makeItem("start-midnight", "2026-12-12T15:00:00.000Z");
  // 2026-12-19 23:59 KST = 2026-12-19T14:59:00Z (주의 마지막날 23:59)
  const endLate = makeItem("end-late", "2026-12-19T14:59:00.000Z");
  // 2026-12-20 00:00 KST = 2026-12-19T15:00:00Z (다음 주 자정 → 제외)
  const nextWeekMidnight = makeItem("next-midnight", "2026-12-19T15:00:00.000Z");
  // 지정 날짜 노트(UTC 자정 저장)
  const datedNote = makeItem("dated-note", "2026-12-15T00:00:00.000Z", {
    type: "NOTE",
    metadata: { noteDate: "2026-12-15T00:00:00.000Z" },
    source: { kind: "PORTAL", entity: "PRIVATE_NOTE", label: "포탈" },
  });

  assert.equal(resolveAgendaItemDateKey(startMidnight), "2026-12-13");
  assert.equal(resolveAgendaItemDateKey(endLate), "2026-12-19");
  assert.equal(resolveAgendaItemDateKey(nextWeekMidnight), "2026-12-20");
  assert.equal(resolveAgendaItemDateKey(datedNote), "2026-12-15");

  const days = ["2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19"];
  const filtered = filterAgendaItemsToDays([startMidnight, endLate, nextWeekMidnight, datedNote], days);
  assert.deepEqual(filtered.map((item) => item.id), ["start-midnight", "end-late", "dated-note"]);
});

test("종류별 빈 상태 문구가 모두 비어 있지 않은 한국어 안내를 제공한다", () => {
  for (const [key, value] of Object.entries(PANE_EMPTY_MESSAGES)) {
    assert.ok(value.trim().length > 0, key);
  }
});
