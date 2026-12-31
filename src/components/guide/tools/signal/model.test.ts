import assert from "node:assert/strict";
import test from "node:test";
import {
  createFaultState,
  DEFAULT_SIGNAL_STATE,
  evaluateSignal,
  isFaultSolved,
  isHeadphoneOnlyCue,
  SIGNAL_FAULTS,
} from "./model";

test("신호 흐름: 기본 상태는 채널·헤드폰·마스터·부스까지 모두 통과", () => {
  const result = evaluateSignal(DEFAULT_SIGNAL_STATE, "xone");
  assert.equal(result.channelMeter > 0, true);
  assert.equal(result.headphoneOut > 0, true);
  assert.equal(result.masterOut > 0, true);
  assert.equal(result.boothOut > 0, true);
});

test("신호 흐름: 페이더를 0으로 내려도 CUE가 켜져 있으면 헤드폰으로만 들림", () => {
  const state = { ...DEFAULT_SIGNAL_STATE, channelFader: 0, cueOn: true, headphoneMix: 0 };
  const result = evaluateSignal(state, "xone");
  assert.equal(result.channelMeter > 0, true);
  assert.equal(result.masterOut, 0);
  assert.equal(result.headphoneOut > 0, true);
  assert.equal(isHeadphoneOnlyCue(state, "xone"), true);
  const cut = { ...state, eq: { ...state.eq, lowMid: 0 } };
  const before = evaluateSignal(cut, "xone");
  const after = evaluateSignal({ ...cut, postEq: true, filter: "1" }, "xone");
  assert.equal(before.channelMeter, after.channelMeter);
  assert.equal(before.headphoneOut, result.headphoneOut);
  assert.ok(after.headphoneOut < before.headphoneOut);
});

test("신호 흐름: 입력 불일치·TRIM 0·EQ 전체 컷은 채널 미터 앞에서 막힘", () => {
  assert.equal(evaluateSignal({ ...DEFAULT_SIGNAL_STATE, inputSource: "PHONO" }, "djm").channelMeter, 0);
  assert.equal(evaluateSignal({ ...DEFAULT_SIGNAL_STATE, trim: 0 }, "djm").channelMeter, 0);
  const cut = { ...DEFAULT_SIGNAL_STATE, eq: { hi: 0, mid: 0, lowMid: 0, low: 0 } };
  assert.equal(evaluateSignal(cut, "isolator").channelMeter, 0);
  assert.ok(evaluateSignal(cut, "djm").channelMeter > 0);
});

test("고장 찾기: 모든 고장은 초기 상태에서 미해결이고 원인을 고치면 해결", () => {
  assert.ok(SIGNAL_FAULTS.length >= 4);
  for (const model of ["xone", "v10", "djm", "isolator"] as const) for (const fault of SIGNAL_FAULTS) {
    assert.equal(isFaultSolved(fault, createFaultState(fault), model), false, fault.id);
    assert.equal(isFaultSolved(fault, DEFAULT_SIGNAL_STATE, model), true, fault.id);
  }
});
