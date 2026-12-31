import assert from "node:assert/strict";
import { after, before, test, type TestContext } from "node:test";
import { Window } from "happy-dom";
import React, { act, useRef, useState } from "react";
import type { MentionCandidate, PickedMention } from "@/lib/mentions";

/**
 * 댓글 입력의 @ 부르기(캔버스 Mentions1213 ①) 키보드 조작: ↑↓로 고르고 Enter·Tab으로 넣고, Esc는 목록만 닫고,
 * 한글 조합 중 Enter는 넣지 않으며, 누르면 넣는다. 입력에는 "@이름 "이 들어가고 고른 사람의 id를 기억한다.
 */
let createRoot: typeof import("react-dom/client").createRoot;
let useCommentMentionInput: typeof import("@/components/community/useCommentMentionInput").useCommentMentionInput;
let MentionCandidatesProvider: typeof import("@/components/community/MentionCandidates").MentionCandidatesProvider;
let browser: Window;
const previousGlobals = new Map<string, PropertyDescriptor | undefined>();

before(async () => {
  browser = new Window({ url: "https://portal.test/community/post-1" });
  const bindings = {
    window: browser,
    self: browser,
    document: browser.document,
    navigator: browser.navigator,
    HTMLElement: browser.HTMLElement,
    HTMLInputElement: browser.HTMLInputElement,
    Node: browser.Node,
    Element: browser.Element,
    Event: browser.Event,
    KeyboardEvent: browser.KeyboardEvent,
    MouseEvent: browser.MouseEvent,
    FocusEvent: browser.FocusEvent,
    MutationObserver: browser.MutationObserver,
    getComputedStyle: browser.getComputedStyle.bind(browser),
    requestAnimationFrame: browser.requestAnimationFrame.bind(browser),
    cancelAnimationFrame: browser.cancelAnimationFrame.bind(browser),
    BroadcastChannel: undefined,
    IS_REACT_ACT_ENVIRONMENT: true,
    React,
  };
  for (const [name, value] of Object.entries(bindings)) {
    previousGlobals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  ({ createRoot } = await import("react-dom/client"));
  ({ useCommentMentionInput } = await import("@/components/community/useCommentMentionInput"));
  ({ MentionCandidatesProvider } = await import("@/components/community/MentionCandidates"));
});

after(() => {
  browser.close();
  for (const [name, descriptor] of previousGlobals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

const candidates: MentionCandidate[] = [
  { id: "s-kim", name: "김학생", role: "student" },
  { id: "s-minji", name: "김민지", role: "student", community: true },
  { id: "admin", name: "Stann", role: "admin" },
];

let lastMentions: PickedMention[] = [];

function Field() {
  const ref = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");
  const [mentions, setMentions] = useState<PickedMention[]>([]);
  const mention = useCommentMentionInput({
    fieldRef: ref,
    value,
    mentions,
    onChange: (text, next) => {
      setValue(text);
      setMentions(next);
      lastMentions = next;
    },
  });
  return (
    <form onSubmit={(event) => event.preventDefault()}>
      <div className="relative">
        <input
          ref={ref}
          aria-label="댓글"
          value={value}
          onChange={(event) => { setValue(event.target.value); mention.sync(event.target.value); }}
          onSelect={() => mention.sync()}
          onKeyDown={(event) => { mention.handleKeyDown(event); }}
          {...mention.fieldProps}
        />
        {mention.list()}
      </div>
    </form>
  );
}

type FieldElement = InstanceType<Window["HTMLInputElement"]>;
type ContainerElement = ReturnType<Window["document"]["createElement"]>;

async function render(context: TestContext) {
  const container = browser.document.createElement("div");
  browser.document.body.append(container);
  const root = createRoot(container as unknown as Element);
  context.after(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  lastMentions = [];
  await act(async () => root.render(
    <MentionCandidatesProvider candidates={candidates}>
      <Field />
    </MentionCandidatesProvider>,
  ));
  const input = container.querySelector("input");
  assert.ok(input instanceof browser.HTMLInputElement);
  const setAudience = (audience: "ALL" | "ENROLLED") => act(async () => root.render(
    <MentionCandidatesProvider candidates={candidates} audience={audience}><Field /></MentionCandidatesProvider>,
  ));
  return { container, input, setAudience };
}

async function type(input: FieldElement, value: string) {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, "value")!.set!;
    setter.call(input, value);
    input.setSelectionRange(value.length, value.length);
    input.dispatchEvent(new browser.Event("input", { bubbles: true }));
  });
}

async function key(input: FieldElement, keyName: string, init: { isComposing?: boolean } = {}) {
  const event = new browser.KeyboardEvent("keydown", { key: keyName, bubbles: true, cancelable: true, ...init });
  await act(async () => { input.dispatchEvent(event); });
  return event;
}

async function flushFrame() {
  await act(async () => { await new Promise((resolve) => browser.requestAnimationFrame(() => resolve(undefined))); });
}

function options(container: ContainerElement) {
  return [...container.querySelectorAll('[role="option"]')].map((option) => [option.textContent, option.getAttribute("aria-selected")]);
}

test("@ 다음 글자로 거른 목록을 ↑↓로 고르고 Enter로 '@이름 '을 넣는다, 조합 중 Enter는 넣지 않는다", async (context) => {
  const { container, input, setAudience } = await render(context);
  await type(input, "좋아요 @김");
  await setAudience("ENROLLED");
  assert.deepEqual(options(container), [["김김학생", "true"]]);
  await setAudience("ALL");
  assert.deepEqual(options(container), [["김김학생", "true"], ["김김민지", "false"]]);
  assert.equal(input.getAttribute("aria-expanded"), "true");

  await key(input, "ArrowDown");
  assert.deepEqual(options(container).map((row) => row[1]), ["false", "true"]);
  await key(input, "ArrowDown");
  assert.deepEqual(options(container).map((row) => row[1]), ["true", "false"], "끝에서 처음으로 돈다");
  await key(input, "ArrowUp");

  // 한글 조합 중 Enter는 입력기 몫이다: 넣지 않고 기본 동작도 막지 않는다.
  const composing = await key(input, "Enter", { isComposing: true });
  assert.equal(composing.defaultPrevented, false);
  assert.equal(input.value, "좋아요 @김");
  assert.equal(options(container).length, 2, "목록은 그대로");

  const enter = await key(input, "Enter");
  assert.equal(enter.defaultPrevented, true, "form을 제출하지 않는다");
  await flushFrame();
  assert.equal(input.value, "좋아요 @김민지 ");
  assert.deepEqual(lastMentions, [{ id: "s-minji", name: "김민지" }]);
  assert.equal(options(container).length, 0, "넣으면 닫힌다");
  assert.equal(input.selectionStart, "좋아요 @김민지 ".length, "커서는 넣은 이름 뒤 빈칸 다음");
});

test("Tab으로도 넣고, Esc는 목록만 닫고 글자는 남기며, 다시 치면 다시 연다, 누르면 넣는다", async (context) => {
  const { container, input } = await render(context);
  await type(input, "@st");
  assert.deepEqual(options(container), [["SStann", "true"]]);
  const tab = await key(input, "Tab");
  assert.equal(tab.defaultPrevented, true);
  assert.equal(input.value, "@Stann ");

  await type(input, "@Stann @김");
  const escape = await key(input, "Escape");
  assert.equal(escape.defaultPrevented, true);
  assert.equal(options(container).length, 0);
  assert.equal(input.value, "@Stann @김", "Esc는 목록만 닫는다");
  const plainEnter = await key(input, "Enter");
  assert.equal(plainEnter.defaultPrevented, false, "닫힌 뒤 Enter는 원래대로(제출)");

  await type(input, "@Stann @김학");
  assert.deepEqual(options(container), [["김김학생", "true"]], "거르기가 바뀌면 다시 연다");
  const option = container.querySelector('[role="option"]')!;
  await act(async () => { option.dispatchEvent(new browser.MouseEvent("click", { bubbles: true })); });
  assert.equal(input.value, "@Stann @김학생 ");
  assert.deepEqual(lastMentions.map((mention) => mention.id), ["admin", "s-kim"]);

  // 맞는 사람이 없으면 목록을 띄우지 않는다(이메일 같은 일반 @).
  await type(input, "@Stann @김학생 메일 a@b.com @최");
  assert.equal(options(container).length, 0);
});
