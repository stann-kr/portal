"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Play, RotateCcw, Square, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChoiceGroup, type ChoiceOption } from "@/components/ui/choice-group";
import { KEY_CLASS } from "@/components/ui/plate";
import { cn } from "@/lib/utils";
import {
  claimGuideAudio,
  playBass,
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
  PHRASE_LEAD_BARS,
  PHRASE_TARGET_BEAT,
  PHRASE_TOTAL_BEATS,
  STEP_COUNT,
  TOTAL_TRACK_BARS,
  TRACK_SECTIONS,
  clampBpm,
  createDefaultMutes,
  createDefaultPattern,
  evaluatePhraseHit,
  formatPhraseCount,
  isClapOnTwoFour,
  isKickOnlyActive,
  togglePatternStep,
  type DrumMutes,
  type DrumPattern,
  type DrumTrackId,
  type PhraseHitResult,
  type TrackSection,
  type TrackSectionId,
} from "./logic";

type RhythmScreen = "pattern" | "structure";

const SCREEN_OPTIONS: readonly ChoiceOption<RhythmScreen>[] = [
  { value: "pattern", label: "16칸 드럼 패턴" },
  { value: "structure", label: "트랙 구조 · 프레이즈" },
];

function playSynthStab(
  context: AudioContext,
  output: AudioNode,
  time: number,
  frequency: number,
  length: number,
  level: number,
): void {
  const osc = context.createOscillator();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(frequency, time);
  const filter = context.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(1400, time);
  filter.frequency.exponentialRampToValueAtTime(420, time + length);
  const gain = context.createGain();
  gain.gain.setValueAtTime(level, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + length);
  osc.connect(filter).connect(gain).connect(output);
  osc.start(time);
  osc.stop(time + length + 0.02);
}

function playSectionCrash(context: AudioContext, output: AudioNode, time: number): void {
  playHat(context, output, time, 0.34, true);
  playSynthStab(context, output, time, 440, 0.45, 0.14);
}

function scheduleSectionStep(
  audio: GuideAudio,
  sectionId: TrackSectionId,
  stepIndex: number, // 0 .. PHRASE_TOTAL_BEATS * 4 - 1
  time: number,
): void {
  const { context, output } = audio;
  const beatIndex = Math.floor(stepIndex / 4);
  const subStep = stepIndex % 16;
  const afterChange = beatIndex >= PHRASE_TARGET_BEAT;
  const isChangeExact = stepIndex === PHRASE_TARGET_BEAT * 4;

  const isKickStep = subStep === 0 || subStep === 4 || subStep === 8 || subStep === 12;
  const isClapStep = subStep === 4 || subStep === 12;
  const isOpenHatStep = subStep === 2 || subStep === 6 || subStep === 10 || subStep === 14;
  const isBassStep = subStep === 2 || subStep === 6 || subStep === 10 || subStep === 14;
  const isLastBar = beatIndex >= PHRASE_TARGET_BEAT - 4 && beatIndex < PHRASE_TARGET_BEAT;

  if (isChangeExact) {
    playSectionCrash(context, output, time);
  }

  if (sectionId === "intro") {
    // 1~8마디: 킥 + 16칸 하이햇 → 9마디('8'): 클랩 + 오픈 하이햇 추가
    if (isKickStep) playKick(context, output, time, 0.9);
    playHat(context, output, time, 0.14, false);
    if (afterChange) {
      if (isClapStep) playClap(context, output, time, 0.45);
      if (isOpenHatStep) playHat(context, output, time, 0.28, true);
    }
    return;
  }

  if (sectionId === "main1") {
    // 25~32마디: 인트로 드럼 → 33마디('8'): 베이스 + 신스 진입
    if (isKickStep) playKick(context, output, time, 0.92);
    if (isClapStep) playClap(context, output, time, 0.42);
    if (isOpenHatStep) playHat(context, output, time, 0.24, true);
    playHat(context, output, time, 0.12, false);
    if (afterChange) {
      if (isBassStep) playBass(context, output, time, subStep === 14 ? 65.4 : 55, 0.16, 0.48);
      if (subStep === 0 || subStep === 10) playSynthStab(context, output, time, 220, 0.22, 0.18);
    }
    return;
  }

  if (sectionId === "break") {
    // 89~96마디: 풀 그루브 → 97마디('8'): 킥·베이스 빠지고 패드만 남음
    if (!afterChange) {
      if (isKickStep) playKick(context, output, time, 0.92);
      if (isClapStep) playClap(context, output, time, 0.42);
      if (isOpenHatStep) playHat(context, output, time, 0.24, true);
      if (isBassStep) playBass(context, output, time, 55, 0.16, 0.45);
    } else {
      if (subStep === 0 || subStep === 8) playSynthStab(context, output, time, 329.6, 0.5, 0.22);
      if (isOpenHatStep) playHat(context, output, time, 0.14, false);
    }
    return;
  }

  if (sectionId === "main2") {
    // 121~128마디: 브레이크(킥 없음, 마지막 마디 스네어 롤) → 129마디('8'): 킥·베이스 드롭
    if (!afterChange) {
      if (subStep === 0 || subStep === 8) playSynthStab(context, output, time, 293.7, 0.45, 0.2);
      if (isLastBar && subStep % 2 === 0) {
        playClap(context, output, time, 0.22 + (beatIndex - 28) * 0.08);
      } else if (isOpenHatStep) {
        playHat(context, output, time, 0.15, false);
      }
    } else {
      if (isKickStep) playKick(context, output, time, 1);
      if (isClapStep) playClap(context, output, time, 0.48);
      if (isOpenHatStep) playHat(context, output, time, 0.28, true);
      if (isBassStep) playBass(context, output, time, subStep === 14 ? 65.4 : 55, 0.18, 0.5);
    }
    return;
  }

  // outro: 185~192마디 풀 그루브 → 193마디('8'): 베이스 빠지고 드럼만 남음
  if (isKickStep) playKick(context, output, time, 0.9);
  if (isOpenHatStep) playHat(context, output, time, 0.22, true);
  playHat(context, output, time, 0.12, false);
  if (!afterChange) {
    if (isClapStep) playClap(context, output, time, 0.42);
    if (isBassStep) playBass(context, output, time, 55, 0.16, 0.45);
  }
}

export function RhythmTool({ onMission, initial }: GuideToolProps) {
  const bpmSliderId = useId();
  const [screen, setScreen] = useState<RhythmScreen>(initial === "structure" ? "structure" : "pattern");

  // 화면 A 상태
  const [pattern, setPattern] = useState<DrumPattern>(createDefaultPattern);
  const [mutes, setMutes] = useState<DrumMutes>(createDefaultMutes);
  const [bpm, setBpm] = useState<number>(DEFAULT_BPM);
  const [isPatternPlaying, setIsPatternPlaying] = useState(false);
  const [patternNote, setPatternNote] = useState<string>(
    "네 박을 네 칸씩 나눈 한 마디입니다. 칸을 눌러 소리를 켜고 끄며 킥과 클랩의 자리를 들어 보세요.",
  );

  // 화면 B 상태
  const [selectedSectionId, setSelectedSectionId] = useState<TrackSectionId>("main1");
  const [isPhrasePlaying, setIsPhrasePlaying] = useState(false);
  const [hideNumbers, setHideNumbers] = useState(false);
  const [currentPhraseBeat, setCurrentPhraseBeat] = useState<number>(0);
  const [hitResult, setHitResult] = useState<PhraseHitResult | null>(null);
  const [phraseMissed, setPhraseMissed] = useState(false);

  const selectedSection: TrackSection =
    TRACK_SECTIONS.find((section) => section.id === selectedSectionId) ?? TRACK_SECTIONS[1];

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
  const modePlayingRef = useRef<RhythmScreen | null>(null);

  // 화면 A DOM playhead 참조
  const stepIndicatorRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const lastVisualStepRef = useRef<number>(-1);
  const patternStartTimeRef = useRef<number>(0);
  const patternNextStepRef = useRef<number>(0);
  const patternNextTimeRef = useRef<number>(0);
  const patternQueueRef = useRef<{ step: number; time: number }[]>([]);

  // 화면 B 참조
  const phraseProgressRef = useRef<HTMLDivElement | null>(null);
  const phraseStartTimeRef = useRef<number>(0);
  const phraseNextStepRef = useRef<number>(0);
  const phraseNextTimeRef = useRef<number>(0);
  const phraseSectionRef = useRef<TrackSectionId>(selectedSectionId);
  const phraseAnsweredRef = useRef<boolean>(false);
  const phraseUsingAudioClockRef = useRef<boolean>(false);

  const clearPatternPlayhead = useCallback(() => {
    for (let index = 0; index < STEP_COUNT; index += 1) {
      const node = stepIndicatorRefs.current[index];
      if (node) node.dataset.active = "false";
    }
    lastVisualStepRef.current = -1;
  }, []);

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
    setIsPhrasePlaying(false);
    clearPatternPlayhead();
    if (phraseProgressRef.current) {
      phraseProgressRef.current.style.transform = "scaleX(0)";
    }
  }, [clearPatternPlayhead]);

  const stopRef = useRef(stopAll);
  useEffect(() => {
    stopRef.current = stopAll;
  }, [stopAll]);

  const stopAndRelease = useCallback(() => {
    stopAll();
    releaseGuideAudio(stopRef.current);
  }, [stopAll]);

  // 화면 이탈 및 언마운트 시 정지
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
        if (lastVisualStepRef.current >= 0) {
          const prev = stepIndicatorRefs.current[lastVisualStepRef.current];
          if (prev) prev.dataset.active = "false";
        }
        const curr = stepIndicatorRefs.current[step];
        if (curr) curr.dataset.active = "true";
        lastVisualStepRef.current = step;
      }
      rafRef.current = window.requestAnimationFrame(animate);
    };
    rafRef.current = window.requestAnimationFrame(animate);
  }, [checkPatternMissions, stopAll]);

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

  // 화면 B: 선택한 구간 앞 8마디부터 재생
  const startPhrase = useCallback(
    async (sectionId: TrackSectionId) => {
      stopAll();
      setSelectedSectionId(sectionId);
      phraseSectionRef.current = sectionId;
      phraseAnsweredRef.current = false;
      setHitResult(null);
      setPhraseMissed(false);
      setCurrentPhraseBeat(0);

      const run = runRef.current;
      const audio = await claimGuideAudio(stopRef.current);
      if (run !== runRef.current) return;
      audioRef.current = audio;
      phraseUsingAudioClockRef.current = Boolean(audio);
      modePlayingRef.current = "structure";
      setIsPhrasePlaying(true);

      const nowClock = audio ? audio.context.currentTime : performance.now() / 1000;
      const startAt = nowClock + 0.05;
      phraseStartTimeRef.current = startAt;
      phraseNextStepRef.current = 0;
      phraseNextTimeRef.current = startAt;

      const totalSteps = PHRASE_TOTAL_BEATS * 4;

      if (audio) {
        schedulerTimerRef.current = window.setInterval(() => {
          if (modePlayingRef.current !== "structure" || !audioRef.current) return;
          const { context } = audioRef.current;
          const stepDuration = 60 / bpmRef.current / 4;
          while (
            phraseNextStepRef.current < totalSteps &&
            phraseNextTimeRef.current < context.currentTime + 0.12
          ) {
            scheduleSectionStep(
              audioRef.current,
              phraseSectionRef.current,
              phraseNextStepRef.current,
              phraseNextTimeRef.current,
            );
            phraseNextStepRef.current += 1;
            phraseNextTimeRef.current += stepDuration;
          }
        }, 25);
      }

      let lastReportedBeat = -1;
      const animate = () => {
        if (modePlayingRef.current !== "structure") return;
        const current = phraseUsingAudioClockRef.current && audioRef.current
          ? audioRef.current.context.currentTime
          : performance.now() / 1000;
        const beatDuration = 60 / bpmRef.current;
        const beatFloat = Math.max(0, (current - phraseStartTimeRef.current) / beatDuration);

        if (phraseProgressRef.current) {
          const ratio = Math.min(1, beatFloat / PHRASE_TOTAL_BEATS);
          phraseProgressRef.current.style.transform = `scaleX(${ratio})`;
        }

        const wholeBeat = Math.min(PHRASE_TOTAL_BEATS - 1, Math.floor(beatFloat));
        if (wholeBeat !== lastReportedBeat) {
          lastReportedBeat = wholeBeat;
          setCurrentPhraseBeat(wholeBeat);
        }

        if (beatFloat >= PHRASE_TOTAL_BEATS) {
          if (!phraseAnsweredRef.current) {
            setPhraseMissed(true);
          }
          stopAndRelease();
          return;
        }
        rafRef.current = window.requestAnimationFrame(animate);
      };
      rafRef.current = window.requestAnimationFrame(animate);
    },
    [stopAll, stopAndRelease],
  );

  const handlePhraseTap = useCallback(() => {
    if (modePlayingRef.current !== "structure" || phraseAnsweredRef.current) return;
    const current = phraseUsingAudioClockRef.current && audioRef.current
      ? audioRef.current.context.currentTime
      : performance.now() / 1000;
    const beatDuration = 60 / bpmRef.current;
    const actualBeat = Math.max(0, (current - phraseStartTimeRef.current) / beatDuration);
    const result = evaluatePhraseHit(actualBeat);
    phraseAnsweredRef.current = true;
    setHitResult(result);

    if (result.hit) {
      onMissionRef.current?.(hideNumbers ? "phrase-hidden" : "phrase-visible");
    }
  }, [hideNumbers]);

  // 화면 B 재생 중 Space 단축키로 프레이즈 맞히기
  useEffect(() => {
    if (!isPhrasePlaying) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space" && event.key !== " ") return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")) {
        return;
      }
      if (target && target.tagName === "BUTTON" && target.dataset.phraseTap !== "true") {
        return;
      }
      event.preventDefault();
      handlePhraseTap();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handlePhraseTap, isPhrasePlaying]);

  const handleScreenChange = useCallback(
    (next: RhythmScreen) => {
      stopAndRelease();
      setScreen(next);
    },
    [stopAndRelease],
  );

  const countDisplay = formatPhraseCount(currentPhraseBeat);
  const currentBarNumber = selectedSection.previewStartBar + countDisplay.barIndex;

  return (
    <div className="@container flex w-full min-w-0 flex-col gap-4 bg-panel p-4 text-foreground">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ChoiceGroup
          label="연습 화면"
          labelHidden
          options={SCREEN_OPTIONS}
          value={screen}
          onChange={handleScreenChange}
          variant="segment"
        />

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={bpmSliderId} className="text-xs font-medium text-secondary-foreground">
            BPM
          </label>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            aria-label="BPM 2 낮추기"
            disabled={isPhrasePlaying}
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
            disabled={isPhrasePlaying}
            className="h-8 w-20 accent-foreground"
          />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            aria-label="BPM 2 높이기"
            disabled={isPhrasePlaying}
            onClick={() => setBpm((value) => clampBpm(value + 2))}
          >
            +
          </Button>
          <span className="min-w-[3.2rem] text-right font-mono text-xs font-medium tabular-nums text-foreground">
            {bpm} BPM
          </span>
        </div>
      </div>

      {screen === "pattern" ? (
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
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
              <Button type="button" variant="secondary" onClick={handleResetPattern}>
                <RotateCcw className="size-3.5" aria-hidden="true" />
                처음 패턴으로
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              4/4 한 마디 · 1박당 4칸
            </p>
          </div>

          {/* 재생 위치 표시 띠 (드럼 칸 열과 수직 정렬) */}
          <div className="flex flex-col px-2.5 @min-[560px]:flex-row @min-[560px]:items-end @min-[560px]:gap-3" aria-hidden="true">
            <span className="hidden @min-[560px]:block @min-[560px]:w-32 @min-[560px]:shrink-0" />
            <div className="grid min-w-0 flex-1 grid-cols-8 gap-1 @min-[560px]:grid-cols-16">
              {Array.from({ length: STEP_COUNT }, (_, step) => {
                const isBeatStart = step % 4 === 0;
                return (
                  <div key={step} className="flex flex-col items-center gap-0.5">
                    <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                      {isBeatStart ? `${step / 4 + 1}박` : step + 1}
                    </span>
                    <span
                      ref={(element) => {
                        stepIndicatorRefs.current[step] = element;
                      }}
                      data-active="false"
                      className="h-1.5 w-full bg-muted data-[active=true]:bg-highlight"
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* 4개 드럼 줄 */}
          <div className="flex flex-col gap-2">
            {DRUM_TRACKS.map((track) => {
              const muted = mutes[track.id];
              const row = pattern[track.id];
              return (
                <div
                  key={track.id}
                  className="flex flex-col gap-1.5 bg-background p-2.5 @min-[560px]:flex-row @min-[560px]:items-center @min-[560px]:gap-3"
                >
                  <div className="flex items-center justify-between gap-2 @min-[560px]:w-32 @min-[560px]:shrink-0">
                    <span
                      className={cn(
                        "text-ui font-medium",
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

                  <div className="grid min-w-0 flex-1 grid-cols-8 gap-1 @min-[560px]:grid-cols-16">
                    {row.map((active, step) => {
                      const isBeatStart = step % 4 === 0;
                      const isSecondHalf = step >= 8;
                      return (
                        <button
                          key={step}
                          type="button"
                          aria-pressed={active}
                          aria-label={`${track.label} ${step + 1}칸 ${active ? "켜짐" : "꺼짐"}`}
                          onClick={() => handleToggleStep(track.id, step)}
                          className={cn(
                            "flex min-h-11 items-center justify-center font-mono text-[11px] tabular-nums transition-colors duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none @min-[560px]:min-h-10",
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
      ) : (
        <div className="flex min-w-0 flex-col gap-4">
          {/* 224마디 테크노 트랙 구조 막대 */}
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-ui font-medium text-foreground">
                테크노 트랙 구조 (224마디)
              </span>
              <span className="font-mono text-xs tabular-nums text-muted-foreground">
                구간을 누르면 변화 앞 8마디부터 재생합니다
              </span>
            </div>

            <div className="grid grid-cols-1 gap-1 @min-[520px]:flex @min-[520px]:w-full">
              {TRACK_SECTIONS.map((section) => {
                const selected = section.id === selectedSectionId;
                const widthPercent = (section.bars / TOTAL_TRACK_BARS) * 100;
                return (
                  <button
                    key={section.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => startPhrase(section.id)}
                    style={{ flexBasis: `${widthPercent}%`, flexGrow: section.bars }}
                    className={cn(
                      "flex min-h-12 min-w-0 flex-col items-start justify-center px-2.5 py-2 text-left transition-colors duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
                      selected
                        ? "bg-primary text-primary-foreground"
                        : "bg-background text-foreground hover:bg-plate-hi",
                    )}
                  >
                    <span className="truncate text-ui font-medium">{section.label}</span>
                    <span
                      className={cn(
                        "font-mono text-xs tabular-nums",
                        selected ? "text-primary-foreground/80" : "text-muted-foreground",
                      )}
                    >
                      {section.startBar}–{section.endBar}
                    </span>
                  </button>
                );
              })}
            </div>

            <p className="bg-background px-3 py-2 text-body text-secondary-foreground">
              <strong className="font-medium text-foreground">
                {selectedSection.label} ({selectedSection.startBar}–{selectedSection.endBar}마디)
              </strong>{" "}
              — {selectedSection.description} {selectedSection.changeHint}
            </p>
          </div>

          {/* 8마디 카운트 및 맞히기 영역 */}
          <div className="flex flex-col gap-3 bg-background p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant={isPhrasePlaying ? "secondary" : "default"}
                  onClick={() =>
                    isPhrasePlaying ? stopAndRelease() : startPhrase(selectedSectionId)
                  }
                >
                  {isPhrasePlaying ? (
                    <>
                      <Square className="size-3.5" aria-hidden="true" />
                      멈춤
                    </>
                  ) : (
                    <>
                      <Play className="size-3.5" aria-hidden="true" />
                      앞 8마디부터 듣기
                    </>
                  )}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  aria-pressed={hideNumbers}
                  onClick={() => setHideNumbers((value) => !value)}
                >
                  {hideNumbers ? "숫자 보이기" : "숫자 숨기고 도전"}
                </Button>
              </div>
              <span className="font-mono text-xs tabular-nums text-muted-foreground">
                {isPhrasePlaying ? `${currentBarNumber}마디` : `${selectedSection.previewStartBar}마디 대기`}
              </span>
            </div>

            {/* 큰 프레이즈 카운터 */}
            <div className="flex flex-col items-center justify-center gap-2 bg-panel px-4 py-5 text-center">
              <div className="font-mono text-xs tabular-nums text-muted-foreground">
                첫 쿵은 0 · (쿵)-2-3-4, 1-2-3-4 … 7-2-3-4, 8
              </div>
              <div
                aria-live="off"
                className={cn(
                  "flex min-h-14 items-center justify-center font-mono text-display tabular-nums",
                  !hideNumbers && isPhrasePlaying && countDisplay.isChangeBeat
                    ? "text-highlight"
                    : "text-foreground",
                )}
              >
                {hideNumbers ? (
                  <span>
                    ·
                    <span className="sr-only">숫자 숨김 상태입니다</span>
                  </span>
                ) : isPhrasePlaying ? (
                  countDisplay.main
                ) : (
                  "0"
                )}
              </div>

              {/* 8마디 진행 바 (변화 지점 = 8/10 위치) */}
              <div className="relative h-2 w-full bg-muted" aria-hidden="true">
                <div
                  className="absolute inset-y-0 w-0.5 bg-foreground"
                  style={{ left: `${(PHRASE_LEAD_BARS / (PHRASE_LEAD_BARS + 2)) * 100}%` }}
                />
                <div
                  ref={phraseProgressRef}
                  className="h-full w-full origin-left bg-highlight"
                  style={{ transform: "scaleX(0)" }}
                />
              </div>
              <div className="flex w-full justify-between font-mono text-xs tabular-nums text-muted-foreground">
                <span>0 (쿵)</span>
                <span>4마디</span>
                <span className="font-medium text-foreground">8 (새 프레이즈)</span>
                <span>+2</span>
              </div>
            </div>

            {/* 맞히기 버튼 */}
            <Button
              type="button"
              size="touch"
              variant="default"
              data-phrase-tap="true"
              disabled={!isPhrasePlaying || hitResult !== null}
              onClick={handlePhraseTap}
              className="w-full"
            >
              다음 변화가 오는 박에 누르기 (Space)
            </Button>

            {hitResult ? (
              <div
                role="status"
                className={cn(
                  "flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-body",
                  hitResult.hit ? "bg-row text-foreground" : "bg-warning-muted text-warning",
                )}
              >
                <span>{hitResult.message}</span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => startPhrase(selectedSectionId)}
                >
                  다시 듣기
                </Button>
              </div>
            ) : phraseMissed ? (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 bg-warning-muted px-3 py-2 text-body text-warning"
              >
                <span>새 프레이즈가 지나갔습니다. 구간을 다시 눌러 &lsquo;8&rsquo;에 맞춰 눌러 보세요.</span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => startPhrase(selectedSectionId)}
                >
                  다시 듣기
                </Button>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                재생이 시작되면 첫 쿵을 0으로 흘려보내고 &lsquo;7-2-3-4&rsquo; 다음 &lsquo;8&rsquo;이 오는 박에 버튼이나 스페이스를 누릅니다.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
