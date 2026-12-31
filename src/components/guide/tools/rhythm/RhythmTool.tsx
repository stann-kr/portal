"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Play, RotateCcw, Square, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { KEY_CLASS } from "@/components/ui/plate";
import { cn } from "@/lib/utils";
import {
  claimGuideAudio,
  playClap,
  playHat,
  playKick,
  releaseGuideAudio,
  type GuideAudio,
} from "../audio";
import type { GuideToolProps } from "../types";
import {
  BPM_MAX,
  BPM_MIN,
  DEFAULT_BPM,
  DRUM_TRACKS,
  STEP_COUNT,
  clampBpm,
  createDefaultMutes,
  createDefaultPattern,
  isClapOnTwoFour,
  isKickOnlyActive,
  togglePatternStep,
  type DrumMutes,
  type DrumPattern,
  type DrumTrackId,
} from "./logic";
import { useGuideStage } from "../../GuideStage";
import style from "./drum.module.css";
import { PhraseTool } from "./PhraseTool";

export function RhythmTool(props: GuideToolProps) {
  return props.initial === "structure" ? <PhraseTool {...props} /> : <PatternTool {...props} />;
}

function PatternTool({ onMission }: GuideToolProps) {
  const bpmSliderId = useId();
  const closed = useGuideStage() === "closed";
  const [selected, setSelected] = useState<DrumTrackId>("kick");

  const [pattern, setPattern] = useState<DrumPattern>(createDefaultPattern);
  const [mutes, setMutes] = useState<DrumMutes>(createDefaultMutes);
  const [bpm, setBpm] = useState<number>(DEFAULT_BPM);
  const [isPatternPlaying, setIsPatternPlaying] = useState(false);
  const [patternNote, setPatternNote] = useState<string>(
    "네 박을 네 칸씩 나눈 한 마디입니다. 칸을 눌러 소리를 켜고 끄며 킥과 클랩의 자리를 들어 보세요.",
  );

  // 실시간 오디오·애니메이션 참조 (매 프레임 React state 갱신 금지)
  const patternRef = useRef(pattern);
  const mutesRef = useRef(mutes);
  const bpmRef = useRef(bpm);
  const clapInteractedRef = useRef(false);
  const onMissionRef = useRef(onMission);

  useEffect(() => {
    patternRef.current = pattern;
    mutesRef.current = mutes;
    bpmRef.current = bpm;
    onMissionRef.current = onMission;
  }, [pattern, mutes, bpm, onMission]);

  const audioRef = useRef<GuideAudio | null>(null);
  const schedulerTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const modePlayingRef = useRef<"pattern" | null>(null);

  // 드럼 재생 위치
  const patternRoot = useRef<HTMLDivElement>(null);
  const showStep = useCallback((step: number, active: boolean) => {
    patternRoot.current?.querySelectorAll<HTMLElement>(`[data-drum-step="${step}"]`).forEach((node) => {
      node.dataset.active = String(active);
    });
  }, []);
  const lastVisualStepRef = useRef<number>(-1);
  const patternStartTimeRef = useRef<number>(0);
  const patternNextStepRef = useRef<number>(0);
  const patternNextTimeRef = useRef<number>(0);
  const patternQueueRef = useRef<{ step: number; time: number }[]>([]);

  const clearPatternPlayhead = useCallback(() => {
    showStep(lastVisualStepRef.current, false);
    lastVisualStepRef.current = -1;
  }, [showStep]);

  // 소리를 준비하는 동안 멈췄거나 다시 시작했으면 앞 시작은 버린다.
  const runRef = useRef(0);
  const stopAll = useCallback(() => {
    runRef.current += 1;
    if (schedulerTimerRef.current !== null) {
      window.clearInterval(schedulerTimerRef.current);
      schedulerTimerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    modePlayingRef.current = null;
    audioRef.current = null;
    setIsPatternPlaying(false);
    clearPatternPlayhead();
  }, [clearPatternPlayhead]);

  const stopRef = useRef(stopAll);
  useEffect(() => {
    stopRef.current = stopAll;
  }, [stopAll]);

  const stopAndRelease = useCallback(() => {
    stopAll();
    releaseGuideAudio(stopRef.current);
  }, [stopAll]);

  // 무대를 닫거나 화면을 나갈 때 예약한 재생을 해제한다.
  useEffect(() => {
    if (closed) return;
    const onVisibility = () => {
      if (document.hidden) stopAndRelease();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      stopAndRelease();
    };
  }, [closed, stopAndRelease]);

  // 과제 판정: 킥 단독 · 클랩 2·4박
  const checkPatternMissions = useCallback((nextPattern: DrumPattern, nextMutes: DrumMutes, playing: boolean) => {
    if (!playing) return;
    if (isKickOnlyActive(nextPattern, nextMutes)) {
      onMissionRef.current?.("kick-only");
    }
    const hatsMuted = nextMutes.openHat && nextMutes.closedHat;
    if (isClapOnTwoFour(nextPattern, nextMutes) && (hatsMuted || clapInteractedRef.current)) {
      onMissionRef.current?.("clap-2-4");
    }
  }, []);

  const startPattern = useCallback(async () => {
    stopAll();
    const run = runRef.current;
    const audio = await claimGuideAudio(stopRef.current);
    if (run !== runRef.current) return;
    audioRef.current = audio;
    modePlayingRef.current = "pattern";
    setIsPatternPlaying(true);

    const nowClock = audio ? audio.context.currentTime : performance.now() / 1000;
    patternStartTimeRef.current = nowClock + 0.04;
    patternNextStepRef.current = 0;
    patternNextTimeRef.current = nowClock + 0.04;
    patternQueueRef.current = [];

    checkPatternMissions(patternRef.current, mutesRef.current, true);

    if (audio) {
      schedulerTimerRef.current = window.setInterval(() => {
        if (modePlayingRef.current !== "pattern" || !audioRef.current) return;
        const { context, output } = audioRef.current;
        const stepDuration = 60 / bpmRef.current / 4;
        while (patternNextTimeRef.current < context.currentTime + 0.12) {
          const step = patternNextStepRef.current % STEP_COUNT;
          const t = patternNextTimeRef.current;
          const p = patternRef.current;
          const m = mutesRef.current;
          if (!m.kick && p.kick[step]) playKick(context, output, t, 0.95);
          if (!m.clap && p.clap[step]) playClap(context, output, t, 0.48);
          if (!m.openHat && p.openHat[step]) playHat(context, output, t, 0.26, true);
          if (!m.closedHat && p.closedHat[step]) playHat(context, output, t, 0.15, false);

          patternQueueRef.current.push({ step, time: t });
          patternNextStepRef.current += 1;
          patternNextTimeRef.current += stepDuration;
        }
      }, 25);
    }

    const animate = () => {
      if (modePlayingRef.current !== "pattern") return;
      let step = lastVisualStepRef.current;
      if (audioRef.current) {
        const now = audioRef.current.context.currentTime;
        const queue = patternQueueRef.current;
        while (queue.length > 0 && queue[0].time <= now) {
          step = queue[0].step;
          queue.shift();
        }
      } else {
        const elapsed = Math.max(0, performance.now() / 1000 - patternStartTimeRef.current);
        const stepDuration = 60 / bpmRef.current / 4;
        step = Math.floor(elapsed / stepDuration) % STEP_COUNT;
      }
      if (step >= 0 && step !== lastVisualStepRef.current) {
        showStep(lastVisualStepRef.current, false);
        showStep(step, true);
        lastVisualStepRef.current = step;
      }
      rafRef.current = window.requestAnimationFrame(animate);
    };
    rafRef.current = window.requestAnimationFrame(animate);
  }, [checkPatternMissions, showStep, stopAll]);

  const handleToggleStep = useCallback(
    async (track: DrumTrackId, step: number) => {
      const nextPattern = togglePatternStep(patternRef.current, track, step);
      setPattern(nextPattern);
      patternRef.current = nextPattern;

      if (track === "clap") clapInteractedRef.current = true;
      const trackInfo = DRUM_TRACKS.find((item) => item.id === track);
      if (trackInfo) setPatternNote(trackInfo.description);

      checkPatternMissions(nextPattern, mutesRef.current, modePlayingRef.current === "pattern");

      // 정지 상태에서 칸을 켜면 바로 소리를 미리 들려줍니다.
      if (modePlayingRef.current !== "pattern" && nextPattern[track][step] && !mutesRef.current[track]) {
        const audio = await claimGuideAudio(stopRef.current);
        if (audio) {
          const t = audio.context.currentTime + 0.01;
          if (track === "kick") playKick(audio.context, audio.output, t, 0.9);
          else if (track === "clap") playClap(audio.context, audio.output, t, 0.48);
          else if (track === "openHat") playHat(audio.context, audio.output, t, 0.26, true);
          else playHat(audio.context, audio.output, t, 0.18, false);
        }
      }
    },
    [checkPatternMissions],
  );

  const handleToggleMute = useCallback(
    (track: DrumTrackId) => {
      const nextMutes = { ...mutesRef.current, [track]: !mutesRef.current[track] };
      setMutes(nextMutes);
      mutesRef.current = nextMutes;
      if (track === "clap") clapInteractedRef.current = true;

      const trackInfo = DRUM_TRACKS.find((item) => item.id === track);
      if (trackInfo) {
        setPatternNote(
          nextMutes[track]
            ? `${trackInfo.label} 소리를 껐습니다. 나머지 줄만 남아 리듬을 구분하기 쉽습니다.`
            : trackInfo.description,
        );
      }
      checkPatternMissions(patternRef.current, nextMutes, modePlayingRef.current === "pattern");
    },
    [checkPatternMissions],
  );

  const handleResetPattern = useCallback(() => {
    const freshPattern = createDefaultPattern();
    const freshMutes = createDefaultMutes();
    setPattern(freshPattern);
    setMutes(freshMutes);
    setBpm(DEFAULT_BPM);
    patternRef.current = freshPattern;
    mutesRef.current = freshMutes;
    bpmRef.current = DEFAULT_BPM;
    setPatternNote("처음 기본 패턴(킥 1·5·9·13, 클랩 5·13, 오픈 하이햇 3·7·11·15, 16칸 하이햇)으로 되돌렸습니다.");
  }, []);

  return (
    <div ref={patternRoot} className={cn(style.root, "@container flex w-full min-w-0 flex-col gap-4 bg-panel p-4 text-foreground")}>
      <div className={cn(style.bpm, "flex flex-wrap items-center justify-between gap-3")}>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={bpmSliderId} className="text-xs font-medium text-secondary-foreground">
            BPM
          </label>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            aria-label="BPM 2 낮추기"
            onClick={() => setBpm((value) => clampBpm(value - 2))}
          >
            -
          </Button>
          <input
            id={bpmSliderId}
            type="range"
            min={BPM_MIN}
            max={BPM_MAX}
            step={1}
            value={bpm}
            onChange={(event) => setBpm(clampBpm(Number(event.target.value)))}
            aria-label="BPM 조절"
            className="h-11 w-20 accent-foreground"
          />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            aria-label="BPM 2 높이기"
            onClick={() => setBpm((value) => clampBpm(value + 2))}
          >
            +
          </Button>
          <span className="min-w-[3.2rem] text-right font-mono text-xs font-medium tabular-nums text-foreground">
            {bpm} BPM
          </span>
        </div>
      </div>

        <div className={cn(style.pattern, "flex min-w-0 flex-col gap-3")}>
          <div className={cn(style.actions, "flex flex-wrap items-center justify-between gap-2")}>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant={isPatternPlaying ? "secondary" : "default"}
                onClick={isPatternPlaying ? stopAndRelease : startPattern}
              >
                {isPatternPlaying ? (
                  <>
                    <Square className="size-3.5" aria-hidden="true" />
                    멈춤
                  </>
                ) : (
                  <>
                    <Play className="size-3.5" aria-hidden="true" />
                    재생
                  </>
                )}
              </Button>
              <Button type="button" variant="secondary" aria-label="처음 패턴으로" onClick={handleResetPattern}>
                <RotateCcw className="size-3.5" aria-hidden="true" />
                <span>처음 패턴으로</span>
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              4/4 한 마디 · 1박당 4칸. 스피커는 한 줄 전체를, 숫자 칸은 그 자리의 소리만 켜고 끕니다.
            </p>
          </div>

          {/* 재생 위치 표시 띠 (드럼 칸 열과 수직 정렬) */}
          <div className={cn(style.strip, "flex flex-col px-2.5 @min-[560px]:flex-row @min-[560px]:items-end @min-[560px]:gap-3")} aria-hidden="true">
            <span className="hidden @min-[560px]:block @min-[560px]:w-32 @min-[560px]:shrink-0" />
            <div className="grid min-w-0 flex-1 grid-cols-4 gap-1 @min-[400px]:grid-cols-8 @min-[560px]:fine-hover:grid-cols-16">
              {Array.from({ length: STEP_COUNT }, (_, step) => {
                const isBeatStart = step % 4 === 0;
                return (
                  <div key={step} className="flex flex-col items-center gap-0.5">
                    <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                      {isBeatStart ? `${step / 4 + 1}박` : step + 1}
                    </span>
                    <span
                      data-drum-step={step}
                      data-active="false"
                      className="h-1.5 w-full bg-muted data-[active=true]:bg-highlight"
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* 4개 드럼 줄 */}
          <div className={cn(style.tracks, "flex flex-col gap-2")}>
            {DRUM_TRACKS.map((track) => {
              const muted = mutes[track.id];
              const row = pattern[track.id];
              return (
                <div
                  key={track.id}
                  data-selected={selected === track.id}
                  className={cn(style.track, "flex flex-col gap-1.5 bg-background p-2.5 @min-[560px]:flex-row @min-[560px]:items-center @min-[560px]:gap-3")}
                >
                  <div className="flex items-center justify-between gap-2 @min-[560px]:w-32 @min-[560px]:shrink-0">
                    <button type="button" aria-pressed={selected === track.id} aria-label={`${track.label} 편집`}
                      className={style.preview} onClick={() => {
                        setSelected(track.id);
                        setPatternNote(track.description);
                      }}>
                      <span className={muted ? "line-through" : undefined}>{track.label}</span>
                      <span aria-hidden="true" className={cn(style.steps, muted && "opacity-50")}>
                        {row.map((active, step) => (
                          <span key={step} data-drum-step={step} className={active ? "bg-foreground" : "bg-muted"} />
                        ))}
                      </span>
                    </button>
                    <span
                      className={cn(
                        style.label, "text-ui font-medium",
                        muted ? "text-muted-foreground line-through" : "text-foreground",
                      )}
                    >
                      {track.label}
                    </span>
                    <button
                      type="button"
                      aria-pressed={!muted}
                      aria-label={`${track.label} 소리 ${muted ? "켬" : "끔"}`}
                      onClick={() => handleToggleMute(track.id)}
                      className={cn(
                        "inline-flex size-8 touch:size-11 items-center justify-center transition-colors duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
                        muted
                          ? "bg-muted text-muted-foreground hover:text-foreground"
                          : KEY_CLASS,
                      )}
                    >
                      {muted ? (
                        <VolumeX className="size-4" aria-hidden="true" />
                      ) : (
                        <Volume2 className="size-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  <div className={cn(style.editor, "grid min-w-0 flex-1 grid-cols-4 gap-1 @min-[400px]:grid-cols-8 @min-[560px]:fine-hover:grid-cols-16")}>
                    {row.map((active, step) => {
                      const isBeatStart = step % 4 === 0;
                      const isSecondHalf = step >= 8;
                      return (
                        <button
                          key={step}
                          type="button"
                          data-drum-step={step}
                          aria-pressed={active}
                          aria-label={`${track.label} ${step + 1}칸 ${active ? "켜짐" : "꺼짐"}`}
                          onClick={() => handleToggleStep(track.id, step)}
                          className={cn(
                            "flex min-h-11 items-center justify-center font-mono text-[11px] tabular-nums transition-colors duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none @min-[560px]:fine-hover:min-h-10",
                            active
                              ? muted
                                ? "bg-selected text-muted-foreground"
                                : "bg-primary text-primary-foreground"
                              : isBeatStart
                                ? "bg-row text-secondary-foreground hover:bg-plate-hi"
                                : isSecondHalf
                                  ? "bg-panel text-muted-foreground hover:bg-plate-hi"
                                  : "bg-muted text-muted-foreground hover:bg-plate-hi",
                          )}
                        >
                          {isBeatStart && <span className={style.beat}>{step / 4 + 1}박</span>}
                          {step + 1}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          <p className="bg-row px-3 py-2 text-body text-secondary-foreground" role="status">
            {patternNote}
          </p>
        </div>
    </div>
  );
}
