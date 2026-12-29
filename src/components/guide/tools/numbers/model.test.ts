import assert from "node:assert/strict";
import test from "node:test";
import { calcLoopRepeats, calcNioshMinutes, calcTempoRange, evaluateSoundExposure } from "./model";

test("템포 범위: 128 BPM 기준 ±6·10·16%와 WIDE의 조절 폭과 이동 폭", () => {
  const r6 = calcTempoRange(128, "6");
  assert.equal(r6.stepPercent, 0.02);
  assert.equal(r6.stepBpm, 0.026);
  assert.equal(r6.minBpm, 120.3);
  assert.equal(r6.maxBpm, 135.7);

  assert.equal(calcTempoRange(128, "10").stepPercent, 0.05);
  assert.equal(calcTempoRange(128, "16").stepPercent, 0.05);
  assert.equal(calcTempoRange(128, "16").maxBpm, 148.5);

  const wide = calcTempoRange(128, "WIDE");
  assert.equal(wide.stepPercent, 0.5);
  assert.equal(wide.minBpm, 0);
});

test("루프 길이: 4·8·16박 루프의 추가 마디별 반복 횟수", () => {
  assert.equal(calcLoopRepeats(8, 8).repeats, 4);
  assert.equal(calcLoopRepeats(16, 8).repeats, 8);
  assert.equal(calcLoopRepeats(16, 16).repeats, 4);
  assert.equal(calcLoopRepeats(16, 4).repeats, 16);
});

test("소리 크기와 시간: 85 dBA 8시간, 3 dB 커질 때마다 절반", () => {
  assert.equal(calcNioshMinutes(85), 480);
  assert.equal(calcNioshMinutes(88), 240);
  assert.equal(calcNioshMinutes(94), 60);
  assert.equal(calcNioshMinutes(97), 30);
  assert.equal(calcNioshMinutes(100), 15);
  assert.equal(evaluateSoundExposure(85).formatted, "8시간");
  assert.equal(evaluateSoundExposure(97).formatted, "30분");
});
