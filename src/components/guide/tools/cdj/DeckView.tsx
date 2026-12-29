"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { KEY_CLASS } from "@/components/ui/plate";
import type { GuideToolProps } from "../types";
import { atCue, BPS, initial, reduce, section, speed, type Action } from "./deck";
import { Jog, Tempo } from "./Jog";
import { Screen, draw } from "./Screen";
import { Player } from "./sound";
import { useTransport } from "./useTransport";
import style from "./deck.module.css";

function Key({ name, children, down, up, explain, active, className }: {
  name: string; children: ReactNode; down: () => void; up?: () => void;
  explain: () => void; active?: boolean; className?: string;
}) {
  const held = useRef(false);
  function press() { if (!held.current) { held.current = true; down(); } }
  function release() { if (held.current) { held.current = false; up?.(); } }
  return <button type="button" aria-label={name} aria-pressed={active}
    className={[KEY_CLASS, style.key, className].join(" ")}
    onFocus={explain} onPointerEnter={explain}
    onClick={e => { if (!up) down(); else if (!e.detail && !held.current) { press(); release(); } }}
    onContextMenu={e => e.preventDefault()}
    onPointerDown={e => {
      if (!up || e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      e.preventDefault();
      press();
    }}
    onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}
    onKeyDown={e => {
      if (up && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        if (!e.repeat) press();
      }
    }}
    onKeyUp={e => { if (e.key === " " || e.key === "Enter") { if (up) e.preventDefault(); release(); } }}
    onBlur={release}>{children}</button>;
}

export function DeckView({ onMission }: GuideToolProps) {
  const current = useRef(initial);
  const [deck, render] = useState(initial);
  const [help, setHelp] = useState("");
  const indicator = useRef<SVGGElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const player = useRef<Player | null>(null);
  const reduced = useRef(false);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    function update() { reduced.current = query.matches; }
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const scrub = useRef(false);
  const tail = useRef(0);
  const done = useRef(new Set<string>());
  function award(id: string) {
    if (!done.current.has(id)) { done.current.add(id); onMission?.(id); }
  }
  function paint() {
    draw(screen.current, current.current);
    if (!reduced.current || !current.current.playing || current.current.scratch) indicator.current?.setAttribute("transform", `rotate(${current.current.position / (BPS * 1.8) * 360} 120 120)`);
  }
  const { wake, silent } = useTransport({
    frame(seconds, audio) {
      const prev = current.current;
      const s = current.current = reduce(prev, { type: "tick", value: seconds });
      paint();
      if (s.playing !== prev.playing) render(s);
      const rate = speed(s);
      tail.current = Math.max(0, tail.current - seconds);
      const grain = scrub.current || rate < 0 || (s.stutter && !tail.current);
      if (grain) tail.current = 0.08;
      if (audio && (rate > 0 || grain)) {
        player.current ??= new Player();
        player.current.sync(audio, s.track, s.position, rate * BPS, false, grain);
      } else if (!tail.current) player.current?.stop();
      scrub.current = false;
      return s.playing || s.backWindow > 0 || s.stutter || tail.current > 0;
    },
    silence() { player.current?.stop(); tail.current = 0; scrub.current = false; },
    interrupt() {
      current.current = reduce(current.current, { type: "stop" });
      render(current.current);
      setHelp("");
      paint();
    },
  });

  function act(action: Action) {
    const prev = current.current;
    const s = current.current = reduce(prev, action);
    if (action.type === "cue" && !prev.playing && !atCue(prev)) {
      award("new-cue");
      if (Math.abs(s.cue - prev.cue - 4) < 0.00001) award("bar");
    }
    if (action.type === "play" && prev.preview) award("continue");
    if (action.type === "turn" && (prev.search || prev.lock) && !prev.trackHeld && section(s.position) === "브레이크") award("break");
    if (action.type === "turn" && (s.scratch || !s.playing || s.search || s.lock)) scrub.current = true;
    if (s.scratch && action.type === "touch") player.current?.stop();
    if (action.type === "cue" || action.type === "release" || action.type === "play") {
      scrub.current = false;
      tail.current = 0;
    }
    if (s.playing || s.stutter || scrub.current || s.backWindow || (tail.current && action.type === "lift")) wake();
    else player.current?.stop();
    setHelp("");
    render(s);
    paint();
  }
  // P while holding CUE works with a single mouse or a keyboard.
  useEffect(() => {
    function play(e: KeyboardEvent) {
      if (current.current.preview && e.code === "KeyP" && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        act({ type: "play" });
      }
    }
    window.addEventListener("keydown", play);
    return () => window.removeEventListener("keydown", play);
  });
  const red = !deck.playing && !atCue(deck);
  function key(name: string, hint: string, action: Action, children: ReactNode = name, active?: boolean, up?: Action, className?: string) {
    return <Key key={name} name={name} explain={() => setHelp(name + " · " + hint)} active={active}
      down={() => act(action)} up={up && (() => act(up))} className={className}>{children}</Key>;
  }
  function pair(type: "track" | "search" | "jump", name: string, hints: [string, string]) {
    return <div className={style.pair}><span>{name}</span>
      {([-1, 1] as const).map((value, i) => key(name + (i ? " 앞으로" : " 뒤로"), hints[i], { type, value },
        type === "track" ? (i ? "▶▏" : "▕◀") : type === "search" ? (i ? "▶▶" : "◀◀") : (i ? "→" : "←"),
        undefined, type !== "jump" ? { type, value: 0 } : undefined))}
    </div>;
  }
  return <div className={style.container}><div className={style.layout}>
    <div className={style.help} role="status">{help || deck.message}{silent && " (소리 없음)"}</div>
    <div className={style.deck + " bg-panel"}>
      <Screen deck={deck} screen={screen} red={red} />
      <div className={style.loop}>
        <b>LOOP</b>
        {key("IN/CUE", "루프 시작과 큐를 잡습니다.", { type: "in" }, "IN")}
        {key("OUT", "반복할 끝을 잡습니다.", { type: "out" })}
        {key("4 BEAT LOOP", "네 박을 반복합니다.", { type: "four" }, <>4 BEAT<br/>LOOP</>, !!deck.loop)}
        {key("EXIT", "반복을 풉니다.", { type: "exit" })}
      </div>
      <div className={style.transport}>
        {key("CUE", "큐를 잡거나 미리 듣습니다. 누른 채 P로 이어 갑니다.", { type: "cue" }, "CUE", undefined,
          { type: "release" }, style.cue + (red ? " " + style.blink : deck.playing && !deck.preview ? " " + style.unlit : ""))}
        {key("PLAY/PAUSE", "재생하거나 멈춥니다.", { type: "play" }, <>▶ Ⅱ</>, undefined, undefined, style.play)}
      </div>
      <div className={style.wheel}>
        <Jog label="조그" indicator={indicator} mode={deck.vinyl ? "VINYL" : "CDJ"}
          hint={() => setHelp("조그 · 바깥쪽은 속도, 멈췄을 때는 위치를 바꿉니다.")}
          turn={value => act({ type: "turn", value })} touch={top => act({ type: "touch", top })} lift={() => act({ type: "lift" })} />
      </div>
      <div className={style.right}>
        {key("VINYL", "조그 윗면의 동작을 바꿉니다.", { type: "vinyl" }, "VINYL", deck.vinyl)}
        <Tempo value={deck.tempo} change={value => act({ type: "tempo", value })} hint={() => setHelp("TEMPO · 아래로 내리면 빨라집니다.")} />
      </div>
      <div className={style.search}>
        {pair("track", "TRACK SEARCH", ["두 번 누르면 이전 곡입니다.", "다음 곡을 불러옵니다."])}
        {pair("search", "SEARCH", ["곡 안에서 되감습니다.", "곡 안에서 빨리 감습니다."])}
        {key("SEARCH 잠금", "조그로 빠르게 이동합니다.", { type: "lock" }, "SEARCH 잠금", deck.lock)}
      </div>
      <div className={style.jump}>
        {pair("jump", "BEAT JUMP", ["선택한 박만큼 되돌립니다.", "선택한 박만큼 건너뜁니다."])}
        <div className={style.sizes}>{[4, 16].map(value => key(value + "박", "점프 길이를 고릅니다.", { type: "size", value }, value + "박", deck.jump === value))}</div>
      </div>
    </div>
  </div></div>;
}
