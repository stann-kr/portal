import { atCue, hotCues, PADS, trackOf, type Deck } from "./deck";
import { beatLabel, layout, type Panel } from "./models";
import { beats, breakOffset, lengthOf, snapped, type Evidence, type Mission } from "./practice";

type Control = "more" | "cue" | "play" | "turn" | "lock" | "tempo" | "range" | "reset" | "keylock"
  | "in" | "out" | "exit" | "quantize" | "bank" | "erase" | "slip" | "needle" | "start" | "reverse"
  | "half" | "double" | "jumpPage" | "jumpMenu" | "hotMenu" | "perform" | "loop" | "jump" | "shift"
  | `hot-${number}` | `jump-${number}` | "screenLoop";
export type Step = { target: Control; text: string };
const step = (target: Control, text: string): Step => ({ target, text });
const play = step("play", "PLAY로 곡을 재생하세요.");
const back = step("cue", "CUE로 큐에 돌아가 멈추세요.");
const exit = step("exit", "RELOOP/EXIT로 루프를 푸세요.");
const reset = step("reset", "페이더가 작동하도록 RESET을 푸세요.");
const start = step("start", "곡 끝입니다. TRACK SEARCH 왼쪽으로 처음에 돌아가세요.");
const quantize = step("quantize", "가까운 박에 맞도록 QUANTIZE를 켜세요.");
const unlock = step("lock", "조금씩 옮기도록 SEARCH 고정을 푸세요.");
const panelNames = { perform: "PERFORM", jump: "BEAT JUMP", loop: "BEAT LOOP", shift: "KEY SHIFT" };
const closePanel = (s: Deck, panel: NonNullable<Panel>) => {
  const key = s.model === "XDJ-1000MK2" ? "perform" : panel;
  const name = key === "loop" && s.model === "CDJ-2000NXS2" ? "LOOP MODE" : panelNames[key];
  return step(key, name + "를 닫아 파형을 보세요.");
};

function screenLoop(s: Deck) {
  if (s.model === "XDJ-1000MK2") {
    if (!s.panel) return step("perform", "PERFORM을 열어 루프 박 수를 찾으세요.");
  } else if (s.panel !== "loop") {
    return step("loop", (s.model === "CDJ-3000" ? "BEAT LOOP" : "LOOP MODE") + "를 열어 박 수를 고르세요.");
  }
  return step("screenLoop", "화면에서 4를 눌러 한 마디를 반복하세요.");
}

function jump(s: Deck, remaining: number, page: number) {
  const xdj = s.model === "XDJ-1000MK2";
  if (xdj && !s.panel) return step("perform", "PERFORM에서 비트점프를 찾으세요.");
  if (s.panel !== "jump") return step(xdj ? "jumpMenu" : "jump", "BEAT JUMP를 열어 이동할 박 수를 고르세요.");
  const n = layout[s.model].steps.findLast(size => size <= remaining) ?? 1;
  if (s.model === "CDJ-3000" && (n >= 8) !== !!page) {
    return step("jumpPage", (page ? "½–4" : "8–64") + "를 눌러 " + beats(n) + "을 찾으세요.");
  }
  return step(`jump-${n}`, beatLabel(n) + " ▶로 앞으로 건너뛰세요. " + beats(remaining) + " 남았습니다.");
}

function hotStep(s: Deck, id: Mission, extra: (next: Step) => Step): Step {
  const xdj = s.model === "XDJ-1000MK2";
  const saved = hotCues(s);
  const pads = Array.from(PADS, (_, i) => i);
  const visible = (i: number) => s.model === "CDJ-3000" || (i >= s.bank && i < s.bank + 4);
  const find = (empty: boolean) => {
    const options = pads.filter(i => (saved[i] === undefined) === empty);
    return options.find(visible) ?? options[0];
  };
  const filled = find(false), empty = find(true);
  const save = id === "hot-set" || filled === undefined;
  const remove = (id === "hot-clear" && filled !== undefined) || (save && empty === undefined);
  const pad = remove || !save ? filled! : empty!;
  const show = (next: Step) => xdj ? next : extra(next);
  if (!remove && id === "hot-set") {
    if (s.loop) return exit;
    if (s.playing) return step("play", "멈춘 뒤 브레이크 끝을 찾으세요.");
    if (!s.quantize) return quantize;
    const offset = breakOffset(s, snapped(s));
    if (offset) {
      if (s.panel) return closePanel(s, s.panel);
      if (Math.abs(offset) > 8) {
        const percent = Math.round((snapped(s) - offset) / trackOf(s).beats * 100);
        return step("needle", "전체 파형의 " + percent + "% 부근을 눌러 브레이크 끝을 찾으세요.");
      }
      if (s.lock) return unlock;
      return step("turn", "조그를 " + (offset < 0 ? "시계" : "반시계") + " 방향으로 " + beats(offset) + " 옮기세요.");
    }
  }
  if (!save && !remove) {
    if (id === "quantize-off" && s.quantize) return step("quantize", "직접 박에 맞추도록 QUANTIZE를 끄세요.");
    if (!s.playing || s.preview) return play;
  }
  if (xdj && !s.panel) return step("perform", "PERFORM을 열어 핫큐를 찾으세요.");
  if (xdj && s.panel !== "perform") return step("hotMenu", "HOT CUE를 눌러 핫큐를 보세요.");
  if (!visible(pad)) return show(step("bank", "BANK를 눌러 " + PADS[pad] + "가 있는 쪽으로 바꾸세요."));
  if (s.deleting !== remove) {
    const erase = xdj ? "DELETE" : "CALL/DELETE";
    return show(step("erase", !remove ? erase + "로 삭제를 취소하세요." : empty === undefined && save
      ? "빈자리가 없습니다. 지워도 된다면 " + erase + "를 누르세요." : erase + "로 지울 핫큐를 고르세요."));
  }
  const name = "핫큐 " + PADS[pad];
  return show(step(`hot-${pad}`, remove ? "지울 " + name + "를 누르세요." : save ? "빈 " + name + "에 지금 자리를 저장하세요."
    : id === "quantize-off" ? "박이 시작할 때 " + name + "를 누르세요." : name + "를 눌러 저장한 자리로 넘어가세요."));
}

/** 순번을 올리지 않고 현재 기종·패널·덱에서 가능한 조작 하나를 찾는다. */
export function guide(id: Mission, s: Deck, e: Evidence, compact = false, more = false, page = 0): Step {
  const extra = (next: Step) => compact && !more ? step("more", "더 보기를 열어 보조 버튼을 찾으세요.") : next;
  const xdj = s.model === "XDJ-1000MK2";
  const end = trackOf(s).beats;
  if (s.tempo === -100 && id !== "tempo-match") return step("tempo", "곡이 흐르도록 TEMPO를 가운데로 옮기세요.");
  if (s.reverse) return extra(step("reverse", "FWD를 눌러 정방향으로 돌아오세요."));
  if (s.slip && s.playing && !s.loop && (id === "loop-exit" || id === "loop-half" || id === "screen-loop")) {
    if (xdj && !compact && s.panel) return closePanel(s, s.panel);
    return extra(step("slip", "손을 떼도 반복되도록 SLIP을 끄세요."));
  }
  switch (id) {
    case "cue-play":
    case "continue":
      if (s.preview) return step("play", "CUE를 누른 채 PLAY로 끌거나 P를 눌러 이어 가세요.");
      if (s.playing) return back;
      if (s.loop) return exit;
      if (!atCue(s)) return step("cue", "지금 자리에 CUE를 잡고 시작하세요.");
      return id === "cue-play" ? step("play", "PLAY를 눌러 큐에서 재생하세요.") : step("cue", "미리 들으려면 CUE를 누른 채 기다리세요.");
    case "new-cue":
    case "bar":
    case "manual-loop": {
      const manual = id === "manual-loop";
      if (s.loop) return exit;
      if (manual && s.playing && e.manualIn === s.cue) {
        return snapped(s) > s.cue + 4 ? step("in", "4박이 지났습니다. IN으로 시작을 다시 잡으세요.")
          : step("out", "IN부터 네 박을 세고 OUT을 누르세요.");
      }
      if (s.playing) return back;
      if (s.panel) return closePanel(s, s.panel);
      if (!s.quantize) return quantize;
      if (manual && e.manualIn !== s.cue) {
        if (s.position > end - 8) return start;
        return step("in", "IN을 짧게 눌러 루프 시작을 잡으세요.");
      }
      if (id !== "new-cue" && s.cue > end - 8) return start;
      const delta = snapped(s) - s.cue;
      if (id === "new-cue") {
        if (delta && !atCue(s)) return step("cue", "CUE를 눌러 이 박에 새 큐를 잡으세요.");
        if (s.lock) return unlock;
        return step("turn", "조그를 " + (s.position >= end - 5 ? "반시계" : "시계") + " 방향으로 한 박 옮기세요.");
      }
      if (Math.abs(delta - 4) < 0.00001) return manual ? step("out", "OUT을 눌러 4박 루프를 완성하세요.") : step("cue", "CUE를 눌러 한 마디 뒤에 큐를 잡으세요.");
      if (!Number.isInteger(s.cue)) {
        if (atCue(s)) return step("turn", "조그를 조금 돌려 큐에서 벗어나세요.");
        return step(manual ? "in" : "cue", "박에 맞춰 시작을 다시 잡으세요.");
      }
      if (s.lock) return unlock;
      return step("turn", "조그를 " + (delta < 4 ? "시계" : "반시계") + " 방향으로 " + beats(4 - delta) + " 더 옮기세요.");
    }
    case "break": {
      if (s.loop) return exit;
      if (s.panel) return closePanel(s, s.panel);
      if (!s.lock && !s.search) return step("lock", "멀리 이동하도록 SEARCH를 고정하세요.");
      const forward = trackOf(s).breaks.some(([, end]) => end > s.position);
      return step("turn", "조그를 " + (forward ? "시계" : "반시계") + " 방향으로 돌려 브레이크를 찾으세요.");
    }
    case "tempo-match":
      if (s.panel) return closePanel(s, s.panel);
      if (s.reset) return extra(reset);
      if (s.range !== 6) return extra(step("range", "TEMPO 범위를 ±6까지 바꿔 세밀하게 맞추세요."));
      return step("tempo", "페이더를 움직여 140 BPM에 맞추세요. 오차는 ±0.1입니다.");
    case "master-tempo":
      if (s.reset) return extra(reset);
      if (!s.playing || s.preview) return play;
      if (!e.changedTempo || !s.tempo) return step("tempo", "음높이 차이를 듣도록 TEMPO를 0에서 멀리 옮기세요.");
      return step("keylock", s.keyLock ? "MASTER TEMPO를 꺼서 음높이를 비교하세요." : "MASTER TEMPO를 켜서 원래 음높이를 들어 보세요.");
    case "screen-loop": return screenLoop(s);
    case "loop-exit": return s.loop ? exit : screenLoop(s);
    case "loop-half": {
      if (!s.loop) return screenLoop(s);
      const half = e.half !== s.loop;
      if ((half && lengthOf(s) < 1 / 32) || lengthOf(s) > 64) return exit;
      const call = s.model !== "CDJ-3000" && (!half || xdj);
      if (call && !s.playing) return play;
      if (call && xdj && !compact && s.panel) return closePanel(s, s.panel);
      const resize = half ? step("half", "1/2X로 루프를 절반으로 줄이세요.") : step("double", "2X로 원래 길이를 되찾으세요.");
      return call ? extra(resize) : resize;
    }
    case "hot-set":
    case "hot-jump":
    case "hot-clear":
    case "quantize-off":
      return hotStep(s, id, extra);
    case "beat-jump": {
      if (s.loop) return exit;
      const remaining = 16 - (e.jumped ?? 0);
      if (s.position + remaining > end) return start;
      return jump(s, remaining, page);
    }
    case "slip-loop":
      if (s.loop) return exit;
      if (s.position > end - 8) return start;
      if (xdj && !compact && s.panel && !s.slip) return closePanel(s, s.panel);
      if (!s.slip) return extra(step("slip", "SLIP을 켜서 루프 중에도 곡이 흐르게 하세요."));
      if (!s.playing || s.preview) return play;
      return s.model === "CDJ-3000" ? step("half", "4 BEAT로 한 마디를 반복하세요.")
        : s.model === "CDJ-2000NXS2" ? step("half", "4/8 BEAT를 짧게 눌러 한 마디를 반복하세요.")
        : step("in", "IN을 1초 넘게 눌러 한 마디를 반복하세요.");
  }
}

/** 무대에서 본체에 남지 않는 버튼만 좌우 보조 시트로 안내한다. XDJ의 핫큐는 PERFORM에 있다. */
export function stagePanel(target: Step["target"] | undefined, model: Deck["model"]) {
  switch (target) {
    case "reset":
    case "range": return "right";
    case "start": return model === "CDJ-3000" ? "left" : null;
    case "lock":
    case "slip":
    case "reverse":
    case "quantize": return "left";
    case "erase": return model === "XDJ-1000MK2" ? null : "left";
    case "half": return model === "XDJ-1000MK2" ? "left" : null;
    case "double": return model === "CDJ-3000" ? null : "left";
    default: return null;
  }
}
