"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ChoiceGroup } from "@/components/ui/choice-group";
import { GUIDE_TRACKS } from "@/lib/guide-tracks";
import { StageMessage, useGuideStage } from "../../GuideStage";
import type { GuideToolProps } from "../types";
import { tempoStep } from "../cdj/deck";
import { Jog } from "../cdj/Jog";
import { Key } from "../cdj/Key";
import { gapPct, HOLD, levels, LIMIT, nextPair, PAIRS, press, push, start, type Level, type Pair } from "./match";
import { begin, best, firstLevel, launchText, outcome, passed, pauseForStage, QUESTIONS, tick, type Round } from "./practice";
import { goals, History, Meter, Summary, type Paint } from "./Display";
import { useDecks } from "./useDecks";
import hardware from "../hardware.module.css";
import style from "./match.module.css";

const steps = [
  { value: "phase", label: "박" }, { value: "tempo", label: "템포" },
  { value: "both", label: "박 + 템포" }, { value: "ear", label: "귀로만" },
] as const;
const listening = [
  { value: "both", label: "함께 듣기" }, { value: "split", label: "헤드폰: B는 오른쪽" },
] as const;
const STEP = tempoStep(6);

export function Beatmatch({ onMission, onResult, results = [] }: GuideToolProps) {
  const stage = useGuideStage();
  const staged = stage !== "inline";
  const [paused, setPaused] = useState(false);
  const [selected, select] = useState<Level | null>(null);
  const level = selected ?? firstLevel(results);
  const history = results.filter(r => r.level === level);
  const next = levels[levels.findIndex(item => item.id === level) + 1];
  const [pair, setPair] = useState<Pair>(PAIRS[0]!);
  const [balance, setBalance] = useState(0.5);
  const [split, setSplit] = useState(false);
  const [hint, setHint] = useState(false);
  const explained = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const indicator = useRef<SVGGElement>(null);
  const paint = useRef<Paint | null>(null);
  const hands = useRef({ jog: false, turned: false, tempo: false, angle: 0 });
  const round = useRef<Round | null>(null);
  // 프레임마다 바뀌는 박은 파형에만 그린다. 조작이 달라질 때만 React에 알려 준다.
  const [view, render] = useState<Round | null>(null);
  const [finished, setFinished] = useState<{ round: Round; record: boolean } | null>(null);
  const [pulses, setPulses] = useState("");
  const quiz = level === "tempo";
  const blind = level === "ear" && !view?.revealed;
  const match = view?.match ?? start(pair, level);
  const playing = match.mode === "play";
  const preview = match.mode === "preview";

  useEffect(() => {
    if (!hint) return;
    const timer = window.setTimeout(() => setHint(false), 4500);
    return () => window.clearTimeout(timer);
  }, [hint]);

  function award(r: Round, id: string) {
    if (r.missions.has(id) || r.level === "tempo" || r.revealed) return;
    r.missions.add(id);
    // 과제 알림도 귀로만 맞추는 동안에는 힌트가 된다.
    if (r.level !== "ear") onMission?.(id);
  }

  function clear() {
    round.current = null;
    setPaused(false);
    hands.current = { jog: false, turned: false, tempo: false, angle: 0 };
    indicator.current?.removeAttribute("transform");
    render(null);
    setFinished(null);
    setPulses("");
    setHint(false);
  }

  function finish(r: Round) {
    if (round.current !== r) return;
    engine.silence();
    clear();
    const { result, recordable } = outcome(r);
    const record = Boolean(onResult && recordable && best([...history, result]) === result);
    setFinished({ round: r, record });
    if (!recordable) return;
    if (r.level === "ear") {
      if (result.passed) r.missions.add("ear-pass");
      r.missions.forEach(id => onMission?.(id));
    }
    onResult?.(result);
  }

  const engine = useDecks(root, pair, round, balance, split, {
    interrupt(stageClosed) {
      const r = round.current;
      if (!r || r.feedback) return;
      if (!stageClosed) { clear(); return; }
      round.current = pauseForStage(r);
      hands.current.jog = hands.current.tempo = false;
      setPaused(true);
      render({ ...round.current });
    },
    update(r, seconds, delay) {
      if (!r.ready) {
        r.ready = true;
        render({ ...r });
      }
      tick(r, seconds, hands.current.jog || hands.current.tempo);
      const s = r.match;
      if (r.level === "tempo") {
        if (engine.silent || engine.failed) {
          const counts = [s.a, s.b].map(beat => Math.floor(beat) % 4 + 1);
          setPulses(`A · ${counts[0]}　 B · ${counts[1]}`);
        }
        return;
      }
      if (s.aligned) award(r, "align");
      if (s.recovered) award(r, "recover");
      if (s.held >= HOLD.both) award(r, "hold");
      if (passed(r)) finish(r);
      else paint.current?.(s, delay);
    },
  });

  function choose(to: Level, tracks = pair) {
    if (to === level && tracks === pair) return;
    engine.silence();
    clear();
    select(to);
    setPair(tracks);
  }
  function run(r: Round) {
    setPaused(false);
    round.current = r;
    select(r.level);
    setPair(r.pair);
    setFinished(null);
    setPulses("");
    render({ ...r });
    engine.play(r.pair);
  }
  function answer(faster: boolean) {
    const r = round.current;
    if (!r?.ready || r.feedback) return;
    engine.beforePress(r);
    engine.silence();
    const gap = gapPct(r.match);
    const right = faster === (gap > 0);
    r.answered++;
    if (right) r.correct++;
    r.feedback = `${right ? "맞았습니다." : "틀렸습니다."} B가 ${Math.abs(gap).toFixed(1)}% ${gap > 0 ? "빠릅니다." : "느립니다."}`;
    if (r.answered === QUESTIONS) finish(r);
    else render({ ...r });
  }
  function stop() {
    const r = round.current;
    if (!r) return;
    if (r.ready && !r.feedback) engine.beforePress(r);
    finish(r);
  }
  function nextQuestion() {
    const r = round.current;
    if (!r?.feedback) return;
    const { pair, gap } = r.questions[r.answered];
    run({ ...r, ready: false, cut: true, feedback: "", pair, match: start(pair, "tempo", gap) });
  }

  function key(action: "play" | "cue" | "release") {
    const r = round.current;
    if (!r?.ready || r.level === "tempo") return;
    const delay = engine.beforePress(r);
    if (round.current !== r) return;
    const prev = r.match;
    const s = r.match = press(prev, action, delay);
    engine.sync(r);
    if (s.mode === "play" && prev.mode !== "play") {
      r.firstOffset ??= s.offset;
      if (Math.abs(s.offset) <= LIMIT.launchPct + 1e-8) award(r, "launch");
    }
    render({ ...r });
  }
  useEffect(() => {
    function play(e: KeyboardEvent) {
      if (round.current?.match.mode === "preview" && e.code === "KeyP" && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        key("play");
      }
    }
    window.addEventListener("keydown", play);
    return () => window.removeEventListener("keydown", play);
  });
  function nudge(turns: number) {
    const r = round.current;
    if (r?.match.mode !== "play") return;
    const h = hands.current;
    if (!h.jog || !h.turned) r.nudges++;
    h.turned = true;
    r.match = push(r.match, turns);
    h.angle += 360 * turns;
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      indicator.current?.setAttribute("transform", `rotate(${h.angle} 120 120)`);
  }
  function changeTempo(value: number) {
    const r = round.current;
    if (!r?.ready || r.level === "phase") return;
    r.match = { ...r.match, tempo: Math.max(-6, Math.min(6, Number(value.toFixed(2)))), held: 0 };
    render({ ...r });
  }
  function reveal() {
    const r = round.current;
    if (!r) return;
    r.revealed = true;
    render({ ...r });
  }

  const state = finished ? "result" : view ? "playing" : "start";
  useEffect(() => {
    if (stage === "open" && document.activeElement === document.body && root.current?.closest("dialog:modal")) {
      root.current.querySelector<HTMLButtonElement>("[data-action]")?.focus({ preventScroll: true });
    }
  }, [stage, state]);
  const help = !view ? goals[level] : !view.ready ? "곡을 준비하고 있습니다."
    : quiz ? view.feedback || `${view.answered + 1} / ${QUESTIONS}문제 · B가 더 빠른가요, 느린가요?`
      : preview ? "누른 채 PLAY로 끌거나 P를 눌러 이어 가세요."
        : !playing ? "A의 킥에 맞춰 PLAY를 누르세요. CUE를 누르는 동안 B가 들립니다."
          : blind ? "두 킥이 붙으면 손을 떼고 들어 보세요." : launchText(match.offset);
  const audioIssue = engine.failed || engine.silent;
  const switchPair = () => choose(level, nextPair(pair, Math.random()));
  const startButton = view ? <>
    {paused && <Button type="button" onClick={() => { if (round.current) run(round.current); }}>이어 하기</Button>}
    <Button type="button" data-action="" variant="secondary" onClick={stop}>그만하기</Button>
  </> : !finished && <Button type="button" data-action="" onClick={() => run(begin(level, pair))}>시작하기</Button>;
  const switchButton = !quiz && !view && <Button type="button" variant="secondary" onClick={switchPair}>곡 바꾸기</Button>;
  const tracks = !quiz && <div className={style.tracks}>
    <span>A · {GUIDE_TRACKS[pair[0]].title}</span>
    <span>B · {GUIDE_TRACKS[pair[1]].title}</span>
  </div>;
  const revealButton = view && blind && <Button type="button" variant="secondary" onClick={reveal}>화면으로 확인</Button>;
  const message = paused ? "이어 하기를 누르면 멈춘 곳부터 시작합니다."
    : hint ? "이어폰을 끼면 양쪽이 나뉘어 들립니다."
      : view?.revealed ? "화면을 확인해 이번 판은 기록하지 않습니다."
        : audioIssue && view?.ready && !quiz ? (engine.failed ? "곡을 받지 못했습니다. " : "소리를 쓸 수 없습니다. ") + (blind ? "화면으로 확인해 보세요." : "화면으로 연습하세요.")
          : help;
  return <div data-state={state} className={`${style.panel} ${hardware.hardware} bg-panel`} ref={root} onPointerUp={engine.prime} onKeyUp={engine.prime}>
    {(!staged || !view) && <ChoiceGroup label="연습 단계" labelHidden variant="segment" options={steps} value={level} onChange={choose} />}
    {staged && !finished ? <>
      <StageMessage><p role="status">{message}</p></StageMessage>
      <div className={style.actions}>
        {tracks || <b>템포</b>}
        {switchButton}{revealButton}{startButton}
      </div>
    </> : <div className={style.row}>
      <b>{levels.find(item => item.id === level)?.title}</b>
      {startButton}
    </div>}
    {finished ? <>
      <Summary {...finished} />
      <div className={style.buttons}>
        <Button type="button" data-action="" onClick={() => run(begin(level, pair))}>다시 하기</Button>
        <Button type="button" variant="secondary" onClick={switchPair}>곡 바꾸기</Button>
        {next && <Button type="button" variant="secondary" onClick={() => choose(next.id)}>다음 단계</Button>}
      </div>
    </> : <>
      {!staged && <>
        {!quiz && <div className={style.row}>{tracks}{switchButton}</div>}
        <div className={style.row}><p role="status">{help}</p>{revealButton}</div>
        {view?.revealed && <p role="status">화면을 확인해 이번 판은 기록하지 않습니다.</p>}
        {audioIssue && view?.ready && <p role="status">
          {engine.failed ? "곡을 받지 못했습니다." : "소리를 쓸 수 없습니다."} {blind ? "화면으로 확인해 보세요." : "화면으로 연습하세요."}
        </p>}
      </>}
      {quiz ? view && <>
        {audioIssue && !view.feedback && <b className={style.pulses}>{pulses}</b>}
        <div className={style.buttons}>
          {view.feedback ? <Button type="button" onClick={nextQuestion}>다음 문제</Button> : <>
            <Button type="button" variant="secondary" disabled={!view.ready} onClick={() => answer(true)}>B가 빠릅니다</Button>
            <Button type="button" variant="secondary" disabled={!view.ready} onClick={() => answer(false)}>B가 느립니다</Button>
          </>}
        </div>
      </> : <>
        {!blind && <Meter key={`${pair.join("-")}-${level}-${Boolean(view)}`} pair={pair} initial={match} paint={paint} goal={HOLD[level]} />}
        <div className={style.controls}>
          <fieldset disabled={!view?.ready} className={style.keys} aria-label="B 재생">
            <Key name="CUE" down={() => key("cue")} up={() => key("release")} active={preview}
              slide={{ to: "PLAY", press: () => key("play") }}>CUE</Key>
            <Key name="PLAY" down={() => key("play")} up={() => {}} active={playing}>PLAY</Key>
          </fieldset>
          <fieldset disabled={!playing || paused} className={style.wheel}>
            <Jog label="B 조그 바깥쪽" mode="B" indicator={indicator} turn={nudge}
              touch={() => { hands.current.jog = true; hands.current.turned = false; }}
              lift={() => { hands.current.jog = false; }} />
          </fieldset>
          <fieldset className={style.tempo} disabled={level === "phase" || !view?.ready} aria-label="B 템포">
            TEMPO
            <Button type="button" variant="secondary" aria-label="템포 0.02% 내리기" onClick={() => changeTempo(match.tempo - STEP)}>−</Button>
            <input type="range" min={-6} max={6} step={STEP} value={match.tempo} aria-label="TEMPO"
              aria-valuetext={match.tempo.toFixed(2) + "%"} onChange={e => changeTempo(e.target.valueAsNumber)}
              onPointerDown={e => {
                if (level === "phase" || !view?.ready || e.button !== 0) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                hands.current.tempo = true;
              }}
              onLostPointerCapture={() => { hands.current.tempo = false; }}
              onDoubleClick={() => changeTempo(0)} />
            <Button type="button" variant="secondary" aria-label="템포 0.02% 올리기" onClick={() => changeTempo(match.tempo + STEP)}>+</Button>
            <b>{level === "phase" ? "고정" : `${match.tempo >= 0 ? "+" : ""}${match.tempo.toFixed(2)}%`}</b>
          </fieldset>
        </div>
      </>}
      <div className={style.listen}>
        <ChoiceGroup label="듣는 방법" labelHidden variant="segment" options={listening} value={split ? "split" : "both"}
          onChange={value => {
            setSplit(value === "split");
            setHint(value === "split" && !explained.current);
            if (value === "split") explained.current = true;
          }} />
        <label>A<input type="range" aria-label="A와 B의 소리 비율" min={0} max={100} value={Math.round(balance * 100)}
          aria-valuetext={`A ${Math.round((1 - balance) * 100)}%, B ${Math.round(balance * 100)}%`}
          onChange={e => setBalance(e.target.valueAsNumber / 100)} />B</label>
      </div>
      {!staged && hint && <p role="status">이어폰을 끼면 양쪽이 나뉘어 들립니다.</p>}
    </>}
    {(!staged || finished) && !view && <History results={history} />}
  </div>;
}
