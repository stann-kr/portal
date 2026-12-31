import assert from "node:assert/strict";
import test from "node:test";
import { calcSetDuration, EXAMPLE_TRACKS, evaluateSet, reorderTracks, type SetTrack } from "./model";

test("셋 길이 계산: 곡당 5분, 전환 1분 겹침으로 7곡은 29분", () => {
  assert.equal(calcSetDuration(0), 0);
  assert.equal(calcSetDuration(1), 5);
  assert.equal(calcSetDuration(6), 25);
  assert.equal(calcSetDuration(7), 29);
  assert.equal(calcSetDuration(8), 33);
});

test("순서 이동: 지정 위치로 트랙을 옮기고 원본을 바꾸지 않음", () => {
  const list = ["a", "b", "c", "d"];
  assert.deepEqual(reorderTracks(list, 0, 2), ["b", "c", "a", "d"]);
  assert.deepEqual(reorderTracks(list, 3, 1), ["a", "d", "b", "c"]);
  assert.deepEqual(list, ["a", "b", "c", "d"]);
});

test("정점 셋 평가: 가장 센 곡이 가운데보다 뒤에 있을 때 통과", () => {
  const earlyPeak: SetTrack[] = [EXAMPLE_TRACKS[0], EXAMPLE_TRACKS[6], EXAMPLE_TRACKS[2], EXAMPLE_TRACKS[3], EXAMPLE_TRACKS[4]];
  assert.equal(evaluateSet(earlyPeak, "peak").peakAfterMidpoint, false);

  const latePeak = reorderTracks(earlyPeak, 1, 3);
  const result = evaluateSet(latePeak, "peak");
  assert.equal(result.peakAfterMidpoint, true);
  assert.equal(result.firstPeakIndex, 3);
});

test("오프닝 셋 평가: 에너지 5 곡이 있거나 마지막이 높으면 아껴 두라고 안내", () => {
  const calmSet: SetTrack[] = [EXAMPLE_TRACKS[0], EXAMPLE_TRACKS[1], EXAMPLE_TRACKS[2], EXAMPLE_TRACKS[3]];
  assert.match(evaluateSet(calmSet, "opening").advice, /남겨 둔 오프닝/);

  const tooHot: SetTrack[] = [...calmSet, EXAMPLE_TRACKS[6]];
  assert.match(evaluateSet(tooHot, "opening").advice, /아껴 두고/);
});

test("키가 없는 내 곡 양옆은 평가에서 빼고 다음 전환은 제자리에 둔다", () => {
  const [a, b, c] = EXAMPLE_TRACKS;
  const custom = { ...a, isExample: false, key: null, bpm: null };
  const result = evaluateSet([a, custom, b, c], "peak");
  assert.equal(result.comparablePairs, 1);
  assert.deepEqual(result.transitions.map((pair) => pair?.fromKey), [undefined, undefined, b.key]);
  assert.equal(result.harmonicMatches, 1);
});

test("학생 시선에서는 화살표로 순서를 바꾸고 곡을 더해도 이전 셋을 읽거나 덮어쓰지 않는다", async (t) => {
  const { Window } = await import("happy-dom");
  const { createElement, act } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { SET_STORAGE_KEY } = await import("./model");
  const css = require.extensions[".css"];
  require.extensions[".css"] = () => {};
  t.after(() => {
    if (css) require.extensions[".css"] = css;
    else delete require.extensions[".css"];
  });
  const { SetTool } = await import("./SetTool");
  const browser = new Window({ url: "https://portal.test/guide" });
  const previous = {
    window: globalThis.window, document: globalThis.document,
    IS_REACT_ACT_ENVIRONMENT: Reflect.get(globalThis, "IS_REACT_ACT_ENVIRONMENT"),
  };
  Object.assign(globalThis, { window: browser, document: browser.document, IS_REACT_ACT_ENVIRONMENT: true });
  const root = createRoot(document.body);
  t.after(async () => {
    await act(() => root.unmount());
    Object.assign(globalThis, previous);
    await browser.happyDOM.close();
  });

  const saved = JSON.stringify({ role: "opening", tracks: [EXAMPLE_TRACKS[8]] });
  window.localStorage.setItem(SET_STORAGE_KEY, saved);
  // GuideReader는 보기 전용일 때 actorId를 주지 않아 Host의 storageKey가 비어 있다.
  await act(() => root.render(createElement(SetTool, {})));
  const first = () => document.querySelector("ol li")?.textContent;
  assert.ok(first()?.includes(EXAMPLE_TRACKS[0].title));
  const move = document.querySelector<HTMLButtonElement>('button[aria-label$="아래로 옮기기"]');
  assert.ok(move);
  await act(() => move.click());
  assert.ok(first()?.includes(EXAMPLE_TRACKS[3].title));
  const add = Array.from(document.querySelectorAll("button")).find((node) => node.textContent?.includes(EXAMPLE_TRACKS[1].title));
  assert.ok(add);
  await act(() => add.click());
  assert.equal(document.querySelectorAll("ol li").length, 6);
  assert.match(document.body.textContent ?? "", /25분/);
  assert.equal(window.localStorage.getItem(SET_STORAGE_KEY), saved);
});
