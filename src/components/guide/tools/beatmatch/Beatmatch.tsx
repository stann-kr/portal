"use client";

import { useEffect, useRef, useState } from "react";
import { Shuffle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChoiceGroup } from "@/components/ui/choice-group";
import { KEY_CLASS } from "@/components/ui/plate";
import { GUIDE_TRACKS } from "@/lib/guide-tracks";
import type { GuideToolProps } from "../types";
import { Jog, Tempo } from "../cdj/Jog";
import { TrackPlayer, type PlayerState } from "../cdj/track-player";
import { useTransport } from "../cdj/useTransport";
import { drawStrip, loadWave } from "../cdj/wave";
import { advance, close, grooveOf, inGroove, nextPair, PAIRS, phase, push, start, type Match, type Pair } from "./match";
import hardware from "../hardware.module.css";
import style from "./match.module.css";

const choices = [
  { value: "A", label: "A만" }, { value: "B", label: "B만" }, { value: "both", label: "함께 듣기" },
] as const;

type Decks = readonly [TrackPlayer, TrackPlayer];

export function Beatmatch({ onMission }: GuideToolProps) {
  const [pair, setPair] = useState<Pair>(PAIRS[0]!);
  const state = useRef<Match | null>(null);
  const decks = useRef<Decks | null>(null);
  const waves = useRef<(Uint8Array | null)[]>([null, null]);
  const root = useRef<HTMLDivElement>(null);
  const indicator = useRef<SVGGElement>(null);
  const meter = useRef<HTMLDivElement>(null);
  const [loads, setLoads] = useState<readonly [PlayerState, PlayerState]>(["loading", "loading"]);
  const [seen, setSeen] = useState(false);
  const [running, setRunning] = useState(false);
  const [show, setShow] = useState(true);
  const [listen, setListen] = useState<typeof choices[number]["value"]>("both");
  const [tempo, setTempo] = useState(0);
  const [tip, setTip] = useState("A는 나가는 곡입니다. B의 클랩이나 하이햇을 따라 두 킥의 간격을 들어 보세요.");
  const [a, b] = [GUIDE_TRACKS[pair[0]]!, GUIDE_TRACKS[pair[1]]!];

  function paint() {
    if (!meter.current) return;
    const s = state.current;
    const canvases = meter.current.querySelectorAll("canvas");
    canvases.forEach((canvas, i) => drawStrip(canvas, waves.current[i] ?? null, s ? (i ? s.b : s.a) : 0,
      (beat) => inGroove(pair[i]!, beat), i ? "top" : "bottom"));
    const output = meter.current.querySelector("output");
    if (!output) return;
    const text = !s ? "시작해서 비교하세요."
      : `${close(s) ? "두 박이 붙었습니다." : phase(s) > 0 ? "B가 앞섭니다." : "B가 뒤처집니다."}  ${Math.min(20, Math.floor(s.held))} / 20초`;
    if (output.textContent !== text) output.textContent = text;
  }
  const latestPaint = useRef(paint);
  useEffect(() => { latestPaint.current = paint; });

  useEffect(() => {
    const own: Decks = [
      new TrackPlayer((next) => setLoads(([, other]) => [next, other]), 0.7),
      new TrackPlayer((next) => setLoads(([other]) => [other, next]), 0.7),
    ];
    decks.current = own;
    // 화면에 처음 보일 때 곡을 받기 시작한다(숨은 단계에서는 받지 않는다).
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      setSeen(true);
    });
    if (root.current) observer.observe(root.current);
    return () => { observer.disconnect(); own.forEach((deck) => deck.dispose()); };
  }, []);
  useEffect(() => {
    if (!seen) return;
    pair.forEach((track, i) => decks.current?.[i]?.load(track, grooveOf(track)));
  }, [seen, pair]);
  useEffect(() => {
    let live = true;
    waves.current = [null, null];
    pair.forEach((track, i) => loadWave(GUIDE_TRACKS[track]!).then((wave) => {
      if (!live) return;
      waves.current[i] = wave;
      latestPaint.current();
    }, () => undefined));
    return () => { live = false; };
  }, [pair]);
  // 멈추거나 곡을 바꾸면 화면도 처음 상태로 돌아간다.
  useEffect(() => { latestPaint.current(); }, [show, running]);

  const { wake, prime, silent } = useTransport({
    frame(seconds, audio) {
      if (!state.current || !decks.current) return false;
      const prev = state.current;
      // 두 곡이 모두 준비되면 함께 출발한다. 받지 못한 곡이 있으면 화면만 움직인다.
      const waiting = decks.current.some((deck) => deck.state === "loading");
      const s = state.current = advance(prev, waiting ? 0 : seconds);
      if (audio) decks.current.forEach((deck, i) => {
        const track = pair[i]!;
        deck.sync(audio, {
          on: !waiting && listen !== (i ? "A" : "B"), follow: false, loop: grooveOf(track), beat: inGroove(track, i ? s.b : s.a),
          rate: i ? (1 + s.tempo / 100) * (1 + s.bend) : 1,
        });
      });
      if (!prev.aligned && s.aligned) onMission?.("align");
      if (prev.held < 20 && s.held >= 20) onMission?.("hold");
      if (!prev.recovered && s.recovered) onMission?.("recover");
      paint();
      return true;
    },
    silence() { decks.current?.forEach((deck) => deck.stop()); },
    interrupt() { state.current = null; setRunning(false); },
  });
  function toggle() {
    if (running) {
      state.current = null;
      setRunning(false);
      setTip("다시 시작하면 B의 출발 위치가 바뀝니다. 곡 바꾸기를 누르면 템포부터 새로 맞춥니다.");
      return;
    }
    if (loads.includes("failed")) pair.forEach((track, i) => decks.current?.[i]?.load(track, grooveOf(track)));
    state.current = { ...start(pair, Math.random()), tempo };
    setRunning(true);
    setTip("B가 늦으면 바깥쪽을 시계 방향으로, 앞서면 반대로 돌립니다.");
    wake();
  }
  function change() {
    state.current = null;
    setRunning(false);
    setTempo(0);
    setPair(nextPair(pair, Math.random()));
    setTip("새 곡입니다. 시작하고 B가 빠른지 느린지부터 들어 보세요.");
  }
  const angle = useRef(0);
  function nudge(turns: number) {
    if (!state.current) { setTip("시작하기를 누르고 B의 박을 움직여 보세요."); return; }
    state.current = push(state.current, turns);
    angle.current += 360 * turns;
    indicator.current?.setAttribute("transform", `rotate(${angle.current} 120 120)`);
    setTip("다시 앞서면 TEMPO를 위로, 계속 늦으면 아래로 조금 옮깁니다.");
  }
  const now = b.bpm * (1 + tempo / 100);
  const status = loads.includes("failed") ? "곡을 불러오지 못했습니다. 멈췄다가 시작하면 다시 받습니다."
    : silent ? "소리를 쓸 수 없습니다. 화면으로 박을 확인하세요."
      : running && loads.includes("loading") ? "두 곡을 불러오는 중입니다. 다 받으면 바로 시작합니다." : tip;
  return <div className={`${style.panel} ${hardware.hardware} bg-panel`} ref={root} onPointerUp={prime} onKeyUp={prime}>
    <div className={style.actions}>
      <button type="button" className="bg-primary text-primary-foreground" onClick={toggle}>{running ? "멈추기" : "시작하기"}</button>
      <ChoiceGroup variant="segment" label="들을 곡" labelHidden options={choices} value={listen} onChange={setListen} />
    </div>
    <div className={style.tracks}>
      <dl>
        <div><dt>A · 나가는 곡</dt><dd>{a.title}</dd></div>
        <div><dt>B · 맞출 곡</dt><dd>{b.title}</dd></div>
      </dl>
      <Button type="button" variant="secondary" onClick={change}><Shuffle className="size-3.5" strokeWidth={1.6} aria-hidden="true" />곡 바꾸기</Button>
    </div>
    <div className={style.display}>
      <p role="status">{status}</p>
      <button type="button" className={KEY_CLASS} aria-expanded={show} onClick={() => setShow(!show)}>
        {show ? "화면 가리기" : "화면으로 확인"}
      </button>
    </div>
    {show && <div className={style.meter} ref={meter}>
      <canvas role="img" aria-label="A 파형" />
      <canvas role="img" aria-label="B 파형" />
      <div><span>A {a.bpm.toFixed(2)} · B {now.toFixed(2)} BPM · {Math.abs(now - a.bpm) < 0.02 ? "같은 템포" : now > a.bpm ? "B가 빠름" : "B가 느림"}</span>
        <output /></div>
    </div>}
    <div className={style.controls}>
      <Jog label="B 조그 바깥쪽" mode="B" indicator={indicator} turn={nudge} />
      <div>
        <Tempo value={tempo} change={value => {
          setTempo(value);
          if (state.current) state.current = { ...state.current, tempo: value, held: 0 };
          setTip("조그로 박을 붙이고 손을 뗍니다. 간격이 다시 벌어지는지 들어 보세요.");
        }} />
        <b>{tempo >= 0 ? "+" : ""}{tempo.toFixed(2)}%</b>
      </div>
    </div>
  </div>;
}
