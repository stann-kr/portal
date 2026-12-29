import assert from "node:assert/strict";
import test from "node:test";
import {
  TOTAL_TRACK_BARS,
  TRACK_SECTIONS,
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

test("트랙 구조와 프레이즈 세는 법: 224마디 합계·0부터 8까지·오차 판정", () => {
  const total = TRACK_SECTIONS.reduce((sum, section) => sum + section.bars, 0);
  assert.equal(total, TOTAL_TRACK_BARS);
  assert.deepEqual(TRACK_SECTIONS.map((s) => s.startBar), [1, 33, 97, 129, 193]);

  assert.equal(formatPhraseCount(0).main, "쿵");
  assert.equal(formatPhraseCount(1).main, "2");
  assert.equal(formatPhraseCount(4).main, "1");
  assert.equal(formatPhraseCount(28).main, "7");
  assert.equal(formatPhraseCount(32).main, "8");
  assert.equal(formatPhraseCount(32).isChangeBeat, true);

  assert.equal(evaluatePhraseHit(32).hit, true);
  assert.equal(evaluatePhraseHit(31.5).hit, true);
  assert.equal(evaluatePhraseHit(29.5).hit, false);
  assert.equal(evaluatePhraseHit(34).roundedDiff, 2);
});
