import { useCallback, useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { StageMessage, useGuideStage } from "../../GuideStage";
import { GUIDE_TRACKS } from "@/lib/guide-tracks";
import { drawStrip, loadWave } from "../cdj/wave";
import type { PracticeResult } from "../types";
import { bpm, close, heardA, HOLD, inGroove, LIMIT, phase, type Match, type Pair } from "./match";
import { advice, best, feel, launchText, outcome, type Round } from "./practice";
import style from "./match.module.css";

export type Paint = (s: Match, delay: number) => void;
export function Meter({ pair, initial, paint, goal }: {
  pair: Pair; initial: Match; paint: Ref<Paint>; goal: number;
}) {
  const root = useRef<HTMLDivElement>(null);
  const waves = useRef<(Uint8Array | null)[]>([]);
  const current = useRef({ s: initial, delay: 0 });
  const draw = useCallback((s: Match, delay: number) => {
    const element = root.current;
    if (!element) return;
    current.current = { s, delay };
    const a = heardA(s, delay);
    const b = Math.max(0, s.b - delay * bpm(s) / 60);
    const heard = { ...s, a, b };
    element.querySelectorAll("canvas").forEach((canvas, i) => {
      if (canvas.clientWidth) drawStrip(canvas, waves.current[i] ?? null, i ? b : a,
        beat => inGroove(pair[i]!, beat), i ? "top" : "bottom");
    });
    const output = element.querySelector("output");
    if (!output) return;
    const text = s.mode === "cue" ? "B가 큐에서 기다립니다." : s.mode === "preview" ? "B를 미리 듣고 있습니다."
      : `${close(heard) ? "두 박이 붙었습니다." : phase(heard) > 0 ? "B가 앞섭니다." : "B가 뒤처집니다."}  ${Math.floor(s.held)} / ${goal}초`;
    if (output.textContent !== text) output.textContent = text;
  }, [goal, pair]);
  useImperativeHandle(paint, () => draw);
  useEffect(() => {
    let live = true;
    waves.current = [];
    const redraw = () => draw(current.current.s, current.current.delay);
    const observer = new ResizeObserver(redraw);
    root.current?.querySelectorAll("canvas").forEach(canvas => observer.observe(canvas));
    pair.forEach((track, i) => loadWave(GUIDE_TRACKS[track]!).then(wave => {
      if (!live) return;
      waves.current[i] = wave;
      redraw();
    }, () => undefined));
    return () => { live = false; observer.disconnect(); };
  }, [draw, pair]);
  const now = bpm(initial);
  return <div className={style.meter} ref={root}>
    <canvas role="img" aria-label="A 파형" />
    <canvas role="img" aria-label="B 파형" />
    <div>
      <span>A {initial.reference.toFixed(2)} · B {now.toFixed(2)} BPM</span>
      <span>{Math.abs(now - initial.reference) < LIMIT.tempoBpm ? "같은 템포" : now > initial.reference ? "B가 빠름" : "B가 느림"}</span>
      <output />
    </div>
  </div>;
}

const seconds = (n: number) => `${n.toFixed(1)}초`;
const drift = (r: PracticeResult) => Number.isFinite(r.detail.driftPct) ? `${r.detail.driftPct.toFixed(1)}%` : "—";
export function History({ results }: { results: readonly PracticeResult[] }) {
  const top = best(results);
  if (!results.length) return null;
  return <div className={style.history}>
    <span>{top ? `최고 ${seconds(top.seconds)} · 어긋남 ${drift(top)}` : "아직 통과한 기록이 없습니다."}</span>
    <div className={style.row}>
      <span>최근 {Math.min(10, results.length)}판</span>
      <ol aria-label="최근 기록 · 오른쪽이 최신, 점은 통과, 막대는 어긋남">
        {results.slice(0, 10).reverse().map((r, i) => {
          const label = `${r.passed ? "통과" : "미통과"} · ${seconds(r.seconds)} · 어긋남 ${drift(r)}`;
          return <li key={i} title={label}>
            <span className="sr-only">{label}</span>
            <i data-pass={r.passed} />
            <span style={{ height: 2 + (r.detail.driftPct ?? 0) * 0.36 }} />
          </li>;
        })}
      </ol>
      <span>점은 통과 · 막대는 어긋남</span>
    </div>
  </div>;
}

function Trace({ round }: { round: Round }) {
  const { elapsed, points } = round;
  if (points.length < 2) return null;
  const path = points.map(({ time, offset, cut }, i) => {
    const jump = i === 0 || cut || Math.abs(points[i - 1].offset - offset) > 50;
    return `${jump ? "M" : "L"}${(time / elapsed * 600).toFixed(2)} ${(50 - offset).toFixed(2)}`;
  }).join(" ");
  return <figure className={style.trace}>
    <figcaption>B 앞섬<span>일치</span>B 뒤처짐</figcaption>
    <svg viewBox="0 0 600 100" preserveAspectRatio="none" role="img" aria-label={`시작부터 ${seconds(elapsed)}까지 박 차이`}>
      <path d="M0 50H600" stroke="var(--hw-line)" vectorEffect="non-scaling-stroke" />
      <path d={path} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  </figure>;
}

export function Summary({ round, record }: { round: Round; record: boolean }) {
  const staged = useGuideStage() === "open";
  const { result, recordable } = outcome(round);
  const { correct, questions, tempoGapPct, driftPct } = result.detail;
  const quiz = round.level === "tempo";
  const launched = round.firstOffset !== undefined;
  return <div className={style.summary}>
    <div className={style.row} role="status">
      <b>{round.revealed ? "화면 확인 · 기록 제외" : result.passed ? "통과" : "연습 종료"}</b>
      {record && <strong>새 최고 기록</strong>}
      {quiz && <b>{questions}문제 중 {correct}개 정답</b>}
      {!recordable && !round.revealed && <span>B를 1초 이상 재생하면 기록에 남습니다.</span>}
    </div>
    {round.feedback && <p>{round.feedback}</p>}
    <dl>
      <div><dt>걸린 시간</dt><dd>{seconds(result.seconds)}</dd></div>
      {!quiz && <>
        <div><dt>평균 박 차이</dt><dd>{round.measured ? `${drift(result)} · ${feel(driftPct)}` : "—"}</dd></div>
        <div><dt>템포 차이</dt><dd>{tempoGapPct.toFixed(2)}%</dd></div>
      </>}
    </dl>
    {!quiz && launched && <p>첫 출발 · {launchText(round.firstOffset!)}</p>}
    {!quiz && <Trace round={round} />}
    {staged ? <StageMessage><p role="status">{advice(result, round.match, launched)}</p></StageMessage>
      : <p className={style.advice}>{advice(result, round.match, launched)}</p>}
  </div>;
}

export const goals = {
  phase: `템포는 미리 맞췄습니다. 조그로 박을 붙이고 손을 떼고 ${HOLD.phase}초 유지하세요.`,
  tempo: "두 곡이 함께 출발합니다. B가 빠른지 느린지 다섯 번 중 네 번 맞혀 보세요.",
  both: `TEMPO로 빠르기를 맞추고 조그로 박을 붙인 뒤 ${HOLD.both}초 유지하세요.`,
  ear: `귀로만 박과 템포를 맞춰 ${HOLD.ear}초 유지하세요. 화면을 확인하면 기록이 남지 않습니다.`,
};
