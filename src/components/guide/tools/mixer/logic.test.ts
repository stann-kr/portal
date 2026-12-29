import assert from "node:assert/strict";
import test from "node:test";
import {
  EQ_TWELVE,
  MIXER_TOTAL_BEATS,
  createInitialMixerState,
  eqValueToDb,
  evaluateMixRun,
  formatEqLabel,
  isChannelEqAtTwelve,
  isLowOverlapping,
  sampleDemoState,
  type TraceSample,
} from "./logic";

test("EQ 변환·저음 겹침 판정·12시 복귀 확인", () => {
  assert.equal(eqValueToDb(EQ_TWELVE), 0);
  assert.equal(eqValueToDb(0), -36);
  assert.equal(eqValueToDb(1), 6);
  assert.equal(formatEqLabel(EQ_TWELVE), "12시");
  assert.equal(formatEqLabel(0), "최소");

  const bothUp = createInitialMixerState("fader");
  bothUp.b.fader = 0.8;
  assert.equal(isLowOverlapping(bothUp), true);

  const bCut = createInitialMixerState("eq-swap");
  bCut.b.fader = 0.8;
  assert.equal(isLowOverlapping(bCut), false);

  assert.equal(isChannelEqAtTwelve(bothUp.a.eq), true);
  assert.equal(isChannelEqAtTwelve({ hi: EQ_TWELVE, mid: EQ_TWELVE, low: 0 }), false);
});

test("시범 보기 저음 교체 경로는 겹침 없이 끝나고 A EQ를 12시로 돌려놓는다", () => {
  const trace: TraceSample[] = [];
  for (let beat = 0; beat < MIXER_TOTAL_BEATS; beat += 1) {
    const state = sampleDemoState("eq-swap", beat);
    trace.push({
      beat,
      faderA: state.a.fader,
      faderB: state.b.fader,
      lowA: state.a.eq.low,
      lowB: state.b.eq.low,
      lowOverlap: isLowOverlapping(state),
    });
  }
  const finalState = sampleDemoState("eq-swap", MIXER_TOTAL_BEATS);
  const result = evaluateMixRun("eq-swap", trace, finalState);

  assert.equal(result.transitionCompleted, true);
  assert.equal(result.cleanBassSwap, true);
  assert.equal(result.overlapBeats <= 2, true);
  assert.equal(isChannelEqAtTwelve(finalState.a.eq), true);
});
