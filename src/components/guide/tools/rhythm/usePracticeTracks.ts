"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { GUIDE_TRACKS } from "@/lib/guide-tracks";
import { claimGuideAudio, releaseGuideAudio, type GuideAudio } from "../audio";
import { TrackPlayer, type PlayerState } from "../cdj/track-player";
import { loadWave } from "../cdj/wave";

type Clip = { track: number; start: number; end: number };
type Channel = { player: TrackPlayer; source?: GainNode };
type Run = { frame: number; heardBeat?: () => number };
type Frame = (heard: number, playing: number) => void;

export function playbackRate(reference: Clip, clip: Clip) {
  return GUIDE_TRACKS[reference.track]!.bpm / GUIDE_TRACKS[clip.track]!.bpm;
}

/** 비트매칭과 같이 실제 출력 시각을 우선하고, 제공되지 않으면 기기 지연을 더한다. */
function latency(context: AudioContext) {
  const stamp = context.getOutputTimestamp?.();
  const heard = stamp?.performanceTime && stamp.contextTime
    ? stamp.contextTime + (performance.now() - stamp.performanceTime) / 1000 : null;
  const delay = heard !== null ? context.currentTime - heard : (context.baseLatency || 0) + (context.outputLatency || 0);
  return Math.max(0, Math.min(0.5, delay));
}

/** 같은 기준 박으로 한 구간 또는 두 구간을 재생한다. 선택이 바뀌면 같은 곡이어도 이전 구간을 버린다. */
export function usePracticeTracks<T extends readonly Clip[]>(initial: T, onStop: () => void, closed: boolean) {
  const root = useRef<HTMLDivElement>(null);
  const visible = useRef(false);
  const selected = useRef(initial);
  const [clips, setClips] = useState(initial);
  const channels = useRef<Channel[]>([]);
  const run = useRef<Run | null>(null);
  const [state, setState] = useState<PlayerState>("loading");
  const [waves, setWaves] = useState<(Uint8Array | null)[]>([]);
  const [silent, setSilent] = useState(false);
  const [phase, setPhase] = useState<"idle" | "waiting" | "playing">("idle");

  const stop = useCallback(function halt() {
    if (!run.current) return;
    cancelAnimationFrame(run.current.frame);
    run.current = null;
    releaseGuideAudio(halt);
    channels.current.forEach(({ player, source }) => {
      player.stop();
      source?.disconnect();
    });
    setPhase("idle");
    onStop();
  }, [onStop]);

  const unload = useCallback(() => {
    stop();
    channels.current.forEach(({ player }) => player.dispose());
    channels.current = [];
  }, [stop]);

  const load = useCallback(() => {
    if (!visible.current || document.hidden || channels.current.length) return;
    const clips = selected.current;
    function update() {
      const states = channels.current.map(({ player }) => player.state);
      setState(states.includes("failed") ? "failed" : states.includes("loading") ? "loading" : "ready");
    }
    const own = channels.current = clips.map(() => ({ player: new TrackPlayer(update) }));
    setWaves([]);
    setSilent(false);
    own.forEach(({ player }, i) => player.load(clips[i]!.track, clips[i]));
    void Promise.all(clips.map(({ track }) => loadWave(GUIDE_TRACKS[track]!).catch(() => null)))
      .then((next) => { if (channels.current === own) setWaves(next); });
  }, []);

  useEffect(() => {
    if (closed) stop();
  }, [closed, stop]);

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      visible.current = entry.isIntersecting;
      if (visible.current) load();
      // 무대 닫기는 같은 구간을 곧바로 다시 재생할 수 있게 디코딩 결과를 남긴다.
      else if (entry.target.closest('[data-stage="closed"]')) stop();
      else unload();
    });
    if (root.current) observer.observe(root.current);
    function visibility() {
      if (document.hidden) unload();
      else load();
    }
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", unload);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", unload);
      unload();
    };
  }, [load, stop, unload]);

  function select(next: T) {
    if (next === selected.current) return;
    unload();
    selected.current = next;
    setClips(next);
    load();
  }

  function retry() {
    unload();
    load();
  }

  async function start(onFrame: Frame, inputs?: (audio: GuideAudio) => readonly AudioNode[]) {
    if (document.hidden) return;
    stop();
    const current: Run = { frame: 0 };
    run.current = current;
    setPhase("waiting");
    const audio = await claimGuideAudio(stop);
    if (run.current !== current) return;
    setSilent(!audio);
    const clips = selected.current;
    const reference = clips[0]!;
    const bps = GUIDE_TRACKS[reference.track]!.bpm / 60;
    const length = reference.end - reference.start;
    const rates = clips.map((clip) => playbackRate(reference, clip));
    let connected = false;
    let startAt = 0;
    let muted = !audio;

    function sync(context: AudioContext, clock: number, beat: number, on: boolean) {
      channels.current.forEach(({ player, source }, i) => {
        const order = {
          on, beat: clips[i]!.start + beat, rate: rates[i]!, follow: false, loop: null,
          mix: { volume: 1, pan: 0, clock, bend: 0 },
        };
        player.sync({ context, output: source! }, order);
      });
    }

    function frame() {
      if (run.current !== current) return;
      const active = channels.current;
      const failed = active.some(({ player }) => player.state === "failed");
      if (failed && !muted) {
        active.forEach(({ player }) => player.stop());
        muted = true;
      }
      if (!active.length || (!failed && active.some(({ player }) => player.state === "loading"))) {
        current.frame = requestAnimationFrame(frame);
        return;
      }
      if (audio && !muted && !connected) {
        const outputs = inputs?.(audio);
        active.forEach((channel, i) => {
          // TrackPlayer는 최초 연결을 유지한다. 매번 새로 만드는 믹서 입력만 갈아 끼운다.
          channel.source ??= audio.context.createGain();
          channel.source.connect(outputs?.[i] ?? audio.output);
        });
        sync(audio.context, audio.context.currentTime, 0, false);
        connected = true;
        current.frame = requestAnimationFrame(frame);
        return;
      }
      // 두 덱의 worklet까지 준비된 다음 같은 시각에 첫 박을 보낸다.
      if (!muted && active.some(({ player }) => "connected" in player && !player.connected)) {
        current.frame = requestAnimationFrame(frame);
        return;
      }
      const context = muted ? null : audio?.context;
      if (context && context.state !== "running") {
        stop();
        return;
      }
      const now = () => context?.currentTime ?? performance.now() / 1000;
      const clock = now();
      if (!current.heardBeat) {
        startAt = clock;
        // 화면과 탭 판정은 스피커에 도착한 박, 재생기와 시범 EQ는 출력 전의 박을 쓴다.
        current.heardBeat = () => Math.max(0, (now() - startAt - (context ? latency(context) : 0)) * bps);
        setPhase("playing");
      }
      const beat = (clock - startAt) * bps;
      if (context) {
        if (beat >= length) active.forEach(({ player }) => player.stop());
        else sync(context, clock, beat, true);
      }
      const heard = current.heardBeat();
      onFrame(Math.min(heard, length), Math.min(beat, length));
      if (heard >= length) stop();
      else if (run.current === current) current.frame = requestAnimationFrame(frame);
    }
    frame();
  }

  const message = state === "failed" ? "곡을 불러오지 못했습니다. 화면으로 연습할 수 있습니다."
    : phase === "waiting" ? "곡을 불러오는 중입니다."
    : silent ? "소리를 쓸 수 없습니다. 화면으로 연습할 수 있습니다."
    : waves.includes(null) ? "파형을 불러오지 못했습니다." : "";
  return {
    root, clips, select, waves, phase, start, stop,
    status: { retry, message, canRetry: state === "failed" || silent || waves.includes(null) },
    heardBeat: () => run.current?.heardBeat?.(),
  };
}
