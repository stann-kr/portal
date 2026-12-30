"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { GUIDE_TRACKS } from "@/lib/guide-tracks";
import { cn } from "@/lib/utils";
import type { GuideToolProps } from "../types";
import { atCue, bps, hotCues, inBreak, initial, PADS, reduce, speed, type Action } from "./deck";
import { Jog, Tempo } from "./Jog";
import { Screen, draw } from "./Screen";
import { TrackPlayer, type PlayerState } from "./track-player";
import { useTransport } from "./useTransport";
import { HOT_COLORS, loadWave } from "./wave";
import hardware from "../hardware.module.css";
import style from "./deck.module.css";

/** 본체 위 자리 [x, y, 너비, 높이]. 앞은 넓은 화면(실물 배치, 폭 1000), 뒤는 휴대폰(폭 390). */
type Box = readonly [number, number, number, number];
type Spot = readonly [wide: Box, compact: Box];
function place([wide, compact]: Spot, extra?: Record<string, string>): CSSProperties {
  const names = ["x", "y", "w", "h"] as const;
  return Object.fromEntries([
    ...names.map((name, i) => [`--${name}`, wide[i]]), ...names.map((name, i) => [`--c${name}`, compact[i]]),
    ...Object.entries(extra ?? {}),
  ]) as CSSProperties;
}

const CAPTIONS: [string, Spot][] = [
  ["LOOP", [[30, 480, 128, 16], [8, 538, 374, 14]]],
  ["BEAT LOOP", [[28, 638, 140, 16], [0, 0, 0, 0]]],
  ["BEAT JUMP", [[28, 672, 124, 16], [8, 606, 184, 14]]],
  ["SEARCH", [[28, 746, 124, 16], [200, 606, 182, 14]]],
  ["TRACK SEARCH", [[28, 820, 124, 16], [8, 674, 150, 14]]],
];

function Key({ name, children, down, up, slide, explain, active, className, style: position }: {
  name: string; children: ReactNode; down: () => void; up?: () => void;
  /** 누른 채 다른 버튼 위로 끌면 그 버튼도 누른 것으로 친다(마우스는 두 버튼을 함께 누를 수 없다). */
  slide?: { to: string; press: () => void };
  explain: () => void; active?: boolean; className?: string; style: CSSProperties;
}) {
  const held = useRef(false);
  const slid = useRef(false);
  function press() { if (!held.current) { held.current = true; slid.current = false; down(); } }
  function release() { if (held.current) { held.current = false; up?.(); } }
  return <button type="button" aria-label={name} aria-pressed={active} style={position}
    className={cn(style.part, style.key, className)}
    onFocus={explain} onPointerEnter={explain}
    onClick={e => { if (!up) down(); else if (!e.detail && !held.current) { press(); release(); } }}
    onContextMenu={e => e.preventDefault()}
    onPointerDown={e => {
      if (!up || e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      e.preventDefault();
      press();
    }}
    onPointerMove={e => {
      if (!slide || !held.current || slid.current) return;
      if (document.elementFromPoint(e.clientX, e.clientY)?.closest("button")?.getAttribute("aria-label") === slide.to) { slid.current = true; slide.press(); }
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
  const [state, setState] = useState<PlayerState>("loading");
  const root = useRef<HTMLDivElement>(null);
  const indicator = useRef<SVGGElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const wave = useRef<Uint8Array | null>(null);
  const player = useRef<TrackPlayer | null>(null);
  const reduced = useRef(false);
  const scrub = useRef(0);
  const done = useRef(new Set<string>());
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    function update() { reduced.current = query.matches; }
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  function award(id: string) {
    if (!done.current.has(id)) { done.current.add(id); onMission?.(id); }
  }
  function paint() {
    const s = current.current;
    draw(screen.current, wave.current, s);
    if (!reduced.current || !s.playing || s.scratch) indicator.current?.setAttribute("transform", `rotate(${s.position / (bps(s) * 1.8) * 360} 120 120)`);
  }
  const latestPaint = useRef(paint);
  useEffect(() => { latestPaint.current = paint; });

  // 화면에 처음 보일 때 곡을 받기 시작한다(숨은 단계에서는 받지 않는다).
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const own = player.current = new TrackPlayer(setState);
    const seen = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      seen.disconnect();
      own.load(current.current.track);
    });
    seen.observe(element);
    const resized = new ResizeObserver(() => latestPaint.current());
    if (screen.current) resized.observe(screen.current);
    return () => { seen.disconnect(); resized.disconnect(); own.dispose(); };
  }, []);
  useEffect(() => {
    let live = true;
    wave.current = null;
    latestPaint.current();
    loadWave(GUIDE_TRACKS[deck.track]!).then((loaded) => {
      if (!live) return;
      wave.current = loaded;
      latestPaint.current();
    }, () => undefined);
    return () => { live = false; };
  }, [deck.track]);

  const { wake, prime, silent } = useTransport({
    frame(seconds, audio) {
      const prev = current.current;
      // 곡을 받는 동안에는 자리를 지키고 기다린다. 받지 못하면 소리 없이 화면만 움직인다.
      const waiting = player.current?.state === "loading";
      const s = current.current = reduce(prev, { type: "tick", value: waiting ? 0 : seconds });
      paint();
      if (s.playing !== prev.playing || s.message !== prev.message) render(s);
      scrub.current = Math.max(0, scrub.current - seconds);
      const rate = speed(s);
      const follow = s.scratch || (rate === 0 && scrub.current > 0) || (scrub.current > 0 && (s.search !== 0 || s.lock));
      if (audio) player.current?.sync(audio, {
        on: follow || s.stutter || rate !== 0, follow, beat: s.position, rate: s.stutter && !follow ? 1 : rate,
        loop: s.stutter ? { start: s.position, end: s.position + 0.1 } : s.loop,
      });
      return s.playing || s.search !== 0 || s.backWindow > 0 || s.stutter || scrub.current > 0;
    },
    silence() { player.current?.stop(); scrub.current = 0; },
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
    if (action.type === "turn" && (prev.search || prev.lock) && !prev.trackHeld && inBreak(s)) award("break");
    if (action.type === "turn" && (s.scratch || !s.playing || s.search || s.lock)) scrub.current = 0.15;
    if (action.type === "cue" || action.type === "release" || action.type === "play" || action.type === "hot") scrub.current = 0;
    if (s.track !== prev.track || (state === "failed" && s.playing)) player.current?.load(s.track);
    // 손을 떼는 순간에도 부른다. 휴대폰은 그때 소리를 허용한다.
    if (s.playing || s.search || s.stutter || scrub.current || s.backWindow) wake();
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
  const saved = hotCues(deck);
  // up이 null이면 실물처럼 누르는 순간 움직인다. CUE를 누른 채 다른 손가락으로 PLAY를 눌러도 듣는다.
  type KeyOptions = { face?: ReactNode; active?: boolean; up?: Action | null; slide?: { to: string; action: Action }; className?: string; lamp?: string };
  function key(name: string, hint: string, action: Action, spot: Spot, { face = name, active, up, slide, className, lamp }: KeyOptions = {}) {
    return <Key key={name} name={name} explain={() => setHelp(name + " · " + hint)} active={active} slide={slide && { to: slide.to, press: () => act(slide.action) }}
      style={place(spot, lamp ? { "--lamp": lamp } : undefined)} className={className}
      down={() => act(action)} up={up === undefined ? undefined : () => { if (up) act(up); }}>{face}</Key>;
  }
  const note = state === "failed" ? "곡을 불러오지 못했습니다. PLAY를 누르면 다시 받습니다."
    : silent ? "소리를 쓸 수 없어 화면만 움직입니다." : state === "loading" && deck.playing ? "곡을 불러오는 중입니다. 다 받으면 바로 재생합니다." : null;
  return <div className={cn(style.container, hardware.hardware)} ref={root}>
    <p className={style.help} role="status">{note ?? (help || deck.message)}</p>
    <div className={style.deck} onPointerUp={prime} onKeyUp={prime}>
      <div className={cn(style.part, style.bezel)} style={place([[40, 22, 920, 388], [8, 8, 374, 248]])}>
        <Screen deck={deck} screen={screen} red={red} state={state} />
      </div>
      {CAPTIONS.map(([text, spot]) => <span key={text} aria-hidden="true" className={cn(style.part, style.caption)} style={place(spot)}>{text}</span>)}
      <div className={style.pads}>
        {[...PADS].map((pad, i) => key("핫큐 " + pad, saved[i] === undefined ? "지금 자리를 저장합니다." : "저장한 자리부터 재생합니다.", { type: "hot", value: i },
          [[90 + i * 104, 426, 92, 40], [8 + i * 47.1, 264, 44, 34]], { up: null, face: pad, className: cn(style.pad, saved[i] !== undefined && style.lit), lamp: HOT_COLORS[i] }))}
      </div>

      {key("LOOP IN/CUE", "재생을 멈추지 않고 큐와 루프 시작을 잡습니다.", { type: "in" }, [[30, 502, 58, 58], [8, 556, 70, 44]], { face: "IN", className: cn(style.round, style.lit), lamp: "var(--hw-loop)" })}
      {key("LOOP OUT", "반복할 끝을 잡습니다.", { type: "out" }, [[100, 502, 58, 58], [84, 556, 70, 44]], { face: "OUT", className: cn(style.round, style.lit), lamp: "var(--hw-loop)" })}
      {key("RELOOP/EXIT", "반복을 풀거나 방금 쓴 루프로 돌아갑니다.", { type: "exit" }, [[170, 507, 48, 48], [312, 556, 70, 44]], { face: "EXIT", className: cn(style.round, deck.loop && style.lit), lamp: "var(--hw-loop)" })}
      {key("4 BEAT LOOP", "네 박을 반복합니다. 반복 중에는 길이를 절반으로 줄입니다.", { type: "beats", value: 4 }, [[36, 582, 48, 48], [160, 556, 70, 44]], { face: "4", className: cn(style.round, style.lit), lamp: "var(--hw-loop)" })}
      {key("8 BEAT LOOP", "여덟 박을 반복합니다. 반복 중에는 길이를 두 배로 늘립니다.", { type: "beats", value: 8 }, [[106, 582, 48, 48], [236, 556, 70, 44]], { face: "8", className: cn(style.round, style.lit), lamp: "var(--hw-loop)" })}

      {key("BEAT JUMP 뒤로", "고른 박만큼 되돌립니다.", { type: "jump", value: -1 }, [[28, 692, 58, 42], [8, 624, 58, 44]], { face: <Arrow d="M15 4 5 12l10 8zM19 4v16" /> })}
      {key("BEAT JUMP 앞으로", "고른 박만큼 건너뜁니다.", { type: "jump", value: 1 }, [[94, 692, 58, 42], [71, 624, 58, 44]], { face: <Arrow d="M9 4l10 8-10 8zM5 4v16" /> })}
      {key("점프 길이", "한 번에 움직일 박을 4박과 16박으로 바꿉니다.", { type: "size", value: deck.jump === 4 ? 16 : 4 }, [[162, 692, 56, 42], [134, 624, 58, 44]], { face: deck.jump + "박", className: style.soft })}

      {key("SEARCH 뒤로", "누르는 동안 되감습니다. 누른 채 조그를 돌리면 훨씬 빠릅니다.", { type: "search", value: -1 }, [[28, 766, 58, 42], [200, 624, 57, 44]], { face: <Arrow d="M12 5 3 12l9 7zM21 5l-9 7 9 7z" />, up: { type: "search", value: 0 } })}
      {key("SEARCH 앞으로", "누르는 동안 빨리 감습니다. 누른 채 조그를 돌리면 훨씬 빠릅니다.", { type: "search", value: 1 }, [[94, 766, 58, 42], [262, 624, 57, 44]], { face: <Arrow d="M12 5l9 7-9 7zM3 5l9 7-9 7z" />, up: { type: "search", value: 0 } })}
      {key("SEARCH 고정", "SEARCH를 누르고 있는 상태로 둡니다. 실물에는 없는 연습용 버튼입니다.", { type: "lock" }, [[162, 766, 56, 42], [324, 624, 58, 44]], { face: "고정", active: deck.lock, className: style.soft })}

      {key("TRACK SEARCH 뒤로", "한 번은 곡의 처음, 두 번은 이전 곡입니다.", { type: "track", value: -1 }, [[28, 840, 58, 38], [8, 692, 73, 44]], { face: <Arrow d="M19 5 8 12l11 7zM5 5v14" />, up: { type: "track", value: 0 } })}
      {key("TRACK SEARCH 앞으로", "다음 곡을 불러옵니다.", { type: "track", value: 1 }, [[94, 840, 58, 38], [86, 692, 73, 44]], { face: <Arrow d="M5 5l11 7-11 7zM19 5v14" />, up: { type: "track", value: 0 } })}

      {key("CUE", "흰 바에서는 누르는 동안 미리 듣고, 빨간 바에서는 새 큐를 잡습니다. 누른 채 PLAY로 끌면 이어 갑니다.", { type: "cue" }, [[58, 892, 88, 88], [12, 356, 82, 82]],
        { up: { type: "release" }, slide: { to: "PLAY/PAUSE", action: { type: "play" } }, className: cn(style.big, red ? style.blink : (!deck.playing || deck.preview) && style.lit), lamp: "var(--hw-cue)" })}
      {key("PLAY/PAUSE", "재생하거나 멈춥니다.", { type: "play" }, [[58, 990, 88, 88], [12, 445, 82, 82]],
        { up: null, face: <Arrow d="M3 5l9 7-9 7zM15.5 5v14M20 5v14" />, className: cn(style.big, deck.playing ? style.lit : style.blink), lamp: "var(--hw-play)" })}

      <div className={style.part} style={place([[240, 556, 520, 520], [106, 307, 222, 222]])}>
        <Jog label="조그" indicator={indicator} mode={deck.vinyl ? "VINYL" : "CDJ"}
          hint={() => setHelp("조그 · 윗면을 누르면 멈추고, 바깥쪽은 속도를 바꿉니다. 멈췄을 때는 위치를 옮깁니다.")}
          turn={value => act({ type: "turn", value })} touch={top => act({ type: "touch", top })} lift={() => act({ type: "lift" })} />
      </div>
      {key("VINYL", "조그 윗면의 동작을 바꿉니다.", { type: "vinyl" }, [[868, 502, 100, 50], [8, 308, 90, 38]], { active: deck.vinyl, className: deck.vinyl ? style.lit : undefined, lamp: "var(--hw-vinyl)" })}
      <div className={cn(style.part, style.tempo)} style={place([[868, 590, 100, 424], [334, 304, 48, 228]])}>
        <Tempo value={deck.tempo} change={value => act({ type: "tempo", value })} hint={() => setHelp("TEMPO · 아래로 내리면 빨라집니다. 두 번 누르면 0으로 돌아갑니다.")} />
      </div>
      {key("TEMPO RESET", "원래 속도로 돌립니다.", { type: "tempo", value: 0 }, [[868, 1034, 100, 42], [282, 692, 100, 44]], { face: "RESET", className: deck.tempo === 0 ? style.lit : undefined, lamp: "var(--hw-play)" })}
    </div>
    <div className={style.tracks} role="group" aria-label="곡 고르기">
      {GUIDE_TRACKS.map((track, i) => <button key={track.slug} type="button" aria-pressed={i === deck.track} onClick={() => act({ type: "load", value: i })}
        className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring", i === deck.track ? "bg-foreground text-background" : "bg-plate-key text-foreground hover:bg-plate-key-hi")}>
        <b>{track.title}</b><span>{track.bpm} BPM</span>
      </button>)}
    </div>
  </div>;
}

function Arrow({ d }: { d: string }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" className={style.icon}><path d={d} fill="currentColor" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /></svg>;
}
