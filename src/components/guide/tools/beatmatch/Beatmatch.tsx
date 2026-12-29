"use client";

import { useRef, useState } from "react";
import { ChoiceGroup } from "@/components/ui/choice-group";
import { KEY_CLASS } from "@/components/ui/plate";
import type { GuideToolProps } from "../types";
import { Jog, Tempo } from "../cdj/Jog";
import { Player } from "../cdj/sound";
import { useTransport } from "../cdj/useTransport";
import { advance, bpm, close, phase, push, reference, start, type Match } from "./match";
import style from "./match.module.css";

const choices = [
  { value: "A", label: "A만" }, { value: "B", label: "B만" }, { value: "both", label: "함께 듣기" },
] as const;

const kicks = Array.from({ length: 9 * 40 }, (_, i) => {
  const h = Math.round(17 * Math.exp(-(i % 40) / 9) * (0.65 + 0.35 * Math.cos(i * Math.PI / 2)));
  return `M${i} ${-h}v${2 * h}`;
}).join("");

function paint(meter: HTMLDivElement | null, s: Match) {
  if (!meter) return;
  for (const track of ["a", "b"] as const) {
    meter.querySelector("[data-" + track + "]")?.setAttribute("transform", `translate(${-40 * (s[track] % 1)})`);
  }
  const status = meter.querySelector("output");
  const position = close(s) ? "두 박이 붙었습니다." : phase(s) > 0 ? "B가 앞섭니다." : "B가 뒤처집니다.";
  const text = position + "  " + Math.min(20, Math.floor(s.held)) + " / 20초";
  if (status && status.textContent !== text) status.textContent = text;
}

export function Beatmatch({ onMission }: GuideToolProps) {
  const state = useRef<Match | null>(null);
  const audioA = useRef<Player | null>(null);
  const audioB = useRef<Player | null>(null);
  const indicator = useRef<SVGGElement>(null);
  const meter = useRef<HTMLDivElement>(null);
  const [running, setRunning] = useState(false);
  const [show, setShow] = useState(false);
  const [listen, setListen] = useState<typeof choices[number]["value"]>("both");
  const [tempo, setTempo] = useState(0);
  const [base, setBase] = useState<number | null>(null);
  const [tip, setTip] = useState("A는 나가는 곡입니다. B의 하이햇을 따라 두 킥의 간격을 들어 보세요.");
  const { wake, silent } = useTransport({
    frame(seconds, audio) {
      if (!state.current) return false;
      const prev = state.current;
      const s = state.current = advance(prev, seconds);
      if (audio) {
        audioA.current ??= new Player();
        audioB.current ??= new Player();
        audioA.current.sync(audio, "A", s.a, reference / 60, listen === "B");
        audioB.current.sync(audio, "B", s.b, bpm(s) * (1 + s.bend) / 60, listen === "A");
      }
      if (!prev.aligned && s.aligned) onMission?.("align");
      if (prev.held < 20 && s.held >= 20) onMission?.("hold");
      if (!prev.recovered && s.recovered) onMission?.("recover");
      paint(meter.current, s);
      return true;
    },
    silence() { audioA.current?.stop(); audioB.current?.stop(); },
    interrupt() { state.current = null; setRunning(false); },
  });
  function toggle() {
    if (running) {
      state.current = null;
      setRunning(false);
      setTip("다시 시작하면 B의 빠르기와 출발 위치가 바뀝니다.");
      return;
    }
    const s = state.current = { ...start(Math.random(), Math.random()), tempo };
    setBase(s.base);
    setRunning(true);
    setTip("B가 늦으면 바깥쪽을 시계 방향으로, 앞서면 반대로 돌립니다.");
    wake();
  }
  const angle = useRef(0);
  function nudge(turns: number) {
    if (!state.current) { setTip("시작하기를 누르고 B의 박을 움직여 보세요."); return; }
    state.current = push(state.current, turns);
    angle.current += 360 * turns;
    indicator.current?.setAttribute("transform", `rotate(${angle.current} 120 120)`);
    setTip("다시 앞서면 TEMPO를 위로, 계속 늦으면 아래로 조금 옮깁니다.");
  }
  const b = base === null ? null : base * (1 + tempo / 100);
  return <div className={style.panel + " bg-panel"}>
    <div className={style.actions}>
      <button type="button" className="bg-primary text-primary-foreground" onClick={toggle}>{running ? "멈추기" : "시작하기"}</button>
      <ChoiceGroup variant="segment" label="들을 곡" labelHidden options={choices} value={listen} onChange={setListen} />
    </div>
    <div className={style.display}>
      <p role="status">{silent ? "소리를 쓸 수 없습니다. 화면으로 박을 확인하세요." : tip}</p>
      <button type="button" className={KEY_CLASS} aria-expanded={show} onClick={() => setShow(!show)}>
        {show ? "화면 가리기" : "화면으로 확인"}
      </button>
    </div>
    {show && <div className={style.meter} ref={meter}>
      {(["A", "B"] as const).map(track => <div key={track}>
        <b>{track} {track === "A" ? reference.toFixed(2) : b?.toFixed(2) ?? "—"}</b>
        <svg viewBox="0 -18 320 36" preserveAspectRatio="none" aria-label={track + " 킥 파형"}>
          <path data-a={track === "A" ? "" : undefined} data-b={track === "B" ? "" : undefined} d={kicks} stroke="currentColor" />
          <path d="M160 -18v36" stroke="var(--color-highlight)" strokeWidth="2" />
        </svg>
      </div>)}
      <div><span>{b === null ? "BPM" : Math.abs(b - reference) < 0.005 ? "거의 같은 템포" : b > reference ? "B가 빠릅니다." : "B가 느립니다."}</span>
        <output>{running ? "" : "시작해서 비교하세요."}</output></div>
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
