"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Play, RotateCcw, Shuffle, Sparkles, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GUIDE_TRACKS } from "@/lib/guide-tracks";
import { CountChoice, useCountMode } from "../rhythm/CountChoice";
import { formatPhraseCount } from "../rhythm/logic";
import { PracticeWave, TrackStatus } from "../rhythm/PracticeWave";
import { usePracticeTracks } from "../rhythm/usePracticeTracks";
import { useGuideStage } from "../../GuideStage";
import type { GuideToolProps } from "../types";
import { MixerSettings, useMixerChoice } from "../MixerChoice";
import { bands, EQ_TWELVE, type EqBand } from "./eq";
import { MixerAudioEngine } from "./MixerAudioEngine";
import { ChannelFader, EqKnob, LevelMeter } from "./MixerControls";
import { cn } from "@/lib/utils";
import hardware from "../hardware.module.css";
import practice from "../rhythm/practice.module.css";
import style from "./mixer.module.css";
import {
  MIX_PAIRS,
  MIXER_TOTAL_BEATS,
  createInitialMixerState,
  evaluateMixRun,
  isChannelEqAtTwelve,
  isLowOverlapping,
  sampleDemoState,
  type ChannelId,
  sampleMix,
  mixerMissions,
  type MixEvaluation,
  type MixerMode,
  type MixerState,
  type TraceSample,
} from "./logic";

function buildPolylinePoints(
  trace: readonly TraceSample[],
  pick: (sample: TraceSample) => number,
): string {
  if (trace.length === 0) return "";
  return trace
    .map((sample) => {
      const x = ((sample.beat + 0.5) / MIXER_TOTAL_BEATS) * 100;
      const y = (1 - pick(sample)) * 44 + 4;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(" ");
}

/** 미터에서 켜진 높이(0~1)만큼만 보이게 하는 값. */
const lit = (level: number) => `inset(${(1 - Math.min(1, level)) * 100}% 0 0 0)`;

export function MixerTool({ onMission, initial, ...props }: GuideToolProps) {
  const device = useMixerChoice(props.storageKey);
  const { model, lock } = device;
  const four = bands[model].length === 4;
  const low = model === "xone" ? "LO" : "LOW";
  const mode: MixerMode = initial === "eq-swap" ? "eq-swap" : "fader";
  const [mixer, setMixer] = useState<MixerState>(() => createInitialMixerState(mode));
  const closed = useGuideStage() === "closed";
  const choice = useCountMode();
  const [isDemo, setIsDemo] = useState(false);
  const [currentBeat, setCurrentBeat] = useState(0);
  const [trace, setTrace] = useState<TraceSample[]>([]);
  const [evaluation, setEvaluation] = useState<MixEvaluation | null>(null);
  const [note, setNote] = useState("");
  const guidance = mode === "fader"
    ? "B 페이더를 천천히 올리고 9마디 첫 박부터 A를 내리세요. 17마디 첫 박에 마칩니다."
    : `B의 ${low}를 내린 채 페이더를 올리고 9마디 첫 박에 두 곡의 ${low}를 바꾸세요. 끝나면 A의 EQ를 12시로 돌려놓으세요.`;

  const mixerRef = useRef(mixer);
  const modeRef = useRef(mode);
  const isDemoRef = useRef(isDemo);
  const onMissionRef = useRef(onMission);
  const movedFaderARef = useRef(false);
  const movedFaderBRef = useRef(false);
  const aEqWasCutRef = useRef(false);
  const runFinishedRef = useRef(false);

  useEffect(() => {
    mixerRef.current = mixer;
    modeRef.current = mode;
    isDemoRef.current = isDemo;
    onMissionRef.current = onMission;
  }, [mixer, mode, isDemo, onMission]);

  const engineRef = useRef<MixerAudioEngine | null>(null);
  const traceRef = useRef<TraceSample[]>([]);

  // 매 프레임 DOM 직접 갱신용 참조
  const playheadRef = useRef<HTMLDivElement | null>(null);
  const meterARef = useRef<HTMLDivElement | null>(null);
  const meterBRef = useRef<HTMLDivElement | null>(null);

  const onStop = useCallback(() => {
    lock(null);
    engineRef.current?.dispose();
    engineRef.current = null;
    isDemoRef.current = false;
    setIsDemo(false);
    if (meterARef.current) meterARef.current.style.clipPath = "inset(95% 0 0 0)";
    if (meterBRef.current) meterBRef.current.style.clipPath = "inset(95% 0 0 0)";
  }, [lock]);
  const { root, clips, select, phase, start, stop: stopAndRelease, waves, status } = usePracticeTracks(MIX_PAIRS[0]!, onStop, closed);
  const isPlaying = phase !== "idle";
  const bpm = GUIDE_TRACKS[clips[0].track]!.bpm;

  function changePair() {
    resetForMode(mode);
    select(MIX_PAIRS[(MIX_PAIRS.indexOf(clips) + 1) % MIX_PAIRS.length]!);
  }

  const resetForMode = useCallback(
    (nextMode: MixerMode, flat = false) => {
      stopAndRelease();
      const fresh = createInitialMixerState(nextMode);
      // 기종을 바꿀 때는 모두 12시, 저음 교체를 시작할 때는 B 저음만 최소다.
      if (flat) fresh.b.eq.low = EQ_TWELVE;
      setMixer(fresh);
      setCurrentBeat(0);
      setTrace([]);
      setEvaluation(null);
      setNote("");
      mixerRef.current = fresh;
      modeRef.current = nextMode;
      traceRef.current = [];
      movedFaderARef.current = false;
      movedFaderBRef.current = false;
      aEqWasCutRef.current = false;
      runFinishedRef.current = false;
      if (playheadRef.current) {
        playheadRef.current.style.transform = "translateX(0%)";
      }
    },
    [stopAndRelease],
  );

  const previousModel = useRef(model);
  useEffect(() => {
    if (previousModel.current === model) return;
    previousModel.current = model;
    resetForMode(mode, true);
  }, [mode, model, resetForMode]);

  function startRun(asDemo: boolean) {
    resetForMode(mode);
    lock(model);
    isDemoRef.current = asDemo;
    setIsDemo(asDemo);
    if (asDemo) {
      setNote(mode === "fader"
        ? "시범에서 B를 올리고 9마디 첫 박부터 A를 내리는 모습을 보세요."
        : four ? `9마디 첫 박에 ${low}를 바꾸고, 두 박 뒤에 ${low} MID를 넘깁니다.`
          : "9마디 첫 박에 LOW를 교체한 뒤 A의 EQ를 12시로 돌려놓습니다.");
    }
    let lastRecordedBeat = -1;
    let lastDemoUiSync = -1;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    void start((beatFloat, playingBeat) => {
      if (isDemoRef.current) {
        const demoState = sampleDemoState(modeRef.current, beatFloat, model);
        mixerRef.current = demoState;
        engineRef.current?.update(sampleDemoState(modeRef.current, playingBeat, model));
        // 시범 보기 중 조작부 UI는 1/4박 단위로 부드럽게 갱신
        const quarterBeat = Math.floor(beatFloat * (reduced.matches ? 1 : 4));
        if (quarterBeat !== lastDemoUiSync) {
          lastDemoUiSync = quarterBeat;
          setMixer(demoState);
        }
      }

      if (playheadRef.current) {
        const pct = (reduced.matches ? Math.floor(beatFloat) : beatFloat) / MIXER_TOTAL_BEATS * 100;
        playheadRef.current.style.transform = `translateX(${pct}%)`;
      }

      // pre-fader 미터 갱신 (오디오 없으면 박에 맞춘 시각적 펄스)
      if (engineRef.current) {
        const levelA = Math.max(0.08, engineRef.current.readMeter("a"));
        const levelB = Math.max(0.08, engineRef.current.readMeter("b"));
        if (meterARef.current) meterARef.current.style.clipPath = lit(levelA);
        if (meterBRef.current) meterBRef.current.style.clipPath = lit(levelB);
      } else {
        const pulse = 0.25 + 0.65 * Math.pow(1 - (beatFloat % 1), 2);
        if (meterARef.current) meterARef.current.style.clipPath = lit(pulse);
        if (meterBRef.current) meterBRef.current.style.clipPath = lit(pulse * 0.9);
      }

      const wholeBeat = Math.min(MIXER_TOTAL_BEATS - 1, Math.floor(beatFloat));
      if (wholeBeat !== lastRecordedBeat && beatFloat < MIXER_TOTAL_BEATS) {
        lastRecordedBeat = wholeBeat;
        setCurrentBeat(wholeBeat);
        const sample = sampleMix(wholeBeat, mixerRef.current);
        traceRef.current = [...traceRef.current, sample];
        setTrace(traceRef.current);
      }

      if (beatFloat >= MIXER_TOTAL_BEATS) {
        const finishedDemo = isDemoRef.current;
        const finalState = mixerRef.current;
        const finalTrace = traceRef.current;
        runFinishedRef.current = true;
        const result = evaluateMixRun(modeRef.current, finalTrace, finalState, model);
        setEvaluation(result);

        if (!finishedDemo) {
          if (
            modeRef.current === "fader" &&
            result.transitionCompleted &&
            movedFaderARef.current &&
            movedFaderBRef.current
          ) {
            onMissionRef.current?.("fader-16bar");
          }
          if (modeRef.current === "eq-swap" && result.cleanBassSwap) {
            onMissionRef.current?.("bass-swap-clean");
          }
          if (
            aEqWasCutRef.current &&
            finalState.a.fader <= 0.15 &&
            isChannelEqAtTwelve(finalState.a.eq, model)
          ) {
            onMissionRef.current?.("eq-reset-12");
          }
        }
      }
    }, (audio) => {
      const engine = new MixerAudioEngine(audio, mixerRef.current, model);
      engineRef.current = engine;
      return engine.inputs;
    });
  }

  const interruptDemo = useCallback(() => {
    if (isDemoRef.current) {
      isDemoRef.current = false;
      setIsDemo(false);
      setNote("시범을 멈추고 직접 조작으로 이어 갑니다.");
    }
  }, []);

  const updateFader = useCallback((channel: ChannelId, value: number) => {
    if (channel === "a") movedFaderARef.current = true;
    else movedFaderBRef.current = true;

    const prev = mixerRef.current;
    const next: MixerState = {
      ...prev,
      [channel]: { ...prev[channel], fader: value },
    };
    mixerRef.current = next;
    setMixer(next);
    engineRef.current?.update(next);
  }, []);

  const updateEq = useCallback((channel: ChannelId, band: EqBand, value: number) => {
    const prev = mixerRef.current;
    const next: MixerState = {
      ...prev,
      [channel]: {
        ...prev[channel],
        eq: { ...prev[channel].eq, [band]: value },
      },
    };
    mixerRef.current = next;
    setMixer(next);
    engineRef.current?.update(next);

    if (channel === "a" && value < 0.35) {
      aEqWasCutRef.current = true;
    }

    // 나간 채널 A의 페이더를 내린 뒤(또는 16마디 종료 뒤) A의 EQ를 모두 12시로 돌려놓으면 과제 완료
    if (
      channel === "a" &&
      !isDemoRef.current &&
      aEqWasCutRef.current &&
      (next.a.fader <= 0.15 || runFinishedRef.current) &&
      isChannelEqAtTwelve(next.a.eq, model)
    ) {
      onMissionRef.current?.("eq-reset-12");
      setNote("나간 채널 A의 EQ를 12시로 돌려놓았습니다. 다음 곡을 불러와도 저음이 빠지지 않습니다.");
    }
  }, [model]);

  const lowOverlapNow = phase === "playing" && isLowOverlapping(mixer);
  const count = formatPhraseCount(evaluation ? MIXER_TOTAL_BEATS : currentBeat, choice.mode);

  const progress = mode === "eq-swap" && isPlaying
    ? currentBeat < 30 ? `B의 ${low}를 내리고 페이더를 올리세요.`
      : currentBeat < 34 ? `9마디 첫 박에 A와 B의 ${low}를 바꾸세요.`
        : four && currentBeat < 40 ? `${low} MID를 조금 늦게 넘기세요.`
          : "A 페이더를 내리고 EQ를 12시로 돌려놓으세요."
    : undefined;
  return (
    <div ref={root} data-mode={mode} data-bands={bands[model].length} data-retry={status.canRetry} data-run={evaluation ? "result" : isPlaying ? "playing" : "idle"}
      className={cn(practice.root, style.root, "@container flex w-full min-w-0 flex-col gap-4 bg-panel p-3 text-foreground @min-[480px]:p-4")}>
      <MixerSettings {...props} choice={device} message={progress}
        missions={mode === "fader" ? mixerMissions.slice(0, 1) : mixerMissions.slice(1)}>
        <CountChoice {...choice} />
      </MixerSettings>
      <div className={cn(style.transport, "flex flex-col gap-2")}>
        {!evaluation && <p className="text-body text-secondary-foreground" role="status">{progress || note || guidance}</p>}
        <div className={cn(style.actions, "flex flex-wrap items-center gap-2")}>
          <Button
            type="button"
            className={isDemo ? style.setup : undefined}
            variant={isPlaying && !isDemo ? "secondary" : "default"}
            onClick={() => (isPlaying && !isDemo ? stopAndRelease() : startRun(false))}
          >
            {isPlaying && !isDemo ? (
              <>
                <Square className="size-3.5" aria-hidden="true" />
                멈춤
              </>
            ) : (
              <>
                <Play className="size-3.5" aria-hidden="true" />
                16마디 시작
              </>
            )}
          </Button>
          <Button
            type="button"
            className={!isDemo ? style.setup : undefined}
            variant={isDemo ? "default" : "secondary"}
            onClick={() => (isDemo ? stopAndRelease() : startRun(true))}
          >
            <Sparkles className="size-3.5" aria-hidden="true" />
            {isDemo ? "시범 멈춤" : "시범 보기"}
          </Button>
          <Button type="button" variant="secondary" className={style.setup} onClick={changePair}>
            <Shuffle className="size-3.5" aria-hidden="true" />
            곡 바꾸기
          </Button>
          <Button type="button" variant="secondary" aria-label="다시 하기" onClick={() => resetForMode(mode)}>
            <RotateCcw className="size-3.5" aria-hidden="true" />
            <span className={style.resetLabel}>다시 하기</span>
          </Button>
        </div>
      </div>

      <TrackStatus {...status} />
      <div className={cn(style.timeline, "flex flex-col gap-1.5 bg-background p-3")}>
        <p className="text-ui text-secondary-foreground">두 곡의 박은 맞춰 두었습니다.</p>
        {clips.map((clip, index) => (
          <div className={cn(style.track, "flex flex-wrap items-baseline justify-between gap-x-2 text-ui")} key={clip.track}>
            <span><b>{index === 0 ? "A" : "B"}</b> · {GUIDE_TRACKS[clip.track]!.title}</span>
            <span className="font-mono text-xs tabular-nums">{bpm} BPM</span>
          </div>
        ))}
        <div className={cn(style.count, "flex flex-wrap items-center justify-between gap-2 text-ui font-medium tabular-nums")}>
          <span>{evaluation ? "16마디 완료" : phase === "playing"
            ? `${count.barIndex + 1}마디 ${count.beatInBar}박` : "16마디 연습"}</span>
          <span className={style.bpm}>{bpm} BPM</span>
          <span aria-live="off" className="font-mono text-base">
            <span className="sr-only">세는 소리 </span>{phase === "playing" || evaluation ? count.main : "–"}
          </span>
        </div>
        <div className="relative w-full overflow-hidden">
          {clips.map((clip, index) => (
            <div className={cn(style.wave, "relative h-9")} key={clip.track}>
              <PracticeWave wave={waves[index]} start={clip.start} end={clip.end} />
              <span className="absolute left-0 top-0 bg-background px-1 font-mono text-xs">{index === 0 ? "A" : "B"}</span>
            </div>
          ))}
          <div className="absolute inset-y-0 left-1/2 w-px bg-foreground" aria-hidden="true" />
          <div className="absolute inset-y-0 right-0 w-px bg-foreground" aria-hidden="true" />
          <div className={cn(style.trace, "relative h-14 bg-panel")}>
            <svg
              viewBox="0 0 100 52"
              preserveAspectRatio="none"
              className="size-full"
              aria-label={`16마디 페이더와 ${low}${four ? `·${low} MID` : ""} 움직임 자취`}
            >
              {/* 4·8·12마디 기준선 */}
              <line x1="25" y1="0" x2="25" y2="52" className="stroke-border" strokeWidth="0.4" />
              <line x1="50" y1="0" x2="50" y2="52" className="stroke-faint" strokeWidth="0.7" />
              <line x1="75" y1="0" x2="75" y2="52" className="stroke-border" strokeWidth="0.4" />

              {/* 저음이 함께 나온 구간 표시 */}
              {trace.map((sample) =>
                sample.lowOverlap ? (
                  <rect
                    key={sample.beat}
                    x={(sample.beat / MIXER_TOTAL_BEATS) * 100}
                    y={0}
                    width={100 / MIXER_TOTAL_BEATS + 0.15}
                    height={52}
                    className="fill-warning-muted"
                  />
                ) : null,
              )}

              {/* A 페이더(실선), B 페이더(실선), A LOW(점선), B LOW(점선) */}
              {trace.length > 1 ? (
                <>
                  {four && <>
                    <polyline fill="none" className="stroke-foreground/35" strokeWidth="1.2" vectorEffect="non-scaling-stroke"
                      points={buildPolylinePoints(trace, s => s.lowMidA)} />
                    <polyline fill="none" className="stroke-warning/50" strokeWidth="1.2" vectorEffect="non-scaling-stroke"
                      points={buildPolylinePoints(trace, s => s.lowMidB)} />
                  </>}
                  <polyline
                    fill="none"
                    className="stroke-foreground"
                    strokeWidth="0.9"
                    points={buildPolylinePoints(trace, (s) => s.faderA)}
                  />
                  <polyline
                    fill="none"
                    className="stroke-secondary-foreground"
                    strokeWidth="0.9"
                    points={buildPolylinePoints(trace, (s) => s.faderB)}
                  />
                  <polyline
                    fill="none"
                    className="stroke-foreground/60"
                    strokeWidth="0.6"
                    strokeDasharray="1.5 1"
                    points={buildPolylinePoints(trace, (s) => s.lowA)}
                  />
                  <polyline
                    fill="none"
                    className="stroke-warning"
                    strokeWidth="0.7"
                    strokeDasharray="1.5 1"
                    points={buildPolylinePoints(trace, (s) => s.lowB)}
                  />
                </>
              ) : null}
            </svg>
          </div>
          <div ref={playheadRef} aria-hidden="true" className="pointer-events-none absolute inset-0">
            <div className="h-full w-0.5 bg-highlight" />
          </div>
        </div>
        <div className="grid grid-cols-[1fr_auto_1fr] text-xs tabular-nums text-secondary-foreground">
          <span>시작</span>
          <span className="font-medium text-foreground">9마디 첫 박</span>
          <span className="text-right">17마디 첫 박</span>
        </div>

        <div className={cn(style.legend, "flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground")}>
          <span>실선 · 페이더</span>
          <span>점선 · {low}</span>
          {four && <span>옅은 선 · {low} MID</span>}
          <span className="inline-flex items-center gap-1">
            <span className="inline-block size-2 bg-warning-muted ring-1 ring-warning-border" aria-hidden="true" />
            {low} 겹침
          </span>
        </div>
      </div>

      {/* 믹서 2채널 (A / B) */}
      <div className={cn(style.mixer, hardware.hardware)}>
        {(
          [
            { id: "a" as const, title: "채널 A", sub: "나가는 곡", meterRef: meterARef },
            { id: "b" as const, title: "채널 B", sub: "들어오는 곡", meterRef: meterBRef },
          ] as const
        ).map((channel) => {
          const chState = mixer[channel.id];
          return (
            <div key={channel.id} className={style.channel}>
              <div className={style.title}><b>{channel.title}</b><span>{channel.sub}</span></div>
              <div className={style.eq}>
                {bands[model].map(band => (
                  <EqKnob
                    key={band.key}
                    band={band}
                    channelLabel={channel.title}
                    value={chState.eq[band.key]}
                    warn={band.key === "low" && lowOverlapNow}
                    onInteract={interruptDemo}
                    onChange={(value) => updateEq(channel.id, band.key, value)}
                  />
                ))}
              </div>
              <div className={style.level}>
                <ChannelFader
                  channelLabel={channel.title}
                  value={chState.fader}
                  onInteract={interruptDemo}
                  onChange={(value) => updateFader(channel.id, value)}
                />
                <LevelMeter ref={channel.meterRef} label={`${channel.title} 프리 페이더 미터`} />
              </div>
            </div>
          );
        })}
      </div>

      {/* LOW 노브 가까이의 저음 겹침 경고 */}
      {lowOverlapNow ? (
        <p
          role="alert"
          className={cn(style.warning, "bg-warning-muted px-3 py-2 text-body font-medium text-warning")}
        >
          {low}가 겹칩니다.<span> 두 곡의 저음이 함께 올라가면 킥과 베이스가 뭉개집니다.</span>
        </p>
      ) : null}

      {/* 종료 뒤 한 줄 평가 + 다시 하기 */}
      {evaluation ? (
        <div role="status" className={cn(style.result, "flex flex-col gap-2 bg-row p-3 text-body")}>
          <p className="text-foreground">
            <strong className="font-medium">잘 된 점:</strong> {evaluation.good}
          </p>
          <p className="text-secondary-foreground">
            <strong className="font-medium text-foreground">고칠 점:</strong> {evaluation.improve}
          </p>
          {evaluation.lowMidAdvice && <p>{evaluation.lowMidAdvice}</p>}
          <div className="pt-1">
            <Button type="button" variant="secondary" size="sm" onClick={() => resetForMode(mode)}>
              <span className={style.resetLabel}>다시 하기</span>
            </Button>
          </div>
        </div>
      ) : (
        <p className={cn(style.help, "bg-row px-3 py-2 text-body text-secondary-foreground")}>
          <span className={style.keyHint}>노브는 위아래로 끌거나 화살표로 조절하고, 두 번 누르면 12시로 돌아갑니다.</span>
          <span className={style.touchHint}>노브를 위아래로 끌고 두 번 눌러 12시로 돌려놓으세요.</span>
        </p>
      )}
    </div>
  );
}
