import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { act, useState } from "react";
import {
  browser, AddTrackDialog, DiggingBoard, settle, render, button, press, escape, fill, bindPortalMocks,
  portalMocks,
} from "./portal-interaction-fixture";

let {
  saveTrack, fetchMetadata, saveTrackValue, deleteTrack, restoreTrack,
} = portalMocks;
bindPortalMocks({
  saveTrack: { get: () => saveTrack, set: (value) => { saveTrack = value; } },
  fetchMetadata: { get: () => fetchMetadata, set: (value) => { fetchMetadata = value; } },
  saveTrackValue: { get: () => saveTrackValue, set: (value) => { saveTrackValue = value; } },
  deleteTrack: { get: () => deleteTrack, set: (value) => { deleteTrack = value; } },
  restoreTrack: { get: () => restoreTrack, set: (value) => { restoreTrack = value; } },
});

test("track metadata cannot overwrite newer typing and track save locks custom controls and dismissal", async (context) => {
  const metadata = Promise.withResolvers<Awaited<ReturnType<typeof fetchMetadata>>>();
  const pending = Promise.withResolvers<Awaited<ReturnType<typeof saveTrack>>>();
  fetchMetadata = async () => metadata.promise;
  const submitted: Parameters<typeof saveTrack>[0][] = [];
  saveTrack = async (input) => { submitted.push(input); return pending.promise; };
  context.after(() => { metadata.resolve({}); pending.resolve({ id: "cleanup", createdAt: new Date(), linkUrl: null, values: {} }); fetchMetadata = async () => ({}); });
  function TrackHarness() {
    const [open, setOpen] = useState(true);
    return <AddTrackDialog open={open} onOpenChange={setOpen} onSuccess={() => {}} columns={[
      { id: "link", name: "링크", columnType: "link", options: null },
      { id: "shop", name: "구매처", columnType: "link", options: null },
      { id: "title", name: "트랙명", columnType: "text", options: null },
      { id: "rating", name: "평가", columnType: "rating", options: null },
      { id: "key", name: "키", columnType: "camelot_key", options: null },
    ]} />;
  }
  await render(context, <TrackHarness />);
  await fill("digging-link", "https://example.test/track");
  await fill("digging-column-shop", "https://bandcamp.com/shop");
  await fill("digging-column-title", "직접 입력한 트랙명");
  await act(async () => metadata.resolve({ title: "늦게 도착한 제목" }));
  assert.equal((browser.document.getElementById("digging-column-title") as unknown as HTMLInputElement).value, "직접 입력한 트랙명");
  await press("추가");
  assert.deepEqual(submitted[0].values, { link: "https://example.test/track", shop: "https://bandcamp.com/shop", title: "직접 입력한 트랙명" });
  assert.equal(button("5점").disabled, true);
  assert.equal(button("키").disabled, true);
  assert.equal(button("닫기").disabled, true);
  await escape();
  assert.ok(browser.document.querySelector('[role="dialog"]'));
  await act(async () => pending.reject(new Error("offline")));
  await settle();
  assert.ok(browser.document.querySelector('[role="alert"]'));
  assert.equal((browser.document.getElementById("digging-column-title") as unknown as HTMLInputElement).value, "직접 입력한 트랙명");
  assert.equal(button("닫기").disabled, false);
});

async function openCamelotPicker(context: TestContext) {
  const closes: boolean[] = [];
  function TrackHarness() {
    const [open, setOpen] = useState(true);
    return <AddTrackDialog open={open} onOpenChange={(next) => { closes.push(next); setOpen(next); }} onSuccess={() => {}} columns={[
      { id: "title", name: "트랙명", columnType: "text", options: null },
      { id: "key", name: "키", columnType: "camelot_key", options: null },
    ]} />;
  }
  await render(context, <TrackHarness />);
  const picker = () => browser.document.querySelector('[role="group"][aria-label="키 고르기"]');
  await press("키");
  assert.ok(picker(), "picker opens inside the dialog");
  return { closes, picker };
}

async function escapeFrom(target = browser.document.activeElement) {
  assert.ok(target);
  await act(async () => {
    target.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });
  await settle();
}

test("Escape inside the open Camelot picker closes only the picker, then the next Escape closes the track dialog", async (context) => {
  const { closes, picker } = await openCamelotPicker(context);
  const keyChoice = button("8A");
  await act(async () => keyChoice.focus());
  await escapeFrom();
  assert.equal(picker(), null, "Escape closes the picker");
  assert.ok(browser.document.querySelector('[role="dialog"]'), "the dialog stays open");
  assert.deepEqual(closes, []);
  assert.equal(browser.document.activeElement, button("키"), "focus returns to the picker trigger");

  await escapeFrom();
  assert.deepEqual(closes, [false], "with the picker closed, Escape dismisses the dialog");
});

test("Escape while the Camelot picker is open but focus stayed elsewhere in the dialog closes only the picker (Safari·Firefox click does not focus the trigger)", async (context) => {
  const { closes, picker } = await openCamelotPicker(context);
  const otherField = browser.document.querySelector('[role="dialog"] input');
  assert.ok(otherField instanceof browser.HTMLInputElement);
  await act(async () => otherField.focus());
  assert.equal(browser.document.activeElement, otherField, "focus is outside the picker");
  await escapeFrom(otherField);
  assert.equal(picker(), null, "Escape closes the picker");
  assert.deepEqual(closes, [], "the dialog stays open");
  assert.equal(browser.document.activeElement, otherField, "focus stays where it was");

  await escapeFrom(otherField);
  assert.deepEqual(closes, [false], "with the picker closed, Escape dismisses the dialog");
});

test("Escape while the Camelot picker is open and focus fell to the page body closes only the picker, not the dialog", async (context) => {
  const { closes, picker } = await openCamelotPicker(context);
  // 초점을 가진 요소가 사라지거나 blur되면 초점은 body로 빠진다. 이때도 열린 키판이 Esc를 먼저 받는다.
  await act(async () => (browser.document.activeElement as unknown as HTMLElement | null)?.blur());
  assert.equal(browser.document.activeElement, browser.document.body, "focus is on the page body");
  await escapeFrom(browser.document.body);
  assert.equal(picker(), null, "Escape closes the picker");
  assert.deepEqual(closes, [], "the dialog stays open");

  await escapeFrom(browser.document.body);
  assert.deepEqual(closes, [false], "with the picker closed, Escape dismisses the dialog");
});

test("digging table key picker floats on the viewport so the scroll box does not clip it, and the scroll box contains its absolute children", async (context) => {
  await render(context, <DiggingBoard
    initialColumns={[
      { id: "title", name: "트랙명", columnType: "text", options: null, isDefault: true, sortOrder: 0 },
      { id: "key", name: "키", columnType: "camelot_key", options: null, isDefault: false, sortOrder: 1 },
    ]}
    initialTracks={[{ id: "track-1", linkUrl: null, createdAt: new Date("2026-10-09T01:00:00.000Z"), values: { title: "Intro", key: "" } }]}
  />);
  const scrollBox = browser.document.querySelector("table")?.parentElement;
  assert.ok(scrollBox);
  assert.ok(scrollBox.classList.contains("overflow-x-auto"));
  assert.ok(scrollBox.classList.contains("relative"), "sr-only text in the header cannot widen the page");
  const trigger = browser.document.querySelector('table button[aria-label="키"]');
  assert.ok(trigger instanceof browser.HTMLButtonElement);
  await act(async () => trigger.click());
  const panel = browser.document.querySelector('table [role="group"][aria-label="키 고르기"]');
  assert.ok(panel instanceof browser.HTMLElement);
  assert.ok(panel.classList.contains("fixed"), "the table picker is positioned on the viewport");
  assert.equal(panel.classList.contains("absolute"), false);
  assert.match(panel.style.top, /px$/u);
  assert.match(panel.style.left, /px$/u);
  await act(async () => {
    browser.document.body.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  assert.equal(browser.document.querySelector('[role="group"][aria-label="키 고르기"]'), null, "Escape from outside closes it");
});

test("digging key cell sends the value picked while an earlier save is still pending, even when it equals the last saved one", async (context) => {
  const saves: unknown[] = [];
  const first = Promise.withResolvers<void>();
  saveTrackValue = async (_trackId, _columnId, value) => {
    saves.push(value);
    if (saves.length === 1) await first.promise;
  };
  context.after(() => { first.resolve(); saveTrackValue = async () => {}; });
  await render(context, <DiggingBoard
    initialColumns={[
      { id: "title", name: "트랙명", columnType: "text", options: null, isDefault: true, sortOrder: 0 },
      { id: "key", name: "키", columnType: "camelot_key", options: null, isDefault: false, sortOrder: 1 },
    ]}
    initialTracks={[{ id: "track-1", linkUrl: null, createdAt: new Date("2026-10-09T01:00:00.000Z"), values: { title: "Intro", key: "8A" } }]}
  />);
  const trigger = () => {
    const element = browser.document.querySelector('table button[aria-label="키"]');
    assert.ok(element instanceof browser.HTMLButtonElement);
    return element;
  };
  const pick = async (key: string) => {
    await act(async () => trigger().click());
    const choice = [...browser.document.querySelectorAll('table [role="group"][aria-label="키 고르기"] button')].find((item) => item.textContent === key);
    assert.ok(choice instanceof browser.HTMLButtonElement, `${key} 버튼`);
    await act(async () => choice.click());
    await settle();
  };

  await pick("9A");
  assert.deepEqual(saves, ["9A"]);
  // 9A 저장 응답 전에 원래 값 8A로 되돌린다. 서버에는 9A가 들어가므로 8A도 보내야 한다.
  await pick("8A");
  await act(async () => first.resolve());
  await settle();
  assert.deepEqual(saves, ["9A", "8A"], "되돌린 값도 저장한다");
  assert.match(trigger().textContent ?? "", /8A/u);
});

test("digging board saves only changed cells, clears numbers and ratings without coercing to zero", async (context) => {
  const saves: [string, string, unknown][] = [];
  saveTrackValue = async (trackId, columnId, value) => { saves.push([trackId, columnId, value]); };
  context.after(() => { saveTrackValue = async () => {}; });
  await render(context, <DiggingBoard
    initialColumns={[
      { id: "title", name: "트랙명", columnType: "text", options: null, isDefault: true, sortOrder: 0 },
      { id: "bpm", name: "BPM", columnType: "number", options: null, isDefault: false, sortOrder: 1 },
      { id: "rating", name: "별점", columnType: "rating", options: null, isDefault: true, sortOrder: 2 },
      { id: "review", name: "감상평", columnType: "textarea", options: null, isDefault: true, sortOrder: 3 },
    ]}
    initialTracks={[{ id: "track-1", linkUrl: null, createdAt: new Date("2026-10-09T01:00:00.000Z"), values: { title: "Intro", bpm: 124, rating: 3 } }]}
  />);
  const desktopInput = (label: string) => {
    const input = browser.document.querySelector(`table input[aria-label="${label}"]`);
    assert.ok(input instanceof browser.HTMLInputElement);
    return input;
  };
  const blur = async (input: ReturnType<typeof desktopInput>) => act(async () => {
    input.dispatchEvent(new browser.FocusEvent("focusout", { bubbles: true }));
    input.dispatchEvent(new browser.FocusEvent("blur"));
  });

  await blur(desktopInput("트랙명"));
  await settle();
  assert.deepEqual(saves, [], "focus leaving an unchanged cell does not save");

  const setter = Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, "value")?.set;
  assert.ok(setter);
  const bpm = desktopInput("BPM");
  await act(async () => {
    setter.call(bpm, "");
    bpm.dispatchEvent(new browser.Event("input", { bubbles: true }));
  });
  const cardBpm = browser.document.querySelector('article input[aria-label="BPM"]');
  assert.ok(cardBpm instanceof browser.HTMLInputElement);
  assert.equal(cardBpm.value, "", "저장 전 입력도 회전한 카드에서 같은 값이다");
  await blur(bpm);
  await settle();
  assert.deepEqual(saves.at(-1), ["track-1", "bpm", ""], "clearing a number stores empty, not 0");

  const ratingGroup = browser.document.querySelector('table [role="radiogroup"][aria-label="별점"]');
  assert.ok(ratingGroup);
  const selectedStar = [...ratingGroup.querySelectorAll("button")].find((star) => star.getAttribute("aria-checked") === "true");
  assert.ok(selectedStar);
  assert.equal(ratingGroup.querySelectorAll('[tabindex="0"]').length, 1);
  await act(async () => selectedStar.click());
  await settle();
  assert.deepEqual(saves.at(-1), ["track-1", "rating", ""], "pressing the selected star clears the rating");
  const cardStars = browser.document.querySelectorAll('article [role="radio"]');
  assert.equal(cardStars.length, 5);
  assert.ok([...cardStars].every((star) => star.classList.contains("w-11") && star.getAttribute("aria-checked") === "false"));
  assert.ok(browser.document.querySelector("table")?.parentElement?.classList.contains("@min-[860px]:fine-hover:block"));
  await act(async () => (cardStars[4] as unknown as HTMLButtonElement).click());
  await settle();
  assert.equal(ratingGroup.querySelector('[aria-checked="true"]')?.getAttribute("aria-label"), "5점 (다시 누르면 지우기)");
  assert.deepEqual(saves.at(-1), ["track-1", "rating", 5]);
  await act(async () => { cardStars[4].dispatchEvent(new browser.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })); });
  await settle();
  assert.deepEqual(saves.at(-1), ["track-1", "rating", 1]);
  assert.ok(browser.document.activeElement === cardStars[0]);
  await act(async () => { cardStars[0].dispatchEvent(new browser.KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })); });
  await settle();
  const saveSuccessfully = saveTrackValue;
  saveTrackValue = async () => { throw new Error("저장 거부"); };
  await act(async () => (cardStars[0] as unknown as HTMLButtonElement).click());
  await settle();
  for (const view of ["article", "table"]) {
    assert.match(browser.document.querySelector(`${view} [role="alert"]`)?.textContent ?? "", /별점을 저장하지 못했습니다/u);
    assert.match(browser.document.querySelector(`${view} [aria-checked="true"]`)?.getAttribute("aria-label") ?? "", /^5점/u);
  }
  const review = browser.document.querySelector('table textarea[aria-label="감상평"]');
  assert.ok(review instanceof browser.HTMLTextAreaElement);
  await act(async () => {
    Object.getOwnPropertyDescriptor(browser.HTMLTextAreaElement.prototype, "value")!.set!.call(review, "다시 저장할 감상평");
    review.dispatchEvent(new browser.Event("input", { bubbles: true }));
    review.dispatchEvent(new browser.FocusEvent("focusout", { bubbles: true }));
  });
  assert.equal(review.value, "다시 저장할 감상평");
  assert.match(browser.document.body.textContent ?? "", /감상평을 저장하지 못했습니다/u);
  saveTrackValue = saveSuccessfully;
  await act(async () => { review.dispatchEvent(new browser.FocusEvent("focusout", { bubbles: true })); });
  assert.deepEqual(saves.at(-1), ["track-1", "review", "다시 저장할 감상평"]);
});

test("digging board opens the inline add row from its link prompt and the read-only board has no edit controls", async (context) => {
  const columns = [
    { id: "title", name: "트랙명", columnType: "text" as const, options: null, isDefault: true, sortOrder: 0 },
    { id: "rating", name: "별점", columnType: "rating" as const, options: null, isDefault: true, sortOrder: 1 },
    { id: "link", name: "링크", columnType: "link" as const, options: null, isDefault: true, sortOrder: 2 },
  ];
  const tracks = [{ id: "track-1", linkUrl: null, createdAt: new Date("2026-10-09T01:00:00.000Z"), values: { title: "Intro", rating: 3 } }];
  const root = await render(context, <DiggingBoard initialColumns={columns} initialTracks={tracks} />);
  assert.equal(browser.document.querySelector('table input[aria-label="링크"]'), null, "the add row starts as a single prompt");
  await press("링크를 붙여넣어 트랙 추가");
  const link = browser.document.querySelector('table input[aria-label="링크"]');
  assert.ok(link instanceof browser.HTMLInputElement);
  assert.equal(browser.document.activeElement, link, "the link cell takes focus");
  assert.ok(button("디깅 트랙 추가"));
  const { innerWidth: width, innerHeight: height } = browser;
  await act(async () => browser.happyDOM.setWindowSize({ width: 390, height: 664 }));
  await act(async () => browser.happyDOM.setWindowSize({ width, height }));
  assert.equal(browser.document.querySelector('table input[aria-label="링크"]'), link, "회전해도 추가 중인 칸이 유지된다");
  await act(async () => { link.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
  assert.equal(browser.document.querySelector('table input[aria-label="링크"]'), null);
  assert.equal(browser.document.activeElement, button("링크를 붙여넣어 트랙 추가"), "Escape returns to the prompt");

  await act(async () => root.render(<DiggingBoard key="readonly" initialColumns={columns} initialTracks={tracks} readonly />));
  assert.equal(browser.document.querySelectorAll("table input, table textarea, table select").length, 0);
  assert.equal([...browser.document.querySelectorAll("button")].some((element) => {
    const name = element.getAttribute("aria-label") ?? element.textContent ?? "";
    return name === "링크를 붙여넣어 트랙 추가" || /트랙 삭제$/u.test(name);
  }), false);
  assert.ok(browser.document.querySelector('table [role="img"][aria-label="별점 3점"]'), "read-only stars read as one rating");
  assert.match(browser.document.querySelector("table tbody")?.textContent ?? "", /2026년 10월 9일 \(.\) · 1곡/u);
});

test("digging board add row: Enter right after pasting a link fills title·artist first, blank Enter adds nothing, Korean composition Enter does not submit", async (context) => {
  const saved: Parameters<typeof saveTrack>[0][] = [];
  saveTrack = async (input) => { saved.push(input); return { id: `t-${saved.length}`, createdAt: new Date(), linkUrl: input.linkUrl ?? null, values: input.values }; };
  fetchMetadata = async () => ({ title: "Midnight Drive", artist: "Lane 8" });
  context.after(() => { fetchMetadata = async () => ({}); saveTrack = async (input) => ({ id: "track", createdAt: new Date(), linkUrl: input.linkUrl ?? null, values: input.values }); });
  const columns = [
    { id: "title", name: "트랙명", columnType: "text" as const, options: null, isDefault: true, sortOrder: 0 },
    { id: "artist", name: "아티스트", columnType: "text" as const, options: null, isDefault: true, sortOrder: 1 },
    { id: "shop", name: "구매처", columnType: "link" as const, options: null, isDefault: false, sortOrder: 3 },
    { id: "link", name: "링크", columnType: "link" as const, options: null, isDefault: true, sortOrder: 2 },
  ];
  const root = await render(context, <DiggingBoard initialColumns={columns} initialTracks={[]} />);
  assert.ok(button("첫 트랙 추가"));
  assert.equal([...browser.document.querySelectorAll("button")].some((element) => element.textContent?.includes("링크를 붙여넣어 트랙 추가")), false, "빈 보드는 주 행동 하나만 둔다");
  assert.equal(browser.document.querySelector('input[type="search"]'), null);
  assert.equal(browser.document.getElementById("digging-date-from"), null);
  const first = { id: "track-0", linkUrl: null, createdAt: new Date("2026-10-09T01:00:00.000Z"), values: { title: "Intro" } };
  await act(async () => root.render(<DiggingBoard key="with-track" initialColumns={columns} initialTracks={[first]} />));
  await press("링크를 붙여넣어 트랙 추가");
  const link = () => browser.document.querySelector('table input[aria-label="링크"]') as unknown as HTMLInputElement;
  const keydown = async (target: HTMLElement, init: { key: string; isComposing?: boolean }) => {
    await act(async () => { target.dispatchEvent(new browser.KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }) as unknown as Event); });
    await settle();
  };

  await keydown(link(), { key: "Enter" });
  assert.equal(saved.length, 0, "blank Enter adds nothing");
  assert.match(browser.document.body.textContent ?? "", /링크를 붙여 넣거나 칸을 하나 이상 채워 주세요/u);

  const setter = Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, "value")?.set;
  await act(async () => { setter?.call(link(), "https://soundcloud.com/lane8/midnight-drive"); link().dispatchEvent(new browser.Event("input", { bubbles: true }) as unknown as Event); });
  const shop = browser.document.querySelector('table input[aria-label="구매처"]');
  assert.ok(shop instanceof browser.HTMLInputElement);
  await act(async () => { setter?.call(shop, "https://bandcamp.com/shop"); shop.dispatchEvent(new browser.Event("input", { bubbles: true })); });
  assert.equal(link().value, "https://soundcloud.com/lane8/midnight-drive");
  await keydown(link(), { key: "Enter", isComposing: true });
  assert.equal(saved.length, 0, "Enter while composing Korean does not submit");

  await keydown(link(), { key: "Enter" });
  assert.equal(saved.length, 1);
  assert.deepEqual(saved[0].values, { title: "Midnight Drive", artist: "Lane 8", link: "https://soundcloud.com/lane8/midnight-drive", shop: "https://bandcamp.com/shop" });
  assert.doesNotMatch(browser.document.body.textContent ?? "", /칸을 하나 이상 채워 주세요/u);
  const searches = browser.document.querySelectorAll('input[type="search"]');
  assert.equal(searches.length, 1, "트랙을 추가하면 검색 입력 한 벌만 나타난다");
  await fill("digging-date-from", "2099-01-01");
  await act(async () => {
    setter?.call(searches[0], "없는 제목");
    searches[0]!.dispatchEvent(new browser.Event("input", { bubbles: true }));
  });
  await press("필터 초기화");
  assert.ok(browser.document.activeElement === searches[0], "초기화한 뒤 검색 칸으로 돌아간다");
  assert.equal((searches[0] as unknown as HTMLInputElement).value, "");
  assert.equal((browser.document.getElementById("digging-date-from") as unknown as HTMLInputElement).value, "");
});

test("컬럼 관리 창의 첫 포커스는 넓은 화면에서 새 컬럼 이름 칸, 좁은 화면에서 창 제목이다", async (context) => {
  const { ColumnManager } = await import("@/components/digging/ColumnManager");
  const originalMatchMedia = browser.matchMedia.bind(browser);
  let wide = true;
  browser.matchMedia = ((query: string) => (query === "(min-width: 768px)"
    ? { matches: wide, media: query, addEventListener() {}, removeEventListener() {} }
    : originalMatchMedia(query))) as typeof browser.matchMedia;
  context.after(() => { browser.matchMedia = originalMatchMedia; });
  const columns = [
    { id: "title", name: "트랙명", columnType: "text" as const, options: null, isDefault: true, sortOrder: 0 },
    { id: "mood", name: "분위기", columnType: "text" as const, options: null, isDefault: false, sortOrder: 1 },
  ];
  const screen = (open: boolean) => <ColumnManager open={open} onOpenChange={() => {}} columns={columns} onSuccess={() => {}} />;
  const root = await render(context, screen(true));
  assert.equal(browser.document.activeElement, browser.document.getElementById("digging-new-column-name"), "넓은 화면은 이름 칸에서 시작한다");

  await act(async () => root.render(screen(false)));
  await settle();
  wide = false;
  await act(async () => root.render(screen(true)));
  await settle();
  const title = [...browser.document.querySelectorAll('[role="dialog"] h2')].find((element) => element.textContent === "컬럼 관리");
  assert.ok(title);
  assert.equal(browser.document.activeElement, title, "좁은 화면은 키보드가 올라오지 않게 창 제목에서 시작한다");
});

test("컬럼이 상한에 닿으면 추가를 막고 이유를 보인다", async (context) => {
  const { ColumnManager } = await import("@/components/digging/ColumnManager");
  const { DIGGING_COLUMNS_MAX_COUNT } = await import("@/lib/digging-contract");
  const columns = Array.from({ length: DIGGING_COLUMNS_MAX_COUNT }, (_, index) => ({ id: `c-${index}`, name: `열 ${index}`, columnType: "text" as const, isDefault: index === 0 }));
  await render(context, <ColumnManager open onOpenChange={() => {}} columns={columns} onSuccess={() => {}} />);
  await fill("digging-new-column-name", "새 열");
  const add = button("추가");
  assert.equal(add.disabled, true, "상한이면 이름을 넣어도 추가할 수 없다");
  assert.match(browser.document.getElementById(add.getAttribute("aria-describedby") ?? "")?.textContent ?? "", new RegExp(`최대 ${DIGGING_COLUMNS_MAX_COUNT}개`, "u"));
});

test("digging board deletes a track at once and the undo toast puts it back at the same place", async (context) => {
  const tracks = [
    { id: "track-1", linkUrl: null, createdAt: new Date("2026-10-09T02:00:00.000Z"), values: { title: "Intro" } },
    { id: "track-2", linkUrl: null, createdAt: new Date("2026-10-09T01:00:00.000Z"), values: { title: "Peak" } },
  ];
  const deleted: string[] = [];
  const restored: unknown[] = [];
  deleteTrack = async (trackId) => { deleted.push(trackId); return tracks.find((track) => track.id === trackId) ?? null; };
  restoreTrack = async (snapshot) => { restored.push(snapshot); return snapshot; };
  context.after(() => {
    deleteTrack = async () => null;
    restoreTrack = async (snapshot) => snapshot;
  });
  await render(context, <DiggingBoard
    initialColumns={[{ id: "title", name: "트랙명", columnType: "text", options: null, isDefault: true, sortOrder: 0 }]}
    initialTracks={tracks}
  />);
  const titles = () => [...browser.document.querySelectorAll('table input[aria-label="트랙명"]')].map((input) => (input instanceof browser.HTMLInputElement ? input.value : ""));
  assert.deepEqual(titles(), ["Intro", "Peak"]);
  const remove = browser.document.querySelector('table button[aria-label="‘Intro’ 트랙 삭제"]');
  assert.ok(remove instanceof browser.HTMLButtonElement);
  await act(async () => remove.click());
  await settle();
  // 확인 없이 바로 지운다.
  assert.deepEqual(deleted, ["track-1"]);
  assert.deepEqual(titles(), ["Peak"]);
  assert.match(browser.document.body.textContent ?? "", /‘Intro’ 트랙을 삭제했습니다\./u);
  const undo = [...browser.document.querySelectorAll("button")].find((element) => element.textContent === "되돌리기");
  assert.ok(undo instanceof browser.HTMLButtonElement);
  await act(async () => undo.click());
  await settle();
  assert.equal(restored.length, 1);
  assert.deepEqual(titles(), ["Intro", "Peak"], "원래 자리로 돌아온다");
});

test("휴대폰 디깅은 전체에서 찾고 20곡씩 펼치며 열어 둔 칸을 회전 뒤에도 유지한다", async (context) => {
  const { innerWidth: width, innerHeight: height } = browser;
  browser.happyDOM.setWindowSize({ width: 390, height: 664 });
  context.after(async () => { await act(async () => browser.happyDOM.setWindowSize({ width, height })); });
  const tracks = Array.from({ length: 42 }, (_, i) => ({
    id: String(i), linkUrl: null, createdAt: new Date(Date.UTC(2026, 10, 30 - Math.floor(i / 3))),
    values: { title: `트랙 ${i}` },
  }));
  const { MobileDiggingPosition } = await import("@/components/digging/MobileDiggingList");
  const board = (studentId: string) => (
    <MobileDiggingPosition key={studentId} scope={studentId}>
      <DiggingBoard
        initialColumns={[{ id: "title", name: "트랙명", columnType: "text", options: null, isDefault: true, sortOrder: 0 }]}
        initialTracks={tracks}
      />
    </MobileDiggingPosition>
  );
  const root = await render(context, board("first"));
  const cards = () => browser.document.querySelectorAll("article[data-digging-track]");
  assert.equal(cards().length, 20);
  assert.equal(browser.document.querySelector("table, article input"), null);
  const search = browser.document.querySelector('input[type="search"]');
  assert.ok(search instanceof browser.HTMLInputElement);
  const find = (text: string) => act(async () => {
    Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, "value")!.set!.call(search, text);
    search.dispatchEvent(new browser.Event("input", { bubbles: true }));
  });
  await find("트랙 41");
  assert.equal(cards().length, 1);
  assert.match(cards()[0].textContent ?? "", /트랙 41/u);
  await find("");
  await press("20곡 더 보기 · 남은 22");
  assert.equal(cards().length, 40);
  await press("트랙 21");
  const field = () => browser.document.querySelector('article[data-digging-track="21"] input');
  assert.ok(field());
  await act(async () => browser.happyDOM.setWindowSize({ width: 844, height: 390 }));
  assert.equal(cards().length, 42);
  assert.ok(browser.document.querySelector("table"));
  await act(async () => browser.happyDOM.setWindowSize({ width: 390, height: 664 }));
  assert.equal(cards().length, 40);
  assert.ok(field());
  await act(async () => root.render(board("second")));
  assert.equal(cards().length, 20, "다른 학생에게 펼침을 옮기지 않는다");
  await act(async () => root.render(board("first")));
  assert.equal(cards().length, 40);
  assert.ok(field(), "다시 연 화면에 펼쳐 둔 칸이 보인다");
});
