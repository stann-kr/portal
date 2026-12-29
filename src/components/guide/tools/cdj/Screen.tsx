import { memo, type RefObject } from "react";
import { BPM, BPS, length, section, type Deck } from "./deck";
import style from "./deck.module.css";

function wave(beats: number, detail: number) {
  let path = "";
  for (let i = 0; i < beats * detail; i++) {
    const beat = i / detail;
    const part = section(beat);
    const tail = Math.exp(-(beat % 1) * 5);
    const noise = Math.abs(Math.sin(i * 311.5));
    const h = part === "브레이크" ? 1 + noise * 2 : (part === "메인" ? 6 : 2) + (8 + 7 * noise) * tail + noise * 3;
    path += `M${i} ${-Math.round(h)}v${2 * Math.round(h)}`;
  }
  return path;
}
const bars = wave(length, 24);
const overview = wave(length, 1);
const Scale = memo(function Scale() {
  return <>
    <path d={bars} stroke="currentColor" strokeWidth=".84" />
    {Array.from({ length }, (_, i) => <path key={i} d={`M${i * 24} -27v${i % 4 ? 5 : 54}`}
      stroke="currentColor" opacity={i % 4 ? 0.6 : 0.4} strokeWidth=".6" />)}
  </>;
});

export function remaining(beat: number) {
  const seconds = Math.max(0, Math.ceil((length - beat) / BPS));
  return "−" + Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}
export function draw(screen: HTMLElement | null, s: Deck) {
  if (!screen) return;
  screen.querySelector("[data-wave]")?.setAttribute("transform", "translate(" + (-24 * s.position) + ")");
  screen.querySelector("[data-head]")?.setAttribute("x1", String(s.position));
  screen.querySelector("[data-head]")?.setAttribute("x2", String(s.position));
  const time = screen.querySelector("[data-time]");
  const part = screen.querySelector("[data-part]");
  if (time && time.textContent !== remaining(s.position)) time.textContent = remaining(s.position);
  if (part && part.textContent !== section(s.position)) part.textContent = section(s.position);
}
export function Screen({ deck: s, screen, red }: { deck: Deck; screen: RefObject<HTMLDivElement | null>; red: boolean }) {
  return <div className={style.screen} ref={screen}>
    <div className={style.meta}><b>예시 테크노 0{s.track + 1}</b><span data-part="">{section(s.position)}</span>
      <span data-time="">{remaining(s.position)}</span></div>
    <svg viewBox="-96 -27 192 54" preserveAspectRatio="none" className={style.zoom} aria-label={red ? "빨간 위치 바" : "흰 위치 바"}>
      <g data-wave="" transform={`translate(${-24 * s.position})`}>
        {s.loop && <rect x={s.loop.start * 24} y="-27" width={(s.loop.end - s.loop.start) * 24} height="54" fill="currentColor" opacity=".3" />}
        <Scale />
        <path d={`M${s.cue * 24} -27h10l-10 11v43`} fill="var(--cue)" stroke="var(--cue)" />
      </g>
      <path d="M0 -27v54" stroke={red ? "var(--color-highlight)" : "var(--white-bar)"} strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
    </svg>
    <svg viewBox="0 -24 256 48" preserveAspectRatio="none" className={style.overview} aria-label="전체 파형">
      <path d={overview} stroke="currentColor" strokeWidth="1" />
      <path d={`M${s.cue} -24v48`} stroke="var(--cue)" strokeWidth="2" />
      <line data-head="" x1={s.position} x2={s.position} y1="-24" y2="24" stroke="var(--color-highlight)" strokeWidth="2" />
    </svg>
    <div className={style.meta}><b>{(BPM * (1 + s.tempo / 100)).toFixed(2)} BPM</b>
      <span>{s.tempo >= 0 ? "+" : ""}{s.tempo.toFixed(2)}%</span>
      <span>{s.loop ? "LOOP" : s.preview ? "CUE ▶" : s.playing && !s.scratch ? "PLAY" : "PAUSE"}</span></div>
  </div>;
}
