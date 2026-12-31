"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Play, Shuffle, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { GUIDE_TRACKS } from "@/lib/guide-tracks";
import { cn } from "@/lib/utils";
import { useGuideStage } from "../../GuideStage";
import type { GuideToolProps } from "../types";
import { CountChoice, useCountMode } from "./CountChoice";
import { PracticeWave, TrackStatus } from "./PracticeWave";
import { usePracticeTracks } from "./usePracticeTracks";
import style from "./practice.module.css";
import { PHRASE_TARGET_BEAT, PHRASE_TOTAL_BEATS, evaluatePhraseHit, formatPhraseCount } from "./logic";

const questions = GUIDE_TRACKS.map((song, track) => song.sections.map((section) => {
  const start = section.start - PHRASE_TARGET_BEAT;
  return [{ track, section, start, end: start + PHRASE_TOTAL_BEATS }] as const;
}));
type Question = typeof questions[number][number];

export function PhraseTool({ onMission }: GuideToolProps) {
  const closed = useGuideStage() === "closed";
  const choice = useCountMode();
  const [hidden, setHidden] = useState(false);
  const [beat, setBeat] = useState(0);
  const [answer, setAnswer] = useState<number | "missed" | null>(null);
  const answered = useRef(false);
  const tapButton = useRef<HTMLButtonElement>(null);
  const resetBeat = useCallback(() => setBeat(0), []);
  const { root, clips, select, phase, stop, start: begin, heardBeat, waves, status } =
    usePracticeTracks(questions[0]![0]!, resetBeat, closed);
  const [{ track, section, start }] = clips;
  const song = GUIDE_TRACKS[track]!;
  const active = phase !== "idle";
  const count = formatPhraseCount(beat, choice.mode);
  const result = typeof answer === "number" ? evaluatePhraseHit(answer, choice.mode) : null;

  function choose(next: Question) {
    stop();
    select(next);
    setAnswer(null);
  }

  function shuffle() {
    const nextTrack = (track + 1 + Math.floor(Math.random() * (questions.length - 1))) % questions.length;
    const others = questions[nextTrack]!.filter(([clip]) => clip.section.kind !== section.kind);
    choose(others[Math.floor(Math.random() * others.length)]!);
  }

  function play(next: Question) {
    choose(next);
    answered.current = false;
    let last = -1;
    void begin((position) => {
      const whole = Math.floor(position);
      if (last !== whole) {
        last = whole;
        setBeat(whole);
      }
      if (position >= PHRASE_TOTAL_BEATS && !answered.current) setAnswer("missed");
    });
  }

  function tap() {
    const actual = heardBeat();
    if (actual === undefined || answered.current) return;
    answered.current = true;
    setAnswer(actual);
    if (evaluatePhraseHit(actual, choice.mode).hit) onMission?.(hidden ? "phrase-hidden" : "phrase-visible");
  }

  useEffect(() => {
    if (phase === "playing" && (document.activeElement === document.body || root.current?.contains(document.activeElement))) {
      tapButton.current?.focus({ preventScroll: true });
    }
  }, [phase, root]);

  return (
    <div ref={root} data-run={active ? "playing" : "idle"} className={cn(style.root, style.phrase, "@container flex w-full min-w-0 flex-col gap-3 bg-panel p-3 text-foreground @min-[480px]:p-4")}>
      <div className={cn(style.songs, "flex flex-wrap items-center gap-2")}>
        <NativeSelect aria-label="프레이즈 연습 곡" value={track} className="h-11 min-w-0 max-w-full flex-auto px-3 text-ui"
          onChange={(event) => choose(questions[Number(event.target.value)]![0]!)}>
          {GUIDE_TRACKS.map((item, index) => (
            <option key={item.slug} value={index}>{item.title} · {item.bpm} BPM</option>
          ))}
        </NativeSelect>
        <Button type="button" variant="secondary" aria-label="다른 곡으로" onClick={shuffle}>
          <Shuffle className="size-3.5" aria-hidden="true" /><span>다른 곡으로</span>
        </Button>
      </div>
      <div className={cn(style.wave, "relative h-14 bg-background")}>
        {hidden ? (
          <div className="flex h-full items-center justify-center text-ui text-muted-foreground">파형과 바뀌는 자리를 가렸습니다.</div>
        ) : (
          <>
            <PracticeWave wave={waves[0]} start={0} end={song.beats} />
            {song.sections.map((part) => (
              <div key={part.start} aria-hidden="true"
                className={cn("absolute inset-y-0 border-l border-foreground/40", part === section && "border-foreground bg-foreground/10")}
                style={{ left: `${part.start / song.beats * 100}%`, width: `${(part.end - part.start) / song.beats * 100}%` }} />
            ))}
            <div aria-hidden="true" className="absolute inset-y-0 w-0.5 bg-highlight" style={{ left: `${(start + beat) / song.beats * 100}%` }} />
          </>
        )}
      </div>
      <div role="group" aria-label="구간을 누르면 변화 8마디 앞부터 재생합니다" className={cn(style.sections, "grid grid-cols-2 gap-1 @min-[480px]:flex")}>
        {questions[track]!.map((question, index) => {
          const part = question[0].section;
          const selected = part === section;
          return (
            <Button type="button" key={part.start} aria-pressed={selected} onClick={() => play(question)}
              variant={selected ? "default" : "secondary"} className="h-auto min-h-11 flex-1 flex-col gap-0 px-2 py-1">
              {hidden ? `구간 ${String.fromCharCode(65 + index)}` : (
                <>{part.kind}<span className="text-xs font-normal tabular-nums">{part.start / 4 + 1}–{part.end / 4}마디</span></>
              )}
            </Button>
          );
        })}
      </div>
      <p className="text-ui text-secondary-foreground">
        구간을 누르면 변화 8마디 앞부터 재생합니다. {!hidden && `${section.start / 4 + 1}마디 첫 박에 ${section.change}.`}
      </p>
      <CountChoice {...choice} />
      <div className={cn(style.actions, "flex flex-wrap items-center gap-2")}>
        <Button type="button" variant={active ? "secondary" : "default"} onClick={() => active ? stop() : play(clips)}>
          {active ? <Square className="size-3.5" aria-hidden="true" /> : <Play className="size-3.5" aria-hidden="true" />}
          {active ? "멈춤" : "앞 8마디부터 듣기"}
        </Button>
        <Button type="button" variant="secondary" aria-pressed={hidden} onClick={() => {
          stop();
          setAnswer(null);
          setHidden(!hidden);
        }}>{hidden ? "숫자 보이기" : "숫자 가리기"}</Button>
      </div>
      <TrackStatus {...status} />
      <div className={cn(style.count, "flex flex-col items-center gap-2 bg-background p-3 text-center")}>
        <p className="text-ui text-secondary-foreground">
          {hidden ? "속으로 세며 새 프레이즈를 짚어 보세요."
            : choice.mode === "one" ? "1-2-3-4, 2-2-3-4 … 8-2-3-4 다음 ‘1’"
            : "첫 박은 흘리고 (쿵)-2-3-4, 1-2-3-4 … 7-2-3-4 다음 ‘8’"}
        </p>
        <div aria-live="off" className={cn("flex min-h-14 items-center font-mono text-display tabular-nums",
          !hidden && count.isChangeBeat && "text-highlight")}>
          {phase !== "playing" ? "–" : hidden ? <span aria-label="숫자 가림">{beat % 2 ? "·" : "•"}</span> : count.main}
        </div>
        {!hidden && (
          <div className="relative h-1.5 w-full bg-muted" aria-hidden="true">
            <div className="h-full bg-highlight" style={{ width: `${beat / PHRASE_TOTAL_BEATS * 100}%` }} />
            <div className="absolute inset-y-0 w-0.5 bg-foreground" style={{ left: `${PHRASE_TARGET_BEAT / PHRASE_TOTAL_BEATS * 100}%` }} />
          </div>
        )}
        <Button type="button" ref={tapButton} size="touch" className="h-auto min-h-12 w-full whitespace-normal"
          disabled={phase !== "playing" || answer !== null} onClick={tap}
          onPointerDown={(event) => { if (event.isPrimary && event.button === 0) tap(); }}
          onKeyDown={(event) => {
            if (event.key === " " || event.key === "Enter") {
              event.preventDefault();
              if (!event.repeat) tap();
            }
          }}>
          바뀌는 박에 누르기<span className={style.space}> (Space)</span>
        </Button>
      </div>
      {answer !== null && (
        <div role="status" className={cn(style.result, "flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-body",
          result?.hit ? "bg-row text-foreground" : "bg-warning-muted text-warning")}>
          {result?.message ?? "새 프레이즈가 지나갔습니다. 다시 도전해 보세요."}
          <Button type="button" variant="secondary" onClick={() => play(clips)}>다시 듣기</Button>
        </div>
      )}
    </div>
  );
}
