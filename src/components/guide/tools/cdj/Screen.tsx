import type { RefObject } from "react";
import { GUIDE_TRACKS } from "@/lib/guide-tracks";
import { bps, inBreak, trackOf, type Deck } from "./deck";
import type { PlayerState } from "./track-player";
import { drawOverview, drawZoom } from "./wave";
import style from "./screen.module.css";

const clock = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/** 프레임마다 바뀌는 것만 직접 고친다(파형·남은 시간·구간). */
export function draw(screen: HTMLElement | null, wave: Uint8Array | null, s: Deck) {
  if (!screen) return;
  const [zoom, overview] = screen.querySelectorAll("canvas");
  if (zoom) drawZoom(zoom, wave, s);
  if (overview) drawOverview(overview, wave, s);
  const left = Math.max(0, (trackOf(s).beats - s.position) / bps(s));
  const set = (name: string, text: string) => {
    const element = screen.querySelector(`[data-${name}]`);
    if (element && element.textContent !== text) element.textContent = text;
  };
  set("time", clock(left));
  set("tenth", "." + Math.floor(left * 10 % 10));
  set("part", inBreak(s) ? "브레이크" : "");
}

export function Screen({ deck: s, screen, red, state }: {
  deck: Deck; screen: RefObject<HTMLDivElement | null>; red: boolean; state: PlayerState;
}) {
  const track = trackOf(s);
  const bpm = (track.bpm * (1 + s.tempo / 100)).toFixed(1).split(".");
  return <div className={style.screen} ref={screen}>
    <div className={style.head}>
      <span className={style.source}><svg viewBox="0 0 20 24" aria-hidden="true"><path d="M4 11h12v12H4zM6.5 11V1h7v10M8.5 4v3M11.5 4v3" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>USB</span>
      <svg viewBox="0 0 40 40" className={style.art} aria-hidden="true">
        <rect width="40" height="40" fill="var(--hw-art)" /><circle cx="20" cy="20" r="13" fill="var(--hw-disc)" /><circle cx="20" cy="20" r="3.5" fill="var(--hw-art)" />
      </svg>
      <div className={style.title}><b>{track.title}</b><span>Stann Lumo · {clock(track.beats / (track.bpm / 60))} · {track.bpm}.0</span></div>
      <span className={style.part} data-part="">{inBreak(s) ? "브레이크" : ""}</span>
      <span className={style.state}>{state === "loading" ? "불러오는 중" : s.preview ? "CUE" : s.playing && !s.scratch ? "PLAY" : "PAUSE"}</span>
    </div>
    <canvas className={style.zoom} role="img" aria-label={red ? "확대 파형, 빨간 위치 바" : "확대 파형, 흰 위치 바"} />
    <div className={style.info}>
      <div className={style.player}><small>PLAYER</small><b>1</b></div>
      <div><small>TRACK</small><b>{String(s.track + 1).padStart(2, "0")}<i>/{GUIDE_TRACKS.length}</i></b></div>
      <div className={style.time}><small>REMAIN</small><b><span data-time="">00:00</span><i data-tenth="">.0</i></b></div>
      <div><small>TEMPO <em>±6</em></small><b>{s.tempo >= 0 ? "+" : "−"}{Math.abs(s.tempo).toFixed(2)}<i>%</i></b></div>
      <div className={style.bpm}><small>BPM</small><b>{bpm[0]}<i>.{bpm[1]}</i></b></div>
    </div>
    <canvas className={style.overview} role="img" aria-label="곡 전체 파형" />
  </div>;
}
