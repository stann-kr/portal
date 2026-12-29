"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Play, RotateCcw, Sparkles, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChoiceGroup, type ChoiceOption } from "@/components/ui/choice-group";
import { claimGuideAudio, releaseGuideAudio, type GuideAudio } from "../audio";
import type { GuideToolProps } from "../types";
import { MixerAudioEngine } from "./MixerAudioEngine";
import { ChannelFader, EqKnob, LevelMeter } from "./MixerControls";
import {
  MIXER_BARS,
  MIXER_BPM,
  MIXER_TOTAL_BEATS,
  createInitialMixerState,
  evaluateMixRun,
  isChannelEqAtTwelve,
  isLowOverlapping,
  sampleDemoState,
  type ChannelId,
  type EqBand,
  type MixEvaluation,
  type MixerMode,
  type MixerState,
  type TraceSample,
} from "./logic";

const MODE_OPTIONS: readonly ChoiceOption<MixerMode>[] = [
  { value: "fader", label: "페이더만" },
  { value: "eq-swap", label: "저음 교체" },
];

const MODE_GUIDANCE: Record<MixerMode, string> = {
  fader:
    "첫 8마디 동안 B 페이더를 천천히 올리고, '8'이 오는 박부터 다음 8마디에 걸쳐 A를 내립니다.",
  "eq-swap":
    "B의 LOW를 끝까지 내린 채 출발해 페이더를 올리고, '8' 첫 박에 A와 B의 LOW를 교체합니다. 끝나면 A의 EQ를 12시로 돌려놓습니다.",
};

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

export function MixerTool({ onMission, initial }: GuideToolProps) {
  const initialMode: MixerMode = initial === "eq-swap" ? "eq-swap" : "fader";
  const [mode, setMode] = useState<MixerMode>(initialMode);
  const [mixer, setMixer] = useState<MixerState>(() => createInitialMixerState(initialMode));
  const [isPlaying, setIsPlaying] = useState(false);
  const [isDemo, setIsDemo] = useState(false);
  const [currentBeat, setCurrentBeat] = useState(0);
  const [trace, setTrace] = useState<TraceSample[]>([]);
  const [evaluation, setEvaluation] = useState<MixEvaluation | null>(null);
  const [note, setNote] = useState<string>(MODE_GUIDANCE[initialMode]);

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

  const audioRef = useRef<GuideAudio | null>(null);
  const engineRef = useRef<MixerAudioEngine | null>(null);
  const schedulerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const playingRef = useRef(false);
  const usingAudioClockRef = useRef(false);
  const startTimeRef = useRef(0);
  const nextStepRef = useRef(0);
  const nextTimeRef = useRef(0);
  const traceRef = useRef<TraceSample[]>([]);

  // 매 프레임 DOM 직접 갱신용 참조
  const playheadRef = useRef<HTMLDivElement | null>(null);
  const meterARef = useRef<HTMLDivElement | null>(null);
  const meterBRef = useRef<HTMLDivElement | null>(null);

  // 소리를 준비하는 동안 멈췄거나 다시 시작했으면 앞 시작은 버린다.
  const runRef = useRef(0);
  const stopPlayback = useCallback(() => {
    runRef.current += 1;
    if (schedulerRef.current !== null) {
      window.clearInterval(schedulerRef.current);
      schedulerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (engineRef.current) {
      engineRef.current.dispose();
      engineRef.current = null;
    }
    playingRef.current = false;
    isDemoRef.current = false;
    audioRef.current = null;
    setIsPlaying(false);
    setIsDemo(false);
    if (meterARef.current) meterARef.current.style.transform = "scaleY(0.05)";
    if (meterBRef.current) meterBRef.current.style.transform = "scaleY(0.05)";
  }, []);

  const stopRef = useRef(stopPlayback);
  useEffect(() => {
    stopRef.current = stopPlayback;
  }, [stopPlayback]);

  const stopAndRelease = useCallback(() => {
    stopPlayback();
    releaseGuideAudio(stopRef.current);
  }, [stopPlayback]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) stopAndRelease();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      stopAndRelease();
    };
  }, [stopAndRelease]);

  const resetForMode = useCallback(
    (nextMode: MixerMode) => {
      stopAndRelease();
      const fresh = createInitialMixerState(nextMode);
      setMode(nextMode);
      setMixer(fresh);
      setCurrentBeat(0);
      setTrace([]);
      setEvaluation(null);
      setNote(MODE_GUIDANCE[nextMode]);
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

  const startRun = useCallback(
    async (asDemo: boolean) => {
      stopPlayback();
      const currentMode = modeRef.current;
      const initial = createInitialMixerState(currentMode);
      setMixer(initial);
      mixerRef.current = initial;
      setTrace([]);
      traceRef.current = [];
      setEvaluation(null);
      setCurrentBeat(0);
      movedFaderARef.current = false;
      movedFaderBRef.current = false;
      aEqWasCutRef.current = false;
      runFinishedRef.current = false;

      if (asDemo) {
        setNote(
          currentMode === "fader"
            ? "시범 보기: 첫 8마디에 B를 올리고 '8'부터 A를 내리는 페이더 믹스입니다."
            : "시범 보기: B의 LOW를 내린 채 올리고 '8' 첫 박에 저음을 교체한 뒤 A의 EQ를 12시로 돌려놓습니다.",
        );
      } else {
        setNote(MODE_GUIDANCE[currentMode]);
      }

      const run = runRef.current;
      const audio = await claimGuideAudio(stopRef.current);
      if (run !== runRef.current) return;
      audioRef.current = audio;
      usingAudioClockRef.current = Boolean(audio);
      if (audio) {
        engineRef.current = new MixerAudioEngine(audio, initial);
      }

      playingRef.current = true;
      isDemoRef.current = asDemo;
      setIsPlaying(true);
      setIsDemo(asDemo);

      const nowClock = audio ? audio.context.currentTime : performance.now() / 1000;
      const startAt = nowClock + 0.05;
      startTimeRef.current = startAt;
      nextStepRef.current = 0;
      nextTimeRef.current = startAt;

      const totalSteps = MIXER_TOTAL_BEATS * 4;
      const stepDuration = 60 / MIXER_BPM / 4;
      const beatDuration = 60 / MIXER_BPM;

      if (audio) {
        schedulerRef.current = window.setInterval(() => {
          if (!playingRef.current || !audioRef.current || !engineRef.current) return;
          const { context } = audioRef.current;
          while (
            nextStepRef.current < totalSteps &&
            nextTimeRef.current < context.currentTime + 0.12
          ) {
            engineRef.current.scheduleStep(nextStepRef.current, nextTimeRef.current);
            nextStepRef.current += 1;
            nextTimeRef.current += stepDuration;
          }
        }, 25);
      }

      let lastRecordedBeat = -1;
      let lastDemoUiSync = -1;

      const animate = () => {
        if (!playingRef.current) return;
        const current =
          usingAudioClockRef.current && audioRef.current
            ? audioRef.current.context.currentTime
            : performance.now() / 1000;
        const beatFloat = Math.max(0, (current - startTimeRef.current) / beatDuration);

        if (isDemoRef.current) {
          const demoState = sampleDemoState(modeRef.current, beatFloat);
          mixerRef.current = demoState;
          engineRef.current?.update(demoState);
          // 시범 보기 중 조작부 UI는 1/4박 단위로 부드럽게 갱신
          const quarterBeat = Math.floor(beatFloat * 4);
          if (quarterBeat !== lastDemoUiSync) {
            lastDemoUiSync = quarterBeat;
            setMixer(demoState);
          }
        }

        if (playheadRef.current) {
          const pct = Math.min(100, (beatFloat / MIXER_TOTAL_BEATS) * 100);
          playheadRef.current.style.transform = `translateX(${pct}%)`;
        }

        // pre-fader 미터 갱신 (오디오 없으면 박에 맞춘 시각적 펄스)
        if (engineRef.current) {
          const levelA = Math.max(0.08, engineRef.current.readMeter("a"));
          const levelB = Math.max(0.08, engineRef.current.readMeter("b"));
          if (meterARef.current) meterARef.current.style.transform = `scaleY(${levelA})`;
          if (meterBRef.current) meterBRef.current.style.transform = `scaleY(${levelB})`;
        } else {
          const pulse = 0.25 + 0.65 * Math.pow(1 - (beatFloat % 1), 2);
          if (meterARef.current) meterARef.current.style.transform = `scaleY(${pulse})`;
          if (meterBRef.current) meterBRef.current.style.transform = `scaleY(${pulse * 0.9})`;
        }

        const wholeBeat = Math.min(MIXER_TOTAL_BEATS - 1, Math.floor(beatFloat));
        if (wholeBeat !== lastRecordedBeat && beatFloat < MIXER_TOTAL_BEATS) {
          lastRecordedBeat = wholeBeat;
          setCurrentBeat(wholeBeat);
          const s = mixerRef.current;
          const sample: TraceSample = {
            beat: wholeBeat,
            faderA: s.a.fader,
            faderB: s.b.fader,
            lowA: s.a.eq.low,
            lowB: s.b.eq.low,
            lowOverlap: isLowOverlapping(s),
          };
          traceRef.current = [...traceRef.current, sample];
          setTrace(traceRef.current);
        }

        if (beatFloat >= MIXER_TOTAL_BEATS) {
          const finishedDemo = isDemoRef.current;
          const finalState = mixerRef.current;
          const finalTrace = traceRef.current;
          runFinishedRef.current = true;
          stopAndRelease();

          const result = evaluateMixRun(modeRef.current, finalTrace, finalState);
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
              isChannelEqAtTwelve(finalState.a.eq)
            ) {
              onMissionRef.current?.("eq-reset-12");
            }
          }
          return;
        }

        rafRef.current = window.requestAnimationFrame(animate);
      };

      rafRef.current = window.requestAnimationFrame(animate);
    },
    [stopAndRelease, stopPlayback],
  );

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
      isChannelEqAtTwelve(next.a.eq)
    ) {
      onMissionRef.current?.("eq-reset-12");
      setNote("나간 채널 A의 EQ를 12시로 돌려놓았습니다. 다음 곡을 불러와도 저음이 빠지지 않습니다.");
    }
  }, []);

  const lowOverlapNow = isPlaying && isLowOverlapping(mixer);
  const currentBarDisplay = Math.min(MIXER_BARS, Math.floor(currentBeat / 4));
  const currentBeatInBar = (currentBeat % 4) + 1;

  return (
    <div className="@container flex w-full min-w-0 flex-col gap-4 bg-panel p-3 text-foreground @min-[480px]:p-4">
      {/* 상단 방식 선택 및 재생 조작 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ChoiceGroup
          label="믹스 방식"
          labelHidden
          options={MODE_OPTIONS}
          value={mode}
          onChange={resetForMode}
          variant="segment"
        />

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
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
            variant={isDemo ? "default" : "secondary"}
            onClick={() => (isDemo ? stopAndRelease() : startRun(true))}
          >
            <Sparkles className="size-3.5" aria-hidden="true" />
            {isDemo ? "시범 멈춤" : "시범 보기"}
          </Button>
          <Button type="button" variant="secondary" onClick={() => resetForMode(mode)}>
            <RotateCcw className="size-3.5" aria-hidden="true" />
            다시 하기
          </Button>
        </div>
      </div>

      {/* 16마디 진행 줄 + 자취 + 저음 겹침 구간 */}
      <div className="flex flex-col gap-1.5 bg-background p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-ui font-medium text-foreground">
            16마디 진행 · {MIXER_BPM} BPM
          </span>
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            {isPlaying
              ? `${currentBarDisplay}마디 ${currentBeatInBar}박`
              : evaluation
                ? "16마디 완료"
                : "0마디 대기"}
          </span>
        </div>

        <div className="relative h-14 w-full overflow-hidden bg-panel">
          <svg
            viewBox="0 0 100 52"
            preserveAspectRatio="none"
            className="size-full"
            aria-label="16마디 페이더와 LOW 움직임 자취"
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

          {/* 현재 재생 위치 빨간 막대 */}
          <div
            ref={playheadRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{ transform: "translateX(0%)" }}
          >
            <div className="h-full w-0.5 bg-highlight" />
          </div>
        </div>

        <div className="flex items-center justify-between font-mono text-xs tabular-nums text-muted-foreground">
          <span>0</span>
          <span>4</span>
          <span className="font-medium text-foreground">8 (프레이즈)</span>
          <span>12</span>
          <span>16</span>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span>실선: A·B 페이더</span>
          <span>점선: A·B LOW</span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block size-2 bg-warning-muted ring-1 ring-warning-border" aria-hidden="true" />
            저음 겹침 구간
          </span>
        </div>
      </div>

      {/* 믹서 2채널 (A / B) */}
      <div className="relative grid grid-cols-2 gap-2 @min-[480px]:gap-3">
        {(
          [
            { id: "a" as const, title: "채널 A", sub: "나가는 곡", meterRef: meterARef },
            { id: "b" as const, title: "채널 B", sub: "들어오는 곡", meterRef: meterBRef },
          ] as const
        ).map((channel) => {
          const chState = mixer[channel.id];
          return (
            <div key={channel.id} className="flex min-w-0 flex-col gap-2.5 bg-background p-2.5 @min-[480px]:p-3">
              <div className="flex items-baseline justify-between gap-1">
                <span className="text-ui font-semibold text-foreground">{channel.title}</span>
                <span className="text-xs text-muted-foreground">{channel.sub}</span>
              </div>

              <div className="flex items-start justify-around gap-1.5 @min-[480px]:gap-3">
                {/* HI · MID · LOW 노브 */}
                <div className="flex flex-col gap-2">
                  <EqKnob
                    label="HI"
                    channelLabel={channel.title}
                    value={chState.eq.hi}
                    onInteract={interruptDemo}
                    onChange={(value) => updateEq(channel.id, "hi", value)}
                  />
                  <EqKnob
                    label="MID"
                    channelLabel={channel.title}
                    value={chState.eq.mid}
                    onInteract={interruptDemo}
                    onChange={(value) => updateEq(channel.id, "mid", value)}
                  />
                  <EqKnob
                    label="LOW"
                    channelLabel={channel.title}
                    value={chState.eq.low}
                    warn={lowOverlapNow}
                    onInteract={interruptDemo}
                    onChange={(value) => updateEq(channel.id, "low", value)}
                  />
                </div>

                {/* 채널 페이더 + pre-fader 미터 */}
                <div className="flex items-end gap-1.5 self-center @min-[480px]:gap-2.5">
                  <ChannelFader
                    channelLabel={channel.title}
                    value={chState.fader}
                    onInteract={interruptDemo}
                    onChange={(value) => updateFader(channel.id, value)}
                  />
                  <LevelMeter ref={channel.meterRef} label={`${channel.title} 프리 페이더 미터`} />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* LOW 노브 가까이의 저음 겹침 경고 */}
      {lowOverlapNow ? (
        <p
          role="alert"
          className="bg-warning-muted px-3 py-2 text-body font-medium text-warning"
        >
          저음이 겹칩니다. 두 곡의 LOW가 함께 올라가면 킥과 베이스가 뭉개집니다.
        </p>
      ) : null}

      {/* 종료 뒤 한 줄 평가 + 다시 하기 */}
      {evaluation ? (
        <div role="status" className="flex flex-col gap-2 bg-row p-3 text-body">
          <p className="text-foreground">
            <strong className="font-medium">잘 된 점:</strong> {evaluation.good}
          </p>
          <p className="text-secondary-foreground">
            <strong className="font-medium text-foreground">고칠 점:</strong> {evaluation.improve}
          </p>
          <div className="pt-1">
            <Button type="button" variant="secondary" size="sm" onClick={() => resetForMode(mode)}>
              다시 하기
            </Button>
          </div>
        </div>
      ) : (
        <p className="bg-row px-3 py-2 text-body text-secondary-foreground" role="status">
          {note} 노브는 위아래로 끌거나 화살표로 조절하고, 두 번 누르면 12시로 돌아갑니다.
        </p>
      )}
    </div>
  );
}
