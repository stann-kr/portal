import assert from "node:assert/strict";
import { before, test } from "node:test";

let focus: typeof import("@/lib/free-submission-focus");

before(async () => {
  Object.defineProperty(globalThis, "window", { configurable: true, value: Object.assign(new EventTarget(), { Event }) });
  focus = await import("@/lib/free-submission-focus");
});

test("자유 제출 초점 요청은 칸에 초점을 둔 쪽이 지울 때까지 남는다(개발 모드 effect 두 번 실행 대비)", () => {
  const calls: string[] = [];
  focus.requestFreeSubmissionFocus();
  // 첫 마운트: 요청을 보고 시도를 예약했다가 정리(취소)된다.
  focus.onFreeSubmissionFocusRequest(() => calls.push("first"))();
  // 두 번째 마운트도 같은 요청을 본다.
  const unsubscribe = focus.onFreeSubmissionFocusRequest(() => calls.push("second"));
  assert.deepEqual(calls, ["first", "second"]);
  focus.clearFreeSubmissionFocusRequest();
  assert.equal(focus.hasFreeSubmissionFocusRequest(), false);
  // 이미 보이는 과제 보기는 이후 요청을 이벤트로 받는다.
  focus.requestFreeSubmissionFocus();
  assert.deepEqual(calls, ["first", "second", "second"]);
  unsubscribe();
  focus.clearFreeSubmissionFocusRequest();
});
