import assert from "node:assert/strict";
import { test } from "node:test";
import { act, useState } from "react";
import type { UnifiedItem } from "@/lib/utils/unifiedItemUtils";
import {
  createRoot, browser, CalendarQuickCreate, settle, render, button, press, escape, bindPortalMocks,
  portalMocks,
} from "./portal-interaction-fixture";

let {
  saveEvent, saveLesson,
} = portalMocks;
bindPortalMocks({
  saveEvent: { get: () => saveEvent, set: (value) => { saveEvent = value; } },
  saveLesson: { get: () => saveLesson, set: (value) => { saveLesson = value; } },
});

test("빠른 만들기는 화면을 돌리면 같은 입력·날짜를 유지하고 가용 영역에 맞게 떠 있는 창과 시트를 전환한다", async (context) => {
  const original = { width: browser.innerWidth, height: browser.innerHeight };
  const resize = async (width: number, height: number) => {
    await act(async () => browser.happyDOM.setViewport({ width, height }));
    await settle();
  };
  context.after(() => resize(original.width, original.height));
  await resize(1440, 1040);
  await render(context, <CalendarQuickCreate
    selection={{ startStr: "2026-10-27T14:00:00+09:00", endStr: "2026-10-27T15:00:00+09:00", allDay: false }}
    anchor={{ x: 1430, y: 1010 }}
    options={{ canCreateEvent: true, canCreateLesson: false, studentId: "student", spaceLabel: "학생" }}
    onCreated={() => {}} onClose={() => {}}
  />);
  const panel = () => {
    const element = browser.document.querySelector(".calendar-quick-create");
    assert.ok(element instanceof browser.HTMLElement);
    return element;
  };
  const title = () => {
    const input = panel().querySelector('input[aria-label="일정 제목"]');
    assert.ok(input instanceof browser.HTMLInputElement);
    return input;
  };
  const setter = Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(title(), "레슨 정리");
    title().dispatchEvent(new browser.Event("input", { bubbles: true }));
  });
  assert.equal(panel().style.left, "1128px");
  await resize(820, 240);
  assert.equal(panel().style.left, "508px", "오른쪽 12px를 남긴다");
  assert.equal(panel().style.maxHeight, "216px");
  assert.ok(Number.parseFloat(panel().style.top) <= 228);
  await resize(390, 844);
  assert.equal(panel().getAttribute("aria-modal"), "true");
  assert.equal(panel().style.left, "");
  assert.equal(panel().style.top, "");
  assert.match(panel().querySelector("h2")?.textContent ?? "", /10월 27일.*에 만들기/u);
  assert.equal(title().value, "레슨 정리");
  await resize(1180, 820);
  assert.equal(panel().hasAttribute("aria-modal"), false);
  assert.equal(panel().style.left, "868px");
  assert.equal(title().value, "레슨 정리");
  assert.equal(browser.document.activeElement, title());
  assert.deepEqual([...panel().querySelectorAll('input[type="datetime-local"]')].map((input) => input.getAttribute("value")),
    ["2026-10-27T14:00", "2026-10-27T15:00"]);
});

test("빠른 만들기 시트는 Tab 양방향을 가두고 Esc로 닫으면 연 버튼으로 돌아간다", async (context) => {
  const original = { width: browser.innerWidth, height: browser.innerHeight };
  browser.happyDOM.setViewport({ width: 390, height: 844 });
  context.after(async () => { await act(async () => browser.happyDOM.setViewport(original)); });
  function QuickSheet() {
    const [open, setOpen] = useState(false);
    return <>
      <button type="button" onClick={() => setOpen(true)}>오늘 만들기</button>
      {open ? <CalendarQuickCreate
        selection={{ startStr: "2026-10-27", endStr: "2026-10-28", allDay: true }} anchor={null}
        options={{ buildNoteHref: () => "/notes/new", canCreateEvent: true, canCreateLesson: false, studentId: "student", spaceLabel: "학생" }}
        onCreated={() => {}} onClose={() => setOpen(false)}
      /> : null}
    </>;
  }
  await render(context, <QuickSheet />);
  const opener = button("오늘 만들기");
  await press("오늘 만들기");
  assert.equal(browser.document.activeElement?.getAttribute("aria-label"), "노트 제목");
  const close = button("빠른 만들기 닫기");
  const submit = button("노트 쓰기");
  const tab = async (shiftKey: boolean) => {
    await act(async () => {
      browser.document.activeElement?.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Tab", shiftKey, bubbles: true, cancelable: true }));
    });
  };
  close.focus();
  await tab(true);
  assert.equal(browser.document.activeElement, submit);
  await tab(false);
  assert.equal(browser.document.activeElement, close);
  opener.focus();
  assert.ok(browser.document.activeElement?.closest('[role="dialog"]'), "배경에 초점을 보낼 수 없다");
  await escape();
  assert.equal(browser.document.querySelector('[role="dialog"]'), null);
  assert.equal(browser.document.activeElement, opener);
});

test("시트에서 저장 중 회전해도 빠른 만들기를 닫지 않고 실패 후 제목을 유지한다", async (context) => {
  const original = { width: browser.innerWidth, height: browser.innerHeight };
  const result = Promise.withResolvers<Awaited<ReturnType<typeof saveEvent>>>();
  saveEvent = async () => result.promise;
  browser.happyDOM.setViewport({ width: 390, height: 844 });
  context.after(async () => {
    await act(async () => {
      result.resolve({ error: "정리" });
      browser.happyDOM.setViewport(original);
    });
    saveEvent = async () => ({});
  });
  let closes = 0;
  await render(context, <CalendarQuickCreate
    selection={{ startStr: "2026-10-27T14:00:00+09:00", endStr: "2026-10-27T15:00:00+09:00", allDay: false }}
    anchor={null} options={{ canCreateEvent: true, canCreateLesson: false, studentId: "student", spaceLabel: "학생" }}
    onCreated={() => {}} onClose={() => { closes += 1; }}
  />);
  const title = browser.document.querySelector('input[aria-label="일정 제목"]');
  assert.ok(title instanceof browser.HTMLInputElement);
  const setter = Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(title, "저녁 연습");
    title.dispatchEvent(new browser.Event("input", { bubbles: true }));
  });
  await press("일정 만들기");
  assert.equal(button("빠른 만들기 닫기").disabled, true);
  await escape();
  await act(async () => browser.happyDOM.setViewport({ width: 820, height: 1180 }));
  await settle();
  await act(async () => {
    browser.document.activeElement?.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    result.resolve({ error: "종료를 확인해 주세요." });
  });
  await settle();
  assert.equal(closes, 0);
  assert.equal(browser.document.querySelector('[role="alert"]')?.textContent, "종료를 확인해 주세요.");
  const restored = browser.document.querySelector('input[aria-label="일정 제목"]');
  assert.ok(restored instanceof browser.HTMLInputElement);
  assert.equal(restored.value, "저녁 연습");
  assert.equal(button("일정 만들기").disabled, false);
});

test("calendar quick create works from the keyboard and keeps a typed title on outside clicks", async (context) => {
  const created: UnifiedItem[] = [];
  let closes = 0;
  const submitted: FormData[] = [];
  saveEvent = async (_previous, formData) => {
    submitted.push(formData);
    return { id: "quick-event", event: {
      id: "quick-event", title: String(formData.get("title")), eventType: "PRACTICE",
      startTime: "2026-10-27T00:00:00.000Z", endTime: "2026-10-27T01:00:00.000Z", description: null,
    } };
  };
  context.after(() => { saveEvent = async () => ({}); });
  await render(context, <CalendarQuickCreate
    selection={{ startStr: "2026-10-27", endStr: "2026-10-28", allDay: true }}
    anchor={null}
    options={{ buildNoteHref: (date, title) => `/notes/new?date=${date}&title=${title}`, canCreateEvent: true, canCreateLesson: false, studentId: "student", spaceLabel: "학생" }}
    onCreated={(item) => created.push(item)}
    onClose={() => { closes += 1; }}
  />);
  const dialog = browser.document.querySelector('[role="dialog"]');
  assert.ok(dialog);
  assert.equal(browser.document.activeElement?.getAttribute("aria-label"), "노트 제목", "the title field takes focus first");
  assert.equal(button("노트").getAttribute("aria-checked"), "true", "a day cell starts with a note");
  assert.deepEqual([button("노트").tabIndex, button("일정").tabIndex], [0, -1], "only the chosen kind is a tab stop");
  await act(async () => {
    button("노트").focus();
    button("노트").dispatchEvent(new browser.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  });
  assert.equal(button("일정").getAttribute("aria-checked"), "true", "arrow keys move the choice");
  assert.equal(browser.document.activeElement, button("일정"));
  await act(async () => {
    button("일정").dispatchEvent(new browser.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  });
  assert.equal(button("노트").getAttribute("aria-checked"), "true", "the choice wraps around");
  await press("일정");
  assert.equal(button("일정").getAttribute("aria-checked"), "true");

  const title = browser.document.querySelector('input[aria-label="일정 제목"]');
  assert.ok(title instanceof browser.HTMLInputElement);
  const setter = Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(title, "리듬 연습");
    title.dispatchEvent(new browser.Event("input", { bubbles: true }));
  });
  await act(async () => {
    browser.document.body.dispatchEvent(new browser.PointerEvent("pointerdown", { bubbles: true }));
  });
  assert.equal(closes, 0, "an outside click does not discard a typed title");

  await act(async () => {
    title.form?.dispatchEvent(new browser.Event("submit", { bubbles: true, cancelable: true }));
  });
  await settle();
  assert.equal(submitted.length, 1);
  assert.equal(submitted[0].get("title"), "리듬 연습");
  assert.equal(submitted[0].get("startTime"), "2026-10-27T09:00");
  assert.equal(submitted[0].get("endTime"), "2026-10-27T10:00");
  assert.deepEqual(created.map((item) => [item.title, item.source.entity]), [["리듬 연습", "CALENDAR_EVENT"]]);
  assert.equal(closes, 1);
});

test("calendar quick create follows a new selection while open and keeps the typed title", async (context) => {
  const options = { buildNoteHref: () => "/notes/new", canCreateEvent: true, canCreateLesson: false, studentId: "student", spaceLabel: "학생" };
  const container = browser.document.createElement("div");
  browser.document.body.append(container);
  const root = createRoot(container as unknown as Element);
  context.after(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  const view = (startStr: string, endStr: string) => <CalendarQuickCreate
    selection={{ startStr, endStr, allDay: false }} anchor={null} options={options} onCreated={() => {}} onClose={() => {}}
  />;
  await act(async () => root.render(view("2026-10-27T14:00:00+09:00", "2026-10-27T15:00:00+09:00")));
  const title = browser.document.querySelector('input[aria-label="일정 제목"]');
  assert.ok(title instanceof browser.HTMLInputElement);
  const setter = Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(title, "합주");
    title.dispatchEvent(new browser.Event("input", { bubbles: true }));
  });
  await act(async () => root.render(view("2026-10-28T10:00:00+09:00", "2026-10-28T11:30:00+09:00")));
  const times = [...browser.document.querySelectorAll('[role="dialog"] input[type="datetime-local"]')]
    .map((input) => (input as unknown as { value: string }).value);
  assert.deepEqual(times, ["2026-10-28T10:00", "2026-10-28T11:30"], "the form moves with the header");
  assert.match(browser.document.querySelector('[role="dialog"]')?.textContent ?? "", /10월 28일/u);
  assert.equal((browser.document.querySelector('input[aria-label="일정 제목"]') as unknown as { value: string } | null)?.value, "합주");
});

test("calendar quick create closes with Escape and on an outside click while empty", async (context) => {
  let closes = 0;
  await render(context, <CalendarQuickCreate
    selection={{ startStr: "2026-10-27T14:00:00+09:00", endStr: "2026-10-27T15:00:00+09:00", allDay: false }}
    anchor={{ x: 200, y: 200 }}
    options={{ canCreateEvent: false, canCreateLesson: true, studentId: "student", spaceLabel: "학생" }}
    onCreated={() => {}}
    onClose={() => { closes += 1; }}
  />);
  assert.equal(browser.document.querySelector('[role="radiogroup"]'), null, "a single choice needs no switch");
  assert.match(browser.document.querySelector('[role="dialog"]')?.textContent ?? "", /14:00–15:00/u);
  await act(async () => {
    browser.document.querySelector('[role="dialog"]')?.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  assert.equal(closes, 1);
  await act(async () => {
    browser.document.body.dispatchEvent(new browser.PointerEvent("pointerdown", { bubbles: true }));
  });
  assert.equal(closes, 2);
});

test("calendar quick create in 전체 학생 requires a student before a note or lesson", async (context) => {
  const lessonRequests: string[] = [];
  const created: UnifiedItem[] = [];
  const noteTargets: string[] = [];
  saveLesson = async (studentId) => {
    lessonRequests.push(studentId);
    return { success: true, lesson: { id: "lesson-q", scheduledAt: "2026-10-27T01:00:00.000Z" } };
  };
  context.after(() => { saveLesson = async () => ({}); });
  await render(context, <CalendarQuickCreate
    selection={{ startStr: "2026-10-27T10:00:00+09:00", endStr: "2026-10-27T11:00:00+09:00", allDay: false }}
    anchor={null}
    options={{
      buildNoteHref: (date, _title, studentId) => { noteTargets.push(studentId); return `/notes/new?date=${date}`; },
      canCreateEvent: false, canCreateLesson: true, studentId: "", spaceLabel: "전체 학생",
      studentChoices: [{ id: "student-1", label: "민지" }, { id: "student-2", label: "준호" }],
    }}
    onCreated={(item) => created.push(item)}
    onClose={() => undefined}
  />);
  const select = browser.document.querySelector('[role="dialog"] select');
  assert.ok(select instanceof browser.HTMLSelectElement);
  assert.equal(browser.document.activeElement, select, "학생 선택이 먼저 초점을 받는다");
  await press("레슨");
  const form = select.form;
  assert.ok(form);
  await act(async () => {
    form.dispatchEvent(new browser.Event("submit", { bubbles: true, cancelable: true }));
  });
  await settle();
  assert.equal(browser.document.querySelector('[role="dialog"] [role="alert"]')?.textContent, "학생을 골라 주세요.");
  assert.deepEqual(lessonRequests, []);
  await act(async () => {
    select.value = "student-1";
    select.dispatchEvent(new browser.Event("change", { bubbles: true }));
  });
  await act(async () => {
    form.dispatchEvent(new browser.Event("submit", { bubbles: true, cancelable: true }));
  });
  await settle();
  assert.deepEqual(lessonRequests, ["student-1"]);
  assert.deepEqual(created.map((item) => [item.id, item.space.studentId, item.space.label]), [["lesson-q", "student-1", "민지"]]);
  assert.deepEqual(noteTargets, []);
});
