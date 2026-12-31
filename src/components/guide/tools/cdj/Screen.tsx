import type { RefObject } from "react";
import { useGuideStage } from "../../GuideStage";
import { GUIDE_TRACKS } from "@/lib/guide-tracks";
import { bps, inBreak, trackOf, type Deck, type Action, PADS, hotCues, rangeLabel } from "./deck";
import type { PlayerState } from "./track-player";
import { drawOverview, drawZoom } from "./wave";
import { layout, models, beatLabel, type Panel } from "./models";
import type { Step } from "./steps";
import { Key } from "./Key";
import style from "./screen.module.css";

const clock = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/** 프레임마다 바뀌는 것만 직접 고친다(파형·남은 시간·구간). */
export function draw(screen: HTMLElement | null, wave: Uint8Array | null, s: Deck) {
  if (!screen) return;
  const [zoom, overview] = screen.querySelectorAll("canvas");
  if (zoom) drawZoom(zoom, wave, s);
  if (overview) drawOverview(overview, wave, s);
  const left = Math.max(0, (s.elapsed ? s.position : trackOf(s).beats - s.position) / bps(s));
  const set = (name: string, text: string) => {
    const element = screen.querySelector(`[data-${name}]`);
    if (element && element.textContent !== text) element.textContent = text;
  };
  const needle = screen.querySelector("input");
  if (needle) needle.valueAsNumber = s.position;
  set("time", clock(left));
  set("tenth", "." + Math.floor(left * 10 % 10));
  set("part", inBreak(s) ? "브레이크" : "");
}

export function Screen({ deck: s, screen, red, state, act, target, page, setPage }: {
  target?: Step["target"]; page: number; setPage: (page: number) => void;
  deck: Deck; screen: RefObject<HTMLDivElement | null>; red: boolean; state: PlayerState; act: (action: Action) => void;
}) {

  const staged = useGuideStage() !== "inline";
  const track = trackOf(s);
  const bpm = (track.bpm * (1 + s.tempo / 100)).toFixed(1).split(".");
  const modern = s.model === models[0], nexus = s.model === models[1];
  const perform = !modern && !nexus;
  const { loops, steps } = layout[s.model];
  const button = (text: string, panel: Panel) => {
    const open = s.panel === panel || (panel === "perform" && s.panel === "jump");
    const hint = panel === "perform" ? "핫큐와 비트점프, 루프를 쓸 때 엽니다."
      : panel === "loop" ? "박 수를 골라 바로 반복할 때 엽니다."
      : panel === "jump" ? "원하는 박 수만큼 건너뛸 때 엽니다." : "두 곡의 키를 맞출 때 반음씩 옮깁니다.";
    return <button type="button" data-hint={text + " · " + hint} data-guide={target === panel || undefined} aria-pressed={open} onClick={() => { setPage(0); act({ type: "panel", value: open ? null : panel }); }}>{text}</button>;
  };
  const jump = (n: number, direction: -1 | 1) => <button type="button" key={n * direction}
    data-guide={(direction === 1 && target === "jump-" + n) || undefined}
    data-hint={"BEAT JUMP · " + beatLabel(n) + "박 " + (direction === 1 ? "건너뜁니다." : "되감습니다.") + " 루프도 함께 옮깁니다."}
    aria-label={beatLabel(n) + "박 " + (direction === 1 ? "앞으로" : "뒤로")}
    onClick={() => act({ type: "jump", value: direction, beats: n })}>
    {direction === 1 ? beatLabel(n) + " ▶" : "◀ " + beatLabel(n)}</button>;
  return <div className={style.screen} ref={screen} data-model={s.model}>
    <div className={style.head}>
      {nexus && button("LOOP MODE", "loop")}
      <div className={style.title}><b>{track.title}</b><span>{staged ? s.model : <>Stann Lumo · {clock(track.beats / (track.bpm / 60))} · {track.bpm}.0</>}</span></div>
      <span className={style.part} data-part="">{inBreak(s) ? "브레이크" : ""}</span>
      <span className={style.state}>{state === "loading" ? "불러오는 중" : s.preview ? "CUE" : s.playing && !s.scratch ? "PLAY" : "PAUSE"}</span>
      {modern && button("BEAT LOOP", "loop")}
      {modern && button(s.keyShift ? "KEY " + (s.keyShift > 0 ? "+" : "") + s.keyShift : "KEY SHIFT", "shift")}
      {perform ? button("PERFORM", "perform") : button("BEAT JUMP", "jump")}
    </div>
    <div className={style.center}>
    {!s.panel && <div className={style.flags}>
      {s.quantize && <span>Q 1</span>}{s.autoCue && <span>A.CUE</span>}{s.slip && <span>SLIP</span>}{s.reverse && <span>REV</span>}
      {s.loop && <span>LOOP {Number((s.loop.end - s.loop.start).toFixed(2))}</span>}
    </div>}
    {perform && !s.panel && <div className={style.xdj}>
      <button type="button" data-guide={target === "slip" || undefined} data-hint="SLIP · 잠깐 반복하거나 긁은 뒤 원래 흐름으로 돌아갑니다." aria-pressed={s.slip} onClick={() => act({ type: "slip" })}>SLIP</button>
      <button type="button" data-hint="DEL · CALL로 불러온 큐나 루프를 지웁니다." onClick={() => act({ type: "delete" })}>DEL</button>
      <button type="button" data-hint="MEM · 나중에 다시 쓸 큐나 루프를 저장합니다." onClick={() => act({ type: "memory" })}>MEM</button>
      {([-1, 1] as const).map(d => <button type="button" key={d}
        data-guide={target === (d < 0 ? "half" : "double") || undefined}
        data-hint={s.loop && s.playing ? (d < 0 ? "1/2X · 반복을 절반으로 줄입니다." : "2X · 반복을 두 배로 늘립니다.") : "CALL · 저장한 큐나 루프로 돌아갈 때 씁니다."}
        onClick={() => act({ type: "call", value: d })}>
        {s.loop && s.playing ? (d < 0 ? "1/2X" : "2X") : "CALL " + (d < 0 ? "◀" : "▶")}
      </button>)}
    </div>}
    <canvas className={style.zoom} role="img" aria-label={red ? "확대 파형, 빨간 위치 바" : "확대 파형, 흰 위치 바"} />
    {nexus && !s.panel && <div className={style.one}>{jump(1, -1)}<span>1Beat</span>{jump(1, 1)}</div>}
    {s.panel && <div className={style.panel} role="group" aria-label="화면 조작">
      {s.panel === "shift" && <div className={style.row}>
        <button type="button" data-hint="KEY − · 키가 높을 때 반음 내립니다." aria-label="반음 내리기" onClick={() => act({ type: "shift", value: s.keyShift - 1 })}>−</button>
        <button type="button" data-hint="RESET · 바꾼 키를 원래대로 돌립니다." onClick={() => act({ type: "shift", value: 0 })}>RESET · {s.keyShift}</button>
        <button type="button" data-hint="KEY + · 키가 낮을 때 반음 올립니다." aria-label="반음 올리기" onClick={() => act({ type: "shift", value: s.keyShift + 1 })}>+</button>
      </div>}
      {perform && <div className={style.row}>
        <button type="button" data-guide={target === "hotMenu" || undefined} data-hint="HOT CUE · 저장할 자리나 바로 틀 자리를 고릅니다." aria-pressed={s.panel === "perform"} onClick={() => act({ type: "panel", value: "perform" })}>HOT CUE</button>
        <button type="button" data-guide={target === "jumpMenu" || undefined} data-hint="BEAT JUMP · 1, 2, 4박씩 건너뛸 때 엽니다." aria-pressed={s.panel === "jump"} onClick={() => act({ type: "panel", value: "jump" })}>BEAT JUMP</button>
        {s.panel === "perform" && <button type="button" data-guide={target === "erase" || undefined} data-hint="DELETE · 핫큐를 지우려면 누른 뒤 자리를 고르세요." aria-pressed={s.deleting} onClick={() => act({ type: "erase" })}>DELETE</button>}
        {s.panel === "perform" && <button type="button" data-guide={target === "bank" || undefined} data-hint="BANK · 다른 핫큐 네 개를 볼 때 바꿉니다." onClick={() => act({ type: "bank" })}>BANK {s.bank ? "E–H" : "A–D"}</button>}
      </div>}
      {s.panel === "perform" && <div className={style.row}>
        {[...PADS].slice(s.bank, s.bank + 4).map((pad, i) => <Key key={pad} name={"핫큐 " + pad}
          guided={target === "hot-" + (s.bank + i)}
          hint={s.deleting ? "이 핫큐를 지웁니다." : hotCues(s)[s.bank + i] ? "이 자리로 바로 넘어가 재생합니다." : "다시 틀 자리나 루프를 저장합니다."}
          active={hotCues(s)[s.bank + i] !== undefined} down={() => act({ type: "hot", value: s.bank + i })}
          up={() => act({ type: "endSlip", kind: "hot" })}>{pad}</Key>)}
      </div>}
      {s.panel === "jump" && <div className={style.grid}>
        {(modern ? steps.slice(page, page + 4) : steps).flatMap(n => [jump(n, -1), jump(n, 1)])}
        {modern && <button type="button" data-guide={target === "jumpPage" || undefined} data-hint="BEAT JUMP · 다른 박 수를 고를 때 화면을 바꿉니다." onClick={() => setPage(page ? 0 : 4)}>{page ? "½–4" : "8–64"}</button>}
      </div>}
      {perform && <small>BEAT LOOP</small>}
      {(s.panel === "loop" || perform) && <div className={style.grid} aria-label="BEAT LOOP">
        {loops.map(n => <Key key={n} name={beatLabel(n) + "박 루프"} guided={target === "screenLoop" && n === 4}
          hint={s.slip && s.playing ? "누르는 동안 반복하고 떼면 원래 흐름으로 돌아갑니다." : "지금 자리부터 고른 박 수만큼 반복합니다."} active={!!s.loop && Math.abs(s.loop.end - s.loop.start - n) < 0.00001}
          down={() => act({ type: "screenLoop", value: n })} up={() => act({ type: "endSlip", kind: "screen" })}>{beatLabel(n)}</Key>)}
      </div>}
    </div>}
    </div>
    <div className={style.info}>
      <div className={style.player}><small>PLAYER</small><b>1</b></div>
      <div><small>TRACK</small><b>{String(s.track + 1).padStart(2, "0")}<i>/{GUIDE_TRACKS.length}</i></b></div>
      <div className={style.time}><small>{s.elapsed ? "TIME" : "REMAIN"}</small><b><span data-time="">00:00</span><i data-tenth="">.0</i></b></div>
      <div><small>TEMPO <em>{rangeLabel(s.range)}</em>{s.keyLock && <strong> MT</strong>}</small><b>{s.tempo >= 0 ? "+" : "−"}{Math.abs(s.tempo).toFixed(2)}<i>%</i></b></div>
      <div className={style.bpm}><small>BPM</small><b>{bpm[0]}<i>.{bpm[1]}</i></b></div>
    </div>
    <div className={style.overview} data-guide={target === "needle" || undefined} data-hint="전체 파형 · 멈추거나 VINYL 조그 윗면을 누르고 먼 곳으로 옮깁니다.">
      <canvas aria-hidden="true" />
      <input type="range" aria-label="곡 전체 파형" min={0} max={track.beats} step="any" value={s.position}
        onChange={e => act({ type: "needle", value: e.target.valueAsNumber })} />
    </div>
  </div>;
}
