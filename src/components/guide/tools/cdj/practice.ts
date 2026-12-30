import type { PracticeResult } from "../types";
import { atCue, hotCues, inBreak, trackOf, type Action, type Deck } from "./deck";

export const levels = [
  { id: "basic", title: "기본" },
  { id: "loop", title: "루프" },
  { id: "hotcue", title: "핫큐" },
  { id: "advanced", title: "응용" },
] as const;
export type Level = typeof levels[number]["id"];

export const missions = [
  { level: "basic", id: "cue-play", text: "큐에서 재생하고 큐로 돌아오기" },
  { level: "basic", id: "new-cue", text: "CUE가 깜박일 때 새 큐 잡기" },
  { level: "basic", id: "continue", text: "CUE를 누른 채 PLAY로 이어 재생하기" },
  { level: "basic", id: "bar", text: "큐를 한 마디 뒤로 옮기기" },
  { level: "basic", id: "break", text: "SEARCH와 조그로 브레이크 찾기" },
  { level: "basic", id: "tempo-match", text: "TEMPO로 140 BPM 맞추기" },
  { level: "basic", id: "master-tempo", text: "MASTER TEMPO를 켜고 꺼서 음높이 비교하기" },
  { level: "loop", id: "screen-loop", text: "화면에서 박 수를 눌러 루프 걸기" },
  { level: "loop", id: "loop-exit", text: "RELOOP/EXIT로 루프 풀기" },
  { level: "loop", id: "manual-loop", text: "IN과 OUT으로 4박 루프 만들기" },
  { level: "loop", id: "loop-half", text: "루프를 반으로 줄였다가 되돌리기" },
  { level: "hotcue", id: "hot-set", text: "브레이크 끝에 핫큐 저장하기" },
  { level: "hotcue", id: "hot-jump", text: "재생 중 핫큐로 넘어가기" },
  { level: "hotcue", id: "hot-clear", text: "저장한 핫큐 지우기" },
  { level: "advanced", id: "beat-jump", text: "16박 앞으로 건너뛰기" },
  { level: "advanced", id: "slip-loop", text: "SLIP으로 루프를 풀고 원래 흐름으로 돌아오기" },
  { level: "advanced", id: "quantize-off", text: "퀀타이즈를 끄고 박에 맞춰 핫큐 누르기" },
] as const;
export type Mission = typeof missions[number]["id"];
export const inLevel = (level: Level) => missions.filter(m => m.level === level);

export function breakOffset(s: Deck, at = s.position) {
  return trackOf(s).breaks.reduce((best, [, end]) => Math.abs(at - end) < Math.abs(best) ? at - end : best, Infinity);
}
const close = (n: number) => Math.abs(n) < 0.00001;
export const lengthOf = (s: Deck) => s.loop ? s.loop.end - s.loop.start : 0;
export const displayBpm = (s: Deck) => Number((trackOf(s).bpm * (1 + s.tempo / 100)).toFixed(1));
export const snapped = (s: Deck) => s.quantize ? Math.round(s.position) : s.position;

export function beats(n: number) {
  const rounded = Number(Math.abs(n).toFixed(2));
  return rounded === 0.5 ? "반 박" : rounded + "박";
}

function timing(offset: number) {
  return beats(offset) + (offset > 0 ? " 늦게 눌렀습니다." : " 일찍 눌렀습니다.");
}

// 지금 위치만으로 알 수 없는 조작의 근거. 큐와 루프를 다시 잡으면 이전 근거를 버린다.
export type Evidence = {
  fromCue?: boolean;
  manualIn?: number;
  half?: Deck["loop"];
  changedTempo?: boolean;
  heardOn?: boolean;
  heardOff?: boolean;
  jumped?: number;
};
export type Round = {
  done: readonly string[];
  evidence: Evidence;
  reason?: string;
  elapsed: number;
  last?: number;
};

export function startRound(completed: readonly string[] = []): Round {
  return { done: completed, evidence: {}, elapsed: 0 };
}

/** 실제 덱의 조작 전후를 한 번 비교한다. 타이밍은 점프·스냅 전의 박을 쓴다. */
export function judge(round: Round, mission: Mission, before: Deck, action: Action, s: Deck, now: number) {
  const level = missions.find(m => m.id === mission)!.level;
  const list = inLevel(level);
  const earned: Mission[] = [];
  const { type } = action;
  let e = { ...round.evidence };
  // 누른 손을 뗄 때는 방금 표시한 이유를 그대로 둔다.
  let reason = type === "release" || type === "endSlip" || type === "lift" ? round.reason : undefined;
  const pass = (id: Mission) => {
    if (list.some(m => m.id === id) && !round.done.includes(id)) earned.push(id);
  };
  const miss = (id: Mission, text: string) => { if (mission === id) reason = text; };
  if (before.track !== s.track || (type === "track" && action.value)) {
    e = {};
  } else if (level === "basic") {
    if (type === "play" && before.preview) pass("continue");
    if (type === "cue" && before.playing && !before.preview && e.fromCue && atCue(s)) pass("cue-play");
    if (type === "play" && s.playing) e.fromCue = atCue(before) || before.preview;
    if (!s.playing || type === "hot" || s.cue !== before.cue) e.fromCue = false;
    if (type === "cue" && !before.playing && !atCue(before)) {
      const delta = s.cue - before.cue;
      if (delta) pass("new-cue");
      else miss("new-cue", "같은 박에 큐가 잡혔습니다. 조금 더 옮겨 보세요.");
      if (close(delta - 4)) pass("bar");
      else miss("bar", !delta ? "같은 자리에 큐가 잡혔습니다." : "한 마디는 4박입니다. 지금은 " + beats(delta) + (delta > 0 ? " 뒤입니다." : " 앞입니다."));
    }
    if (type === "turn" && !before.trackHeld && (before.search || before.lock) && inBreak(s)) pass("break");
    if (type === "tempo" && !s.reset) {
      const gap = displayBpm(s) - 140;
      if (Math.abs(gap) <= 0.10001) pass("tempo-match");
      else if (Math.abs(gap) <= 2) miss("tempo-match", Math.abs(gap).toFixed(1) + " BPM " + (gap > 0 ? "빠릅니다." : "느립니다."));
      if (s.playing && !s.preview && s.tempo !== before.tempo && s.tempo !== 0) e.changedTempo = true;
    }
    if (type === "keylock" && s.playing && !s.preview) {
      if (s.keyLock) e.heardOn = true;
      else e.heardOff = true;
      if (s.tempo === 0) {
        e.heardOn = s.keyLock;
        e.heardOff = !s.keyLock;
        miss("master-tempo", "템포가 0%면 음높이가 같습니다.");
      }
    }
    if (!s.playing || (s.tempo === 0 && type === "tempo")) {
      e.changedTempo = e.heardOn = e.heardOff = false;
    }
    if (e.changedTempo && e.heardOn && e.heardOff) pass("master-tempo");
  } else if (level === "loop") {
    if (type === "screenLoop" && s.loop) pass("screen-loop");
    if (type === "exit" && before.loop && !s.loop) pass("loop-exit");
    if (type === "in" && !before.loop) e.manualIn = s.cue;
    if (type === "out" && !before.loop) {
      if (e.manualIn !== before.cue) miss("manual-loop", "먼저 IN으로 시작을 잡으세요.");
      else if (!s.loop) miss("manual-loop", "시작보다 4박 뒤에서 OUT을 누르세요.");
      else if (close(lengthOf(s) - 4)) pass("manual-loop");
      else miss("manual-loop", "지금 루프는 " + beats(lengthOf(s)) + "입니다. 4박이 필요합니다.");
    }
    if (s.loop || s.cue !== e.manualIn || type === "cue") e.manualIn = undefined;
    if (before.loop !== s.loop) {
      const resized = (type === "beats" || type === "call") && s.loop && before.loop && s.loop.start === before.loop.start;
      if (resized && e.half === before.loop && close(lengthOf(s) - 2 * lengthOf(before))) pass("loop-half");
      e.half = resized && close(2 * lengthOf(s) - lengthOf(before)) ? s.loop : undefined;
    }
  } else if (type === "hot") {
    const saved = hotCues(before)[action.value], point = hotCues(s)[action.value];
    if (before.deleting) {
      if (saved && !point) pass("hot-clear");
      else miss("hot-clear", "빈 자리입니다. 저장한 핫큐를 골라 주세요.");
    } else if (!saved && point) {
      const offset = breakOffset(s, point.start);
      if (point.end !== undefined) miss("hot-set", "루프가 저장됐습니다. 루프를 풀고 다시 해 보세요.");
      else if (close(offset)) pass("hot-set");
      else miss("hot-set", "브레이크 끝보다 " + timing(offset));
      miss("hot-jump", "빈 자리라 새로 저장했습니다. 재생 중 다시 누르세요.");
    } else if (saved) {
      miss("hot-set", "이미 저장된 자리입니다. 빈 핫큐를 고르세요.");
      if (!before.playing || before.preview || before.scratch) {
        miss("hot-jump", "먼저 PLAY로 재생한 뒤 핫큐를 누르세요.");
      } else {
        pass("hot-jump");
        const delta = before.position - Math.round(before.position);
        if (before.quantize) miss("quantize-off", "QUANTIZE가 켜져 있습니다.");
        else if (Math.abs(delta) <= 0.12 + 1e-9) pass("quantize-off");
        else miss("quantize-off", timing(delta));
      }
    }
    e.jumped = 0;
  } else if (level === "advanced") {
    if (type === "jump" && (before.position !== s.position || before.loop?.start !== s.loop?.start)) {
      const distance = action.beats ?? before.jump;
      const at = before.loop?.start ?? before.position;
      const unit = Math.min(distance, 1);
      const start = before.quantize ? Math.round(at / unit) * unit : at;
      const full = close((s.loop?.start ?? s.position) - start - distance);
      const total = distance + (e.jumped ?? 0);
      e.jumped = full && action.value > 0 && distance <= 16 ? (total > 16 ? distance : total) : 0;
      if (e.jumped === 16) pass("beat-jump");
      else if (action.value < 0) miss("beat-jump", "뒤로 이동했습니다. 오른쪽 화살표를 누르세요.");
      else if (!full) miss("beat-jump", "곡 끝에 닿았습니다. 앞쪽에서 시작하세요.");
      else if (distance > 16) miss("beat-jump", beats(distance) + "을 건너뛰었습니다. 16박을 고르세요.");
    } else if (type !== "jump" && (s.position !== before.position || s.loop !== before.loop)) e.jumped = 0;
    if ((type === "exit" || type === "endSlip") && before.slip && before.loop && before.background &&
      (before.background.kind === "loop" || before.background.kind === "screen") &&
      !s.loop && !s.background && s.playing && close(s.position - before.background.position)) pass("slip-loop");
    else if (type === "exit" && before.loop) miss("slip-loop", "재생 중 SLIP을 먼저 켜고 루프를 거세요.");
  }
  const done = earned.length ? [...round.done, ...earned] : round.done;
  // 묶음 전환·탭 이탈 때 last를 비운다. 조작 간 긴 공백은 쉬는 시간으로 본다.
  const gap = now - (round.last ?? now);
  const elapsed = round.elapsed + (gap > 0 && gap <= 30000 ? gap : 0);
  const next: Round = { done, evidence: e, reason: done.includes(mission) ? undefined : reason, elapsed, last: now };
  const result: PracticeResult | undefined = earned.length && list.every(m => done.includes(m.id))
    ? { level, passed: true, seconds: Math.max(1, Math.round(elapsed / 1000)), detail: { missions: list.length } }
    : undefined;
  return { round: next, earned, result };
}
