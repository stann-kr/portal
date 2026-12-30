import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { GUIDE_TRACKS } from "@/lib/guide-tracks";
import { playbackRate } from "../rhythm/usePracticeTracks";
import {
  EQ_TWELVE,
  MIXER_TOTAL_BEATS,
  MIX_PAIRS,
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

test("믹스 짝은 매 박 앞에 저음이 있고 B를 A에 맞추면 16마디가 함께 끝난다", () => {
  assert.ok(MIX_PAIRS.length > 1);
  for (const [a, b] of MIX_PAIRS) {
    assert.notEqual(a.track, b.track);
    assert.equal(playbackRate(a, a), 1);
    const matched = GUIDE_TRACKS[b.track]!.bpm * playbackRate(a, b);
    assert.ok(Math.abs(matched - GUIDE_TRACKS[a.track]!.bpm) < 1e-8);
    for (const { track, start, end } of [a, b]) {
      const song = GUIDE_TRACKS[track]!;
      assert.equal(start % 32, 0);
      assert.ok(start >= 0 && end <= song.beats);
      assert.equal(end - start, 64);
      const wave = readFileSync(`public/guide-tracks/${song.slug}.wave`);
      for (let beat = start; beat < end; beat++) {
        const attack = Array.from({ length: 5 }, (_, i) => wave[(beat * 16 + i) * 3]!);
        assert.ok(Math.max(...attack) >= 200, `${song.slug} · ${beat}박`);
      }
    }
  }
});
