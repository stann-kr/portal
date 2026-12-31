import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { GUIDE_TRACKS } from "@/lib/guide-tracks";
import { playbackRate } from "../rhythm/usePracticeTracks";
import {
  sampleMix,
  MIXER_TOTAL_BEATS,
  MIX_PAIRS,
  createInitialMixerState,
  evaluateMixRun,
  isChannelEqAtTwelve,
  isLowOverlapping,
  sampleDemoState,
} from "./logic";
import { bandFilters } from "./MixerAudioEngine";
import { bands, eqValueToDb, formatEqLabel, parseMixerModel, type Band } from "./eq";

test("EQ 변환·저음 겹침 판정·12시 복귀 확인", () => {
  const low = bands.djm[2];
  assert.equal(eqValueToDb(0.5, low), 0);
  assert.equal(eqValueToDb(0, low), -26);
  assert.equal(eqValueToDb(1, low), 6);
  assert.equal(formatEqLabel(0.5, low), "12시");
  assert.equal(formatEqLabel(0, low), "-26 dB");
  assert.equal(formatEqLabel(0, bands.xone[3]), "−∞ dB");

  const bothUp = createInitialMixerState("fader");
  bothUp.b.fader = 0.8;
  assert.equal(isLowOverlapping(bothUp), true);

  const bCut = createInitialMixerState("eq-swap");
  bCut.b.fader = 0.8;
  assert.equal(isLowOverlapping(bCut), false);

  assert.equal(isChannelEqAtTwelve(bothUp.a.eq, "xone"), true);
  assert.equal(isChannelEqAtTwelve({ ...bothUp.a.eq, low: 0 }, "djm"), false);
  assert.equal(isChannelEqAtTwelve({ ...bothUp.a.eq, lowMid: 0 }, "xone"), false);
});

test("시범 보기 저음 교체 경로는 겹침 없이 끝나고 A EQ를 12시로 돌려놓는다", () => {
  for (const model of ["xone", "v10", "djm", "isolator"] as const) {
    const demo = (beat: number) => sampleDemoState("eq-swap", beat, model);
    const trace = Array.from({ length: MIXER_TOTAL_BEATS }, (_, i) => sampleMix(i, demo(i)));
    const final = demo(MIXER_TOTAL_BEATS);
    const result = evaluateMixRun("eq-swap", trace, final, model);
    assert.equal(result.transitionCompleted, true);
    assert.equal(result.cleanBassSwap, true);
    assert.ok(result.overlapBeats <= 2);
    assert.equal(isChannelEqAtTwelve(final.a.eq, model), true);
    assert.equal(result.lowMidAdvice, undefined);
    if (bands[model].length === 4) {
      assert.equal(trace[0].lowB, 0);
      assert.equal(trace[32].lowB, 0.5);
      assert.equal(trace[32].lowA, 0);
      assert.ok(trace[32].lowMidB < trace[38].lowMidB);
      assert.ok(trace[32].lowMidA > trace[38].lowMidA);
    }
  }
});

test("아래 중역이 겹치면 조언만 하고 저음이 세 박 겹치면 미통과", () => {
  const demo = (beat: number) => sampleDemoState("eq-swap", beat, "xone");
  const trace = Array.from({ length: MIXER_TOTAL_BEATS }, (_, i) => {
    const state = demo(i);
    state.a.eq.lowMid = state.b.eq.lowMid = 0.5;
    return sampleMix(i, state);
  });
  const result = evaluateMixRun("eq-swap", trace, demo(64), "xone");
  assert.equal(result.cleanBassSwap, true);
  assert.match(result.lowMidAdvice ?? "", /LO MID/);
  assert.equal(evaluateMixRun("eq-swap", trace, demo(64), "djm").lowMidAdvice, undefined);
  for (let i = 20; i < 23; i++) {
    const state = demo(i);
    state.b.eq.low = 0.5;
    trace[i] = sampleMix(i, state);
  }
  assert.equal(evaluateMixRun("eq-swap", trace, demo(64), "xone").cleanBassSwap, false);
});

test("믹서 선택은 저장한 기종과 모드를 유지하고 없거나 잘못된 값은 Xone:96", () => {
  for (const raw of [null, "", "Xone:92", "other", "xone"]) assert.equal(parseMixerModel(raw), "xone");
  for (const raw of ["v10", "djm", "isolator"]) assert.equal(parseMixerModel(raw), raw);
});

// Web Audio의 셸프(S=1), 피킹, 통과 필터의 진폭 제곱을 곱해 각 주파수 응답을 계산한다.
function response(band: Band, value: number, hz: number, rate: number) {
  const power = bandFilters(band, value, rate).reduce((total, { type, gain, frequency, Q }) => {
    if (frequency === 0 || frequency === rate / 2) return total;
    const a = 10 ** (gain / 40);
    const r = Math.tan(Math.PI * hz / rate) / Math.tan(Math.PI * frequency / rate);
    const d = (1 - r ** 2) ** 2;
    if (type === "peaking") return total * (d + (a * r / Q) ** 2) / (d + (r / (a * Q)) ** 2);
    if (type === "lowpass" || type === "highpass") {
      return total * (type === "lowpass" ? 1 : r ** 4) / (d + (r / 10 ** (Q / 20)) ** 2);
    }
    const x = type === "lowshelf" ? r ** 4 : r ** -4;
    return total * a ** 2 * (a ** 2 + x) / (1 + a ** 2 * x);
  }, 1);
  return 10 * Math.log10(power);
}

test("12시 응답은 평탄하고 4밴드 끝값과 DJM 3밴드 공개 측정점을 만족한다", () => {
  assert.deepEqual(bands.xone.map(b => b.hz), [3000, 1100, 350, 180]);
  assert.deepEqual(bands.v10.map(b => b.hz), [2000, 1200, 400, 200]);
  for (const rate of [44100, 48000, 96000]) {
    for (const model of ["xone", "v10", "djm", "isolator"] as const) {
      for (let hz = 20; hz <= 20000; hz *= 1.1) {
        assert.ok(Math.abs(bands[model].reduce((sum, band) => sum + response(band, 0.5, hz, rate), 0)) < 1e-8);
      }
      for (const band of bands[model]) {
        const edge = band.key === "hi" || band.key === "low";
        const min = model === "isolator" || (model !== "djm" && edge) ? -Infinity : model === "xone" ? -27 : -26;
        const max = model === "xone" && !edge ? 10 : 6;
        assert.equal(eqValueToDb(0, band), min);
        assert.equal(eqValueToDb(1, band), max);
        assert.equal(eqValueToDb(0.5, band), 0);
        if (min === -Infinity) {
          const hz = band.key === "low" ? 70 : band.key === "hi" ? 13000 : 1000;
          assert.ok(response(band, 0, hz, rate) < -80);
        }
        if (!edge || model === "djm") {
          const points = !edge ? [band.hz] : band.key === "low" ? [20, 70] : [13000, 20000];
          for (const hz of points) for (const [value, db] of [[0, min], [1, max]]) {
            if (Number.isFinite(db)) assert.ok(Math.abs(response(band, value, hz, rate) - db) <= 1.5, String(hz));
          }
        }
      }
    }
  }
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
