"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { GUIDE_TRACKS } from "@/lib/guide-tracks";
import { cn } from "@/lib/utils";
import { StageMessage, StageSheet, useGuideStage, useStagePanel } from "../../GuideStage";
import type { GuideToolProps } from "../types";
import { atCue, bps, hotCues, memory, PADS, rangeLabel, reduce, speed, type Action } from "./deck";
import { beatLabel, layout, models, place } from "./models";
import { MissionList, useLesson } from "./Lesson";
import { snapped } from "./practice";
import { guide, stagePanel } from "./steps";
import { restoreDeck, saveDeck } from "./storage";
import { Key } from "./Key";
import { Jog, Tempo } from "./Jog";
import { Screen, draw } from "./Screen";
import { TrackPlayer, type PlayerState } from "./track-player";
import { useTransport } from "./useTransport";
import { HOT_COLORS, loadWave } from "./wave";
import hardware from "../hardware.module.css";
import style from "./deck.module.css";

export function DeckView(props: GuideToolProps) {
  // 계정이 바뀌면 덱·소리와 저장소를 함께 교체한다.
  return <PracticeDeck key={props.storageKey} {...props} />;
}

function PracticeDeck(props: GuideToolProps) {
  const [savedDeck] = useState(() => restoreDeck(props.storageKey));
  const current = useRef(savedDeck.deck);
  const [deck, render] = useState(savedDeck.deck);
  const [follow, setFollow] = useState(savedDeck.follow);
  const [explain, setExplain] = useState(false);
  const staged = useGuideStage() !== "inline";
  const { panel, show } = useStagePanel();
  const [narrow, setCompact] = useState(true);
  const compact = staged || narrow;
  const [page, setPage] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);
  const lesson = useLesson(props);
  const phase = useRef<HTMLSpanElement>(null);
  // PC에서도 본문 폭이 640px보다 좁은 나란히 보기에서는 기존 접이식 배치를 쓴다.
  const [more, setMore] = useState(false);
  const [help, setHelp] = useState("");
  const [state, setState] = useState<PlayerState>("loading");
  const root = useRef<HTMLDivElement>(null);
  const indicator = useRef<SVGGElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const wave = useRef<Uint8Array | null>(null);
  const player = useRef<TrackPlayer | null>(null);
  const reduced = useRef(false);
  const scrub = useRef(0);
  // 무대에서는 실제 목표를 먼저 구한 뒤, 시트 안의 버튼이면 그 시트 입구도 짚어 준다.
  const step = follow && !lesson.done ? guide(lesson.mission, deck, lesson.round.evidence, compact, staged || more, page) : undefined;
  const target = step?.target;
  const auxiliary = staged && stagePanel(target, deck.model);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    function update() { reduced.current = query.matches; }
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  function paint() {
    const s = current.current;
    draw(screen.current, wave.current, s);
    if (phase.current) {
      const beat = "박 " + (Math.floor(s.position * 10) % 40 / 10 + 1).toFixed(1);
      if (phase.current.textContent !== beat) phase.current.textContent = beat;
    }
    if (!reduced.current || !s.playing || s.scratch) indicator.current?.setAttribute("transform", `rotate(${s.position / (bps(s) * 1.8) * 360} 120 120)`);
  }
  const latestPaint = useRef(paint);
  useEffect(() => { latestPaint.current = paint; paint(); });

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
    const resized = new ResizeObserver(entries => {
      const rootSize = entries.find(entry => entry.target === element);
      if (rootSize) setCompact(rootSize.contentRect.width < 640);
      latestPaint.current();
    });
    resized.observe(element);
    screen.current?.querySelectorAll("canvas").forEach(element => resized.observe(element));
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
      const moved = (s.search || (s.motor && !s.playing)) && Math.round(prev.position) !== Math.round(s.position);
      const missedOut = lesson.mission === "manual-loop" && snapped(prev) <= s.cue + 4 && snapped(s) > s.cue + 4;
      if (s.playing !== prev.playing || s.message !== prev.message || s.adjust?.edge !== prev.adjust?.edge ||
        (!s.playing && atCue(prev) !== atCue(s)) || moved || missedOut) render(s);
      scrub.current = Math.max(0, scrub.current - seconds);
      const rate = speed(s);
      const follow = (s.scratch && !s.motor) || (rate === 0 && scrub.current > 0) || (scrub.current > 0 && (s.search !== 0 || s.lock));
      if (audio) player.current?.sync(audio, {
        keyLock: s.keyLock, keyShift: s.keyShift,
        on: follow || s.stutter || rate !== 0, follow, beat: s.position, rate: s.stutter && !follow ? 1 : rate,
        loop: s.stutter ? { start: s.position, end: s.position + 0.1 } : s.loop,
      });
      return s.playing || !!s.adjust || !!s.background || !!s.motor || s.search !== 0 || s.backWindow > 0 || s.stutter || scrub.current > 0;
    },
    silence() { player.current?.stop(); scrub.current = 0; },
    interrupt() {
      current.current = reduce(current.current, { type: "stop" });
      render(current.current);
      lesson.pause();
      paint();
    },
  });

  function act(action: Action) {
    const prev = current.current;
    const s = current.current = reduce(prev, action);
    lesson.act(prev, action, s);
    if (prev.track !== s.track || prev.model !== s.model || prev.hot !== s.hot || prev.memories !== s.memories) {
      setStorageFailed(saveDeck(props.storageKey, s, follow) === false);
      setConfirm(false);
    }
    if (prev.model !== s.model || s.track !== prev.track) setHelp("");
    if (action.type === "turn" && (s.scratch || !s.playing || s.search || s.lock)) scrub.current = 0.15;
    if (action.type === "cue" || action.type === "release" || action.type === "play" || action.type === "hot") scrub.current = 0;
    if (s.track !== prev.track || (state === "failed" && action.type === "play" && s.playing)) player.current?.load(s.track);
    // 손을 떼는 순간에도 부른다. 휴대폰은 그때 소리를 허용한다.
    if (s.playing || s.adjust || s.background || s.motor || s.search || s.stutter || scrub.current || s.backWindow) wake();
    render(s);
    paint();
    return s;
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
  type KeyOptions = { hold?: "in" | "cutter" | "time"; face?: ReactNode; active?: boolean; up?: Action | null; slide?: { to: string; action: Action }; className?: string; lamp?: string };
  function key(name: string, hint: string, action: Action, spot: Parameters<typeof place>[0], { hold, face = name, active, up, slide, className, lamp }: KeyOptions = {}) {
    const control = action.type === "hot" ? "hot-" + action.value
      : action.type === "track" ? (action.value === -1 ? "start" : undefined)
      : action.type === "beats" ? (action.value === 4 ? "half" : "double")
      : action.type === "call" ? (modern || (nexus && action.value === -1) || (!m.memory && !compact) ? undefined : action.value === -1 ? "half" : "double")
      : action.type === "jump" || (action.type === "slip" && !m.slip && !compact) ? undefined : action.type;
    const guided = !!target && target === control;
    return <Key key={name} name={name} hint={hint} guided={guided} active={active} slide={slide && { to: slide.to, press: () => act(slide.action) }}
      hold={hold && (() => act(hold === "time" ? { type: "autoCue" } : { type: "holdLoop", button: hold }))}
      defer={hold === "time"} style={place(spot, lamp)} className={className}
      down={() => {
        const next = act(action);
        if (guided && auxiliary && panel === auxiliary && up === undefined && (action.type !== "range" || next.range === 6)) show(null);
      }} up={up === undefined ? undefined : () => {
        if (up) act(up);
        if (guided && auxiliary && panel === auxiliary) show(null);
      }}>{face}</Key>;
  }
  function speedKey(type: "brake" | "releaseTime", label: string, value: number, spot: typeof m.brake) {
    return <Key name={"VINYL SPEED ADJUST " + label} className={style.knob} style={place(spot)} active={value > 0}
      hint={(type === "releaseTime" ? "출발" : nexus ? "정지" : "정지와 출발") + " 시간을 0.5초씩 늘려 부드럽게 바꿉니다."}
      down={() => act({ type, value: (value + 0.5) % 2.5 })}>{label}<br/>{value}s</Key>;
  }
  const note = state === "failed" ? "곡을 받지 못했습니다. PLAY로 다시 시도하세요."
    : silent ? "소리 없이 화면만 움직입니다." : state === "loading" && deck.playing ? "곡을 받으면 바로 재생합니다." : null;
  function describe(event: { target: EventTarget }) {
    if (!explain || !(event.target instanceof Element)) return;
    const text = event.target.closest<HTMLElement>("[data-hint]")?.dataset.hint;
    if (text) setHelp(text);
  }
  const reason = lesson.round.reason;
  const detail = follow && reason ? reason : note ?? (lesson.done ? (follow ? lesson.active.text : deck.message)
    : follow ? `과제 ${lesson.list.indexOf(lesson.active) + 1} / ${lesson.list.length}` : null);
  // XDJ의 SLIP과 CALL은 넓은 화면에서는 디스플레이, 무대에서는 왼쪽 시트에 있다.
  const screenTarget = compact && !m.slip && (target === "slip" || target === "half" || target === "double") ? undefined : target;
  const vinyl = key("VINYL", "조그 윗면으로 곡을 멈추거나 긁을 때 켭니다.", { type: "vinyl" }, m.vinyl, { active: deck.vinyl });
  const quantize = key("QUANTIZE", "큐와 루프, 점프를 가까운 박에 맞춥니다.", { type: "quantize" }, m.quantize, { active: deck.quantize });
  const trackSearch = <div className={cn(style.part, style.pair)} style={place(m.tracks)} data-title="TRACK SEARCH">
    {key("TRACK SEARCH 뒤로", "한 번은 곡의 처음, 두 번은 이전 곡입니다.", { type: "track", value: -1 }, m.tracks, { face: <Arrow d="M19 5 8 12l11 7zM5 5v14" />, up: { type: "track", value: 0 } })}
    {key("TRACK SEARCH 앞으로", "다음 곡을 불러옵니다.", { type: "track", value: 1 }, m.tracks, { face: <Arrow d="M5 5l11 7-11 7zM19 5v14" />, up: { type: "track", value: 0 } })}
  </div>;
  const lock = key("SEARCH 고정", "조그만으로 빠르게 이동하는 연습용 기능입니다.", { type: "lock" }, [20, 20, 106, 60], { face: <>SEARCH<br/>고정</>, active: deck.lock, className: style.soft });
  const search = <>
    <div className={style.primary}>
      {!staged && quantize}
      {staged && !m.jumps && trackSearch}
      {m.jumps && <div className={cn(style.part, style.pair)} style={place(m.jumps)} data-title={"BEAT JUMP · " + beatLabel(deck.jump)}>
        {key("BEAT JUMP 뒤로", "고른 박만큼 되돌립니다.", { type: "jump", value: -1 }, m.jumps, { face: "◀" })}
        {key("BEAT JUMP 앞으로", "고른 박만큼 건너뜁니다.", { type: "jump", value: 1 }, m.jumps, { face: "▶" })}
      </div>}
    </div>
    <div className={style.find}>
      {!staged && trackSearch}
      <div className={cn(style.part, style.pair)} style={place(m.search)} data-title="SEARCH">
        {key("SEARCH 뒤로", "누르는 동안 되감고, 조그를 돌리면 훨씬 빠릅니다.", { type: "search", value: -1 }, m.search, { face: <Arrow d="M12 5 3 12l9 7zM21 5l-9 7 9 7z" />, up: { type: "search", value: 0 } })}
        {key("SEARCH 앞으로", "누르는 동안 빨리 감고, 조그를 돌리면 훨씬 빠릅니다.", { type: "search", value: 1 }, m.search, { face: <Arrow d="M12 5l9 7-9 7zM3 5l9 7-9 7z" />, up: { type: "search", value: 0 } })}
      </div>
      {!staged && lock}
    </div>
  </>;
  const leftLabel = auxiliary !== "left" ? "SLIP" : target === "lock" || target === "start" ? "SEARCH"
    : target === "quantize" ? "Q" : target === "slip" || target === "reverse" ? "SLIP" : "CALL";
  const tracks = <>
    <div className={style.tracks} role="group" aria-label="곡 고르기">
      {GUIDE_TRACKS.map((track, i) => <button key={track.slug} type="button" aria-pressed={i === deck.track} onClick={() => act({ type: "load", value: i })}
        className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring", i === deck.track ? "bg-foreground text-background" : "bg-plate-key text-foreground hover:bg-plate-key-hi")}>
        <b>{track.title}</b><span>{track.bpm} BPM</span>
      </button>)}
    </div>
    <div className="mt-1 flex flex-wrap items-center gap-1">
      {confirm ? <>
        <Button type="button" className="min-h-11" variant="destructive-solid" onClick={() => act({ type: "clearSaved" })}>핫큐와 메모리 모두 지우기</Button>
        <Button type="button" className="min-h-11" variant="ghost" onClick={() => setConfirm(false)}>취소</Button>
      </> : <Button type="button" className="min-h-11" variant="ghost" disabled={!memory(deck).length && !Object.keys(saved).length}
        onClick={() => setConfirm(true)}>이 곡의 저장 지우기</Button>}
      {storageFailed && <span role="status" className="text-ui">이 기기에 저장하지 못했습니다.</span>}
    </div>
  </>;
  const nextMission = lesson.done && lesson.next &&
    <Button type="button" size="sm" className="min-h-11 shrink-0" onClick={lesson.next.go}>{lesson.next.text}</Button>;
  const heading = explain ? help || "버튼을 누르거나 초점을 옮기면 쓰임을 알려 드립니다."
    : lesson.done ? (lesson.finished ? "이 묶음을 마쳤습니다." : lesson.active.text)
      : reason || step?.text || deck.message;
  return <div className={cn(style.container, hardware.hardware)} ref={root}>
    <StageSheet name="settings" title="실습 설정">
      <MissionList lesson={lesson} onExplain={props.onExplain} explainable={props.explainable} />
      <div className="mb-0.5 flex gap-0.5" role="group" aria-label="연습 도움">
        <Button type="button" className="min-h-11 flex-1 px-1 touch:min-h-11" variant={follow ? "default" : "secondary"} aria-pressed={follow}
          onClick={() => {
            setFollow(!follow);
            setStorageFailed(saveDeck(props.storageKey, current.current, !follow) === false);
          }}>따라 하기</Button>
        <Button type="button" className="min-h-11 flex-1 px-1 touch:min-h-11" variant={explain ? "default" : "secondary"} aria-pressed={explain}
          onClick={() => { setExplain(!explain); setHelp(""); }}>버튼 설명</Button>
        {lesson.finished && <Button type="button" className="min-h-11 flex-1 px-1" variant="secondary"
          onClick={() => lesson.choose(lesson.level, undefined, true)}>처음부터 다시</Button>}
      </div>
      <div className={style.models} role="group" aria-label="기종 고르기">
        {models.map(model => <button key={model} type="button" aria-pressed={deck.model === model}
          onClick={() => act({ type: "model", value: model })}>{model}</button>)}
      </div>
      {staged && tracks}
    </StageSheet>
    {staged ? <StageMessage action={nextMission}>
      <span role="status">
        {lesson.mission === "quantize-off" && !lesson.done && <span className="mr-2 tabular-nums" ref={phase} aria-hidden="true" />}
        {note && !explain && <span className="mr-1">{state === "failed" ? "음원 오류 · PLAY로 재시도" : note}</span>}
        {heading}
      </span>
    </StageMessage> : <div className={style.help} data-explain={explain}>
      <div className={style.feedback}>
        <div>
          <div role="status">{lesson.done && (lesson.finished ? "이 묶음을 마쳤습니다." : "해냈습니다.")}</div>
          {!lesson.done && <strong>{step?.text ?? (reason || deck.message)}</strong>}
          <div className="text-secondary-foreground">
            {lesson.mission === "quantize-off" && !lesson.done && <span className="mr-2 tabular-nums" ref={phase} aria-hidden="true" />}
            {detail}
          </div>
        </div>
        {nextMission}
      </div>
      {explain && <div className={style.explanation} aria-live="polite">{help || "버튼을 누르거나 초점을 옮기면 쓰임을 알려 드립니다."}</div>}
    </div>}
    <div className={style.deck} data-model={deck.model} onPointerUp={prime} onKeyUp={prime} onPointerDownCapture={describe} onFocusCapture={describe}
      onKeyDownCapture={describe} onClickCapture={event => { if (!event.detail) describe(event); }}>
      <div className={cn(style.part, style.bezel)} style={place(m.screen)}>
        <Screen deck={deck} screen={screen} red={modern && red} state={state} act={act} target={screenTarget} page={page} setPage={setPage} />
      </div>
      <div className={style.transport}>
        <div className={style.left}>
          {staged ? search : vinyl}
          {key("CUE", deck.playing && !deck.preview ? "큐로 돌아가 멈춥니다." : "깜박일 때는 큐를 잡고, 켜져 있을 때는 미리 듣습니다.", { type: "cue" }, m.cue,
            { up: { type: "release" }, slide: { to: "PLAY/PAUSE", action: { type: "play" } }, className: cn(style.big, red ? style.blink : (!deck.playing || deck.preview) && style.lit), lamp: "var(--hw-cue)" })}
          {key("PLAY/PAUSE", "재생하거나 멈춥니다.", { type: "play" }, m.play,
            { up: null, face: <Arrow d="M3 5l9 7-9 7zM15.5 5v14M20 5v14" />, className: cn(style.big, deck.playing ? style.lit : style.blink), lamp: "var(--hw-play)" })}
        </div>
        <div className={cn(style.part, style.jog)} style={place(m.jog)} data-guide={target === "turn" || undefined}
          data-hint={deck.vinyl ? "조그 · 윗면으로 멈추고, 테두리로 속도를 살짝 바꿉니다." : "조그 · 재생 중에는 속도, 멈추면 위치를 조절합니다."}>
          <Jog label="조그" indicator={indicator} mode={deck.scratch ? "TOUCH" : deck.vinyl ? "VINYL" : "CDJ"}
            status={deck.reverse ? "REV" : deck.background ? "SLIP" : deck.loop ? Number((deck.loop.end - deck.loop.start).toFixed(2)) + " BT" : deck.playing ? "PLAY" : "CUE"}
            turn={value => act({ type: "turn", value })} touch={top => act({ type: "touch", top })} lift={() => act({ type: "lift" })} />
        </div>
        <div className={style.right}>
          {staged && vinyl}
          {key("MASTER TEMPO", "템포를 바꿔도 원래 키를 유지합니다.", { type: "keylock" }, m.mt, { active: deck.keyLock, face: <>MASTER<br/>TEMPO</> })}
          <div className={cn(style.part, style.tempo)} style={place(m.tempo)} data-guide={target === "tempo" || undefined}
            data-hint="TEMPO · 아래로 내리면 빨라집니다. 두 번 누르면 원래 속도로 돌아갑니다.">
            <Tempo value={deck.fader} range={deck.range} change={value => act({ type: "tempo", value })} />
          </div>
        </div>
      </div>
      <div className={style.loops} key={deck.model + deck.track}>
        {key(modern ? "LOOP IN/CUE" : nexus ? "IN/CUE" : "IN/4BEAT", deck.loop ? "루프 시작을 조그로 조절할 때 누릅니다." : modern ? "루프를 시작할 자리에 큐를 잡습니다." : "루프 시작을 잡습니다. 1초 넘게 누르면 4박을 반복합니다.", { type: "in" }, m.in,
          { face: modern ? "IN" : nexus ? <>IN<br/>CUE</> : <>IN<br/>4BEAT</>, up: null, hold: !modern && !deck.loop ? "in" : undefined, className: cn(style.round, deck.adjust?.edge !== "out" && style.lit), active: deck.adjust?.edge === "in", lamp: "var(--hw-loop)" })}
        {key("LOOP OUT", deck.loop ? "루프 끝을 조그로 조절할 때 누릅니다." : "반복할 끝을 잡습니다.", { type: "out" }, m.out, { face: "OUT", className: cn(style.round, deck.adjust?.edge !== "in" && style.lit), active: deck.adjust?.edge === "out", lamp: "var(--hw-loop)" })}
        {m.four && key("4 BEAT LOOP", "4박을 반복하거나 반복 길이를 절반으로 줄입니다.", { type: "beats", value: 4 }, m.four, { face: deck.loop ? "1/2X" : <>4<br/>BEAT</>, className: style.round, lamp: "var(--hw-loop)" })}
        {m.eight && key("8 BEAT LOOP", "8박을 반복하거나 반복 길이를 두 배로 늘립니다.", { type: "beats", value: 8 }, m.eight, { face: deck.loop ? "2X" : <>8<br/>BEAT</>, className: style.round, lamp: "var(--hw-loop)" })}
        {m.cutter && key("LOOP 4/8BEAT", deck.loop ? "루프를 절반으로 줄입니다." : "짧게 누르면 4박, 1초 넘게 누르면 8박입니다.", { type: "beats", value: 4 }, m.cutter,
          { face: deck.loop ? "1/2X" : <>4/8<br/>BEAT</>, up: null, hold: !deck.loop ? "cutter" : undefined, className: style.round, lamp: "var(--hw-loop)" })}
        {key("RELOOP/EXIT", "반복을 풀거나 방금 쓴 루프로 돌아갑니다.", { type: "exit" }, m.exit, { face: <>RELOOP<br/>EXIT</>, className: cn(style.round, style.exit, deck.loop && style.lit), lamp: "var(--hw-loop)" })}
      </div>
      {!staged && search}
      {staged ? <>
        <button type="button" className={cn(style.key, style.auxLeft)} aria-haspopup="dialog" aria-label="큐와 재생 설정"
          data-guide={auxiliary === "left" && !panel || undefined} onClick={() => show("left")}>{leftLabel}<br/>{leftLabel === "SLIP" ? "REV" : ""} ＋</button>
        <button type="button" className={cn(style.key, style.auxRight)} aria-haspopup="dialog" aria-label="조그와 템포 설정"
          data-guide={auxiliary === "right" && !panel || undefined} onClick={() => show("right")}>JOG<br/>TEMPO ＋</button>
      </> : <button type="button" className={style.more} data-guide={target === "more" || undefined} data-hint="더 보기 · 보조 버튼을 펼치거나 접습니다." aria-expanded={more} onClick={() => setMore(!more)}>더 보기 {more ? "−" : "+"}</button>}
      <div className={style.extra} data-open={more}>
        {m.pads && <div className={cn(style.part, style.pads, nexus && style.vertical)} style={place(m.pads)}>
          {[...PADS].map((pad, i) => (!nexus || Math.floor(i / 4) * 4 === deck.bank) && key("핫큐 " + pad, deck.deleting ? "이 핫큐를 지웁니다." : saved[i] === undefined ? "다시 틀 자리나 루프를 저장합니다." : "저장한 자리로 바로 넘어가 재생합니다.", { type: "hot", value: i },
            m.pads!, { up: { type: "endSlip", kind: "hot" }, face: pad, className: cn(style.pad, saved[i] !== undefined && style.lit), lamp: HOT_COLORS[i] }))}
        </div>}
        {m.bank && key("HOT CUE BANK", "핫큐 네 개씩 번갈아 봅니다.", { type: "bank" }, m.bank, { face: deck.bank ? "E–H" : "A–D", active: !!deck.bank })}
        <StageSheet name="left" title="큐와 재생 설정">
          <div className={style.auxKeys}>
            {staged && <>{m.jumps && trackSearch}{lock}{quantize}</>}
            {m.erase && key("CALL/DELETE", modern ? "핫큐를 지우거나 본체 점프 박 수를 바꿀 때 먼저 누릅니다." : "핫큐를 지울 때 먼저 누릅니다.", { type: "erase" }, m.erase,
              { face: <>CALL<br/>DELETE</>, active: deck.deleting })}
            <div className={cn(style.part, style.memory, !m.memory && style.smallOnly)} style={place(m.memory ?? m.screen)}>
              {([-1, 1] as const).map(d => key("CUE/LOOP CALL " + (d < 0 ? "이전" : "다음"), "저장한 큐로 이동하고, 루프 재생 중에는 길이를 조절합니다.", { type: "call", value: d }, m.screen,
                { face: deck.loop && deck.playing ? (d < 0 ? "1/2X" : "2X") : <>CALL<br/>{d < 0 ? "◀" : "▶"}</> }))}
              {key("DELETE", "불러온 메모리 큐를 지웁니다.", { type: "delete" }, m.screen, { face: "DEL" })}
              {key("MEMORY", "큐나 루프를 저장합니다.", { type: "memory" }, m.screen, { face: "MEM" })}
            </div>
            {key("SLIP", "잠깐 조작하는 동안에도 원래 곡이 흘러갑니다.", { type: "slip" }, m.slip ?? m.screen,
              { active: deck.slip, className: m.slip ? undefined : style.smallOnly })}
            <div className={cn(style.part, style.direction)} style={place(m.direction)}>
              {key("DIRECTION REV", "재생 방향을 뒤집습니다.", { type: "reverse" }, m.direction, { face: deck.reverse ? "FWD" : "REV", active: deck.reverse })}
              {m.slip && key("SLIP REV", "누르는 동안만 거꾸로 재생합니다.", { type: "slipReverse" }, m.direction,
                { up: { type: "endSlip", kind: "reverse" }, face: <>SLIP<br/>REV</>, active: deck.background?.kind === "reverse" })}
            </div>
            {key("TIME MODE/AUTO CUE", "시간 표시를 바꾸고, 1초 넘게 누르면 자동 큐를 켜거나 끕니다.", { type: "time" }, m.time,
              { face: <>TIME<br/>AUTO CUE</>, active: deck.autoCue, up: null, hold: "time" })}
          </div>
        </StageSheet>
        <StageSheet name="right" title="조그와 템포 설정">
          <div className={style.auxKeys}>
            {key("TEMPO RANGE", "페이더 범위를 바꿉니다.", { type: "range" }, m.range, { face: <>TEMPO<br/>{rangeLabel(deck.range)}</> })}
            {m.reset && key("TEMPO RESET", "원래 속도로 돌립니다.", { type: "reset" }, m.reset, { face: "RESET", active: deck.reset, lamp: "var(--hw-play)" })}
            {speedKey("brake", nexus ? "TOUCH" : "TOUCH / REL", deck.brake, m.brake)}
            {m.release && speedKey("releaseTime", "RELEASE", deck.release, m.release)}
            {key("ZOOM", "한 번씩 누르면 파형을 확대하고 마지막에는 축소합니다.", { type: "zoom", value: deck.zoom >= 4 ? 0.5 : deck.zoom * 2 }, m.zoom, { face: <>ZOOM<br/>{deck.zoom}×</>, className: style.knob })}
          </div>
        </StageSheet>
      </div>
    </div>
    {!staged && tracks}
  </div>;
}

function Arrow({ d }: { d: string }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" className={style.icon}><path d={d} fill="currentColor" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /></svg>;
}
