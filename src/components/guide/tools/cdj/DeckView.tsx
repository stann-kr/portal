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

import { beatLabel, layout, models, place } from "./models";

function Key({ name, children, down, up, hold, slide, explain, active, className, style: position }: {
  name: string; children: ReactNode; down: () => void; up?: () => void; hold?: () => () => void;
  /** 누른 채 다른 버튼 위로 끌면 그 버튼도 누른 것으로 친다(마우스는 두 버튼을 함께 누를 수 없다). */
  slide?: { to: string; press: () => void };
  explain: () => void; active?: boolean; className?: string; style: CSSProperties;
}) {
  const held = useRef(false);
  const slid = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  function press() {
    if (held.current) return;
    held.current = true;
    slid.current = false;
    if (hold) timer.current = window.setTimeout(hold(), 1000);
    down();
  }
  function release() { if (held.current) { held.current = false; window.clearTimeout(timer.current); up?.(); } }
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
        keyLock: s.keyLock,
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
    if (action.type === "screenLoop" && s.loop) award("screen-loop");
    if (action.type === "exit" && prev.loop) award("loop-exit");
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

  const m = layout[deck.model];
  const modern = deck.model === models[0];
  const nexus = deck.model === models[1];
  const red = !deck.playing && !atCue(deck);
  const saved = hotCues(deck);
  // up이 null이면 실물처럼 누르는 순간 움직인다. CUE를 누른 채 다른 손가락으로 PLAY를 눌러도 듣는다.
  type KeyOptions = { hold?: "in" | "cutter"; face?: ReactNode; active?: boolean; up?: Action | null; slide?: { to: string; action: Action }; className?: string; lamp?: string };
  function key(name: string, hint: string, action: Action, spot: Parameters<typeof place>[0], { hold, face = name, active, up, slide, className, lamp }: KeyOptions = {}) {
    return <Key key={name} name={name} explain={() => setHelp(name + " · " + hint)} active={active} slide={slide && { to: slide.to, press: () => act(slide.action) }}
      hold={hold ? () => {
        const start = current.current.position;
        return () => act({ type: "holdLoop", button: hold, start });
      } : undefined}
      style={place(spot, lamp)} className={className}
      down={() => act(action)} up={up === undefined ? undefined : () => { if (up) act(up); }}>{face}</Key>;
  }
  const note = state === "failed" ? "곡을 불러오지 못했습니다. PLAY를 누르면 다시 받습니다."
    : silent ? "소리를 쓸 수 없어 화면만 움직입니다." : state === "loading" && deck.playing ? "곡을 불러오는 중입니다. 다 받으면 바로 재생합니다." : null;
  return <div className={cn(style.container, hardware.hardware)} ref={root}>
    <div className={style.models} role="group" aria-label="기종 고르기">
      {models.map(model => <button key={model} type="button" aria-pressed={deck.model === model}
        onClick={() => act({ type: "model", value: model })}>{model}</button>)}
    </div>
    <p className={style.help} role="status">{help || deck.message}{note && <small>{note}</small>}</p>
    <div className={style.deck} onPointerUp={prime} onKeyUp={prime}>
      <div className={cn(style.part, style.bezel)} style={place(m.screen)}>
        <Screen deck={deck} screen={screen} red={modern && red} state={state} act={act} />
      </div>
      <div className={style.transport}>
        <div className={style.left}>
          {key("VINYL", "조그 윗면의 동작을 바꿉니다.", { type: "vinyl" }, m.vinyl, { active: deck.vinyl, lamp: "var(--hw-vinyl)" })}
          {key("CUE", "깜박일 때 누르면 새 큐를 잡고, 켜져 있을 때 누르면 미리 듣습니다.", { type: "cue" }, m.cue,
            { up: { type: "release" }, slide: { to: "PLAY/PAUSE", action: { type: "play" } }, className: cn(style.big, red ? style.blink : (!deck.playing || deck.preview) && style.lit), lamp: "var(--hw-cue)" })}
          {key("PLAY/PAUSE", "재생하거나 멈춥니다.", { type: "play" }, m.play,
            { up: null, face: <Arrow d="M3 5l9 7-9 7zM15.5 5v14M20 5v14" />, className: cn(style.big, deck.playing ? style.lit : style.blink), lamp: "var(--hw-play)" })}
        </div>
        <div className={cn(style.part, style.jog)} style={place(m.jog)}>
          <Jog label="조그" indicator={indicator} mode={deck.vinyl ? "VINYL" : "CDJ"}
            hint={() => setHelp("조그 · 윗면은 정지, 가장자리는 속도 조절, 멈췄을 때는 위치 이동입니다.")}
            turn={value => act({ type: "turn", value })} touch={top => act({ type: "touch", top })} lift={() => act({ type: "lift" })} />
        </div>
        <div className={style.right}>
          {key("MASTER TEMPO", "템포를 바꿔도 원래 키를 유지합니다.", { type: "keylock" }, m.mt, { active: deck.keyLock, face: <>MASTER<br/>TEMPO</>, lamp: "var(--hw-mt)" })}
          <div className={cn(style.part, style.tempo)} style={place(m.tempo)}>
            <Tempo value={deck.tempo} change={value => act({ type: "tempo", value })} hint={() => setHelp("TEMPO · 아래로 내리면 빨라집니다. 두 번 누르면 0으로 돌아갑니다.")} />
          </div>
        </div>
      </div>
      <div className={style.loops}>
        {key(modern ? "LOOP IN/CUE" : nexus ? "IN/CUE" : "IN/4BEAT", modern ? "루프 시작을 잡습니다." : "1초 넘게 누르면 4박을 반복합니다.", { type: "in" }, m.in,
          { face: modern ? "IN" : nexus ? <>IN<br/>CUE</> : <>IN<br/>4BEAT</>, up: null, hold: !modern && !deck.loop ? "in" : undefined, className: cn(style.round, style.lit), lamp: "var(--hw-loop)" })}
        {key("LOOP OUT", "반복할 끝을 잡습니다.", { type: "out" }, m.out, { face: "OUT", className: cn(style.round, style.lit), lamp: "var(--hw-loop)" })}
        {m.four && key("4 BEAT LOOP", "4박을 반복하거나 반복 길이를 절반으로 줄입니다.", { type: "beats", value: 4 }, m.four, { face: deck.loop ? "1/2X" : "4", className: style.round, lamp: "var(--hw-loop)" })}
        {m.eight && key("8 BEAT LOOP", "8박을 반복하거나 반복 길이를 두 배로 늘립니다.", { type: "beats", value: 8 }, m.eight, { face: deck.loop ? "2X" : "8", className: style.round, lamp: "var(--hw-loop)" })}
        {m.cutter && key("LOOP 4/8BEAT", "짧게 누르면 4박, 1초 넘게 누르면 8박입니다.", { type: "beats", value: 4 }, m.cutter,
          { face: deck.loop ? "1/2X" : "4/8", up: null, hold: !deck.loop ? "cutter" : undefined, className: style.round, lamp: "var(--hw-loop)" })}
        {key("RELOOP/EXIT", "반복을 풀거나 방금 쓴 루프로 돌아갑니다.", { type: "exit" }, m.exit, { face: "EXIT", className: cn(style.round, deck.loop && style.lit), lamp: "var(--hw-loop)" })}
      </div>
      <div className={style.primary}>
        {m.jumps && <div className={cn(style.part, style.pair)} style={place(m.jumps)} data-title={"BEAT JUMP · " + beatLabel(deck.jump)}>
          {key("BEAT JUMP 뒤로", "고른 박만큼 되돌립니다.", { type: "jump", value: -1 }, m.jumps, { face: "◀" })}
          {key("BEAT JUMP 앞으로", "고른 박만큼 건너뜁니다.", { type: "jump", value: 1 }, m.jumps, { face: "▶" })}
        </div>}
        {m.reset && key("TEMPO RESET", "원래 속도로 돌립니다.", { type: "tempo", value: 0 }, m.reset, { face: "RESET", className: deck.tempo === 0 ? style.lit : undefined, lamp: "var(--hw-play)" })}
      </div>
      <div className={style.find}>
        <div className={cn(style.part, style.pair)} style={place(m.tracks)} data-title="TRACK SEARCH">
          {key("TRACK SEARCH 뒤로", "한 번은 곡의 처음, 두 번은 이전 곡입니다.", { type: "track", value: -1 }, m.tracks, { face: <Arrow d="M19 5 8 12l11 7zM5 5v14" />, up: { type: "track", value: 0 } })}
          {key("TRACK SEARCH 앞으로", "다음 곡을 불러옵니다.", { type: "track", value: 1 }, m.tracks, { face: <Arrow d="M5 5l11 7-11 7zM19 5v14" />, up: { type: "track", value: 0 } })}
        </div>
        <div className={cn(style.part, style.pair)} style={place(m.search)} data-title="SEARCH">
          {key("SEARCH 뒤로", "누르는 동안 되감고, 조그를 돌리면 훨씬 빠릅니다.", { type: "search", value: -1 }, m.search, { face: <Arrow d="M12 5 3 12l9 7zM21 5l-9 7 9 7z" />, up: { type: "search", value: 0 } })}
          {key("SEARCH 앞으로", "누르는 동안 빨리 감고, 조그를 돌리면 훨씬 빠릅니다.", { type: "search", value: 1 }, m.search, { face: <Arrow d="M12 5l9 7-9 7zM3 5l9 7-9 7z" />, up: { type: "search", value: 0 } })}
        </div>
        {key("SEARCH 고정", "조그만으로 빠르게 이동하는 연습용 기능입니다.", { type: "lock" }, [20, 20, 106, 60], { face: <>SEARCH<br/>고정</>, active: deck.lock, className: style.soft })}
      </div>
      {m.pads && <div className={cn(style.part, style.pads, nexus && style.vertical)} style={place(m.pads)}>
        {[...PADS].map((pad, i) => (!nexus || Math.floor(i / 4) * 4 === deck.bank) && key("핫큐 " + pad, saved[i] === undefined ? "지금 자리를 저장합니다." : "저장한 자리부터 재생합니다.", { type: "hot", value: i },
          m.pads!, { up: null, face: pad, className: cn(style.pad, saved[i] !== undefined && style.lit), lamp: HOT_COLORS[i] }))}
      </div>}
      {m.bank && key("HOT CUE BANK", "핫큐 네 개씩 번갈아 봅니다.", { type: "bank" }, m.bank, { face: deck.bank ? "E–H" : "A–D", active: !!deck.bank })}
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
