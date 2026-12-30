import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { GUIDE_TRACKS } from "@/lib/guide-tracks";
import {
  PHRASE_TARGET_BEAT,
  PHRASE_TOTAL_BEATS,
  clampBpm,
  createDefaultMutes,
  createDefaultPattern,
  evaluatePhraseHit,
  formatPhraseCount,
  isClapOnTwoFour,
  isKickOnlyActive,
  togglePatternStep,
} from "./logic";

test("드럼 패턴: 기본 16칸·토글·킥 단독·클랩 2·4박 판별", () => {
  const pattern = createDefaultPattern();
  const mutes = createDefaultMutes();

  assert.deepEqual(
    pattern.kick.map((on, index) => (on ? index + 1 : null)).filter(Boolean),
    [1, 5, 9, 13],
  );
  assert.deepEqual(
    pattern.clap.map((on, index) => (on ? index + 1 : null)).filter(Boolean),
    [5, 13],
  );
  assert.equal(isKickOnlyActive(pattern, mutes), false);
  assert.equal(isKickOnlyActive(pattern, { kick: false, clap: true, openHat: true, closedHat: true }), true);
  assert.equal(isClapOnTwoFour(pattern, mutes), true);

  const toggled = togglePatternStep(pattern, "clap", 4);
  assert.equal(isClapOnTwoFour(toggled, mutes), false);
  assert.equal(clampBpm(100), 120);
  assert.equal(clampBpm(155), 140);
});

test("실제 곡의 문제는 앞 8마디와 뒤 2마디가 있고 16박 평균으로 확인되는 변화만 낸다", () => {
  assert.equal(GUIDE_TRACKS.length, 6);
  for (const track of GUIDE_TRACKS) {
    const wave = readFileSync(`public/guide-tracks/${track.slug}.wave`);
    assert.equal(wave.length, track.beats * 16 * 3);
    assert.ok(track.sections.length);
    let last = 0;
    for (const { start, end, change } of track.sections) {
      const where = `${track.slug} · ${start}박`;
      assert.ok(start >= last && start < end && end <= track.beats, where);
      assert.equal(start % 16, 0, where);
      assert.ok(start >= PHRASE_TARGET_BEAT && start - PHRASE_TARGET_BEAT + PHRASE_TOTAL_BEATS <= end, where);
      last = end;

      const low = change.startsWith("킥");
      const mean = (beat: number) => {
        let sum = 0;
        for (let i = 0; i < 256; i++) sum += wave[(beat * 16 + i) * 3 + (low ? 0 : 2)]!;
        return sum / 256;
      };
      const delta = mean(start) - mean(start - 16);
      assert.ok((change.endsWith("빠집니다") ? -delta : delta) >= (low ? 95 : 25), where);
    }
  }
});

test("프레이즈 세는 법은 달라도 바뀌는 박과 판정 폭은 같다", () => {
  const positions = [0, 1, 4, 28, 29, 30, 31, 32, 36, 64];
  assert.deepEqual(positions.map((pos) => formatPhraseCount(pos).main),
    ["1", "2", "2", "8", "2", "3", "4", "1", "2", "1"]);
  assert.deepEqual(positions.map((pos) => formatPhraseCount(pos, "zero").main),
    ["쿵", "2", "1", "7", "2", "3", "4", "8", "1", "8"]);
  for (const mode of ["one", "zero"] as const) {
    assert.deepEqual(positions.filter((pos) => formatPhraseCount(pos, mode).isChangeBeat), [32, 64]);
    assert.equal(evaluatePhraseHit(32, mode).hit, true);
    assert.equal(evaluatePhraseHit(31.5, mode).hit, true);
    assert.equal(evaluatePhraseHit(29.5, mode).hit, false);
    assert.equal(evaluatePhraseHit(34, mode).roundedDiff, 2);
    assert.equal(evaluatePhraseHit(31.25, mode).hit, true);
    assert.equal(evaluatePhraseHit(32.75, mode).hit, true);
    assert.equal(evaluatePhraseHit(32.76, mode).hit, false);
  }
});
