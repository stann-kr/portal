"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Script from "next/script";
import { cn } from "@/lib/utils";
import { PlaybackError } from "./OriginalLink";
import type { MediaSeekRequest, PlaybackController, PlaybackPositionReader } from "./VideoPlayer";

type SoundCloudWidget = {
  bind(event: string, handler: () => void): void;
  unbind(event: string): void;
  seekTo(milliseconds: number): void;
  getPosition(callback: (milliseconds: number) => void): void;
  getDuration(callback: (milliseconds: number) => void): void;
  play(): void;
  pause(): void;
};

type SoundCloudApi = {
  Widget: ((iframe: HTMLIFrameElement) => SoundCloudWidget) & {
    Events: { READY: string; ERROR: string; PLAY?: string; PAUSE?: string; FINISH?: string };
  };
};

type SoundCloudPlayerProps = {
  url: string;
  seekRequest?: MediaSeekRequest;
  onPositionReaderChange?: (reader: PlaybackPositionReader | null) => void;
  onPlaybackError?: () => void;
  onPlaybackReady?: () => void;
  /** iframe 이름. 기본은 ‘SoundCloud 플레이어’(과제·커뮤니티 트랙 공용). */
  title?: string;
  /** playlist는 세트의 곡 목록이 보이도록 위젯을 높게 연다. */
  variant?: "track" | "playlist";
  /** 재생·멈춤이 바뀔 때(이어 듣기 플레이어용). */
  onPlayingChange?: (playing: boolean) => void;
  onControllerChange?: (controller: PlaybackController | null) => void;
};

function readSoundCloudApi(): SoundCloudApi | undefined {
  return (window as Window & { SC?: SoundCloudApi }).SC;
}

// widget이 응답하지 않으면 피드백 입력을 막지 않도록 짧게 포기한다.
const POSITION_READ_TIMEOUT_MS = 1_500;

function SoundCloudEmbed({ url, seekRequest, onPositionReaderChange, title = "SoundCloud 플레이어", variant = "track", onRetry, onPlaybackError, onPlaybackReady, onPlayingChange, onControllerChange }: SoundCloudPlayerProps & { onRetry: () => void }) {
  const onPlayingChangeRef = useRef(onPlayingChange);
  useEffect(() => { onPlayingChangeRef.current = onPlayingChange; }, [onPlayingChange]);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const widgetRef = useRef<SoundCloudWidget | null>(null);
  const readyRef = useRef(false);
  const pendingSeekRef = useRef<number | null>(null);
  const pendingPlayRef = useRef(true);
  const [sdkReady, setSdkReady] = useState(false);
  const [error, setError] = useState(false);

  // SDK 로드 실패, 위젯 오류, 시간 초과를 같은 실패로 전파한다. 재시도만으로는 복구되지 않는다.
  useEffect(() => {
    if (!error) return;
    readyRef.current = false;
    pendingSeekRef.current = null;
    onPlaybackError?.();
  }, [error, onPlaybackError]);

  const applySeek = useCallback(() => {
    const widget = widgetRef.current;
    const seconds = pendingSeekRef.current;
    if (!widget || !readyRef.current || seconds === null) return;
    widget.seekTo(seconds * 1000);
    if (pendingPlayRef.current) widget.play();
    pendingSeekRef.current = null;
  }, []);

  // The SDK posts to the iframe during unbind. Dispose before React removes it.
  useLayoutEffect(() => {
    if (!sdkReady || !iframeRef.current) return;
    const api = readSoundCloudApi();
    // SDK가 준비됐는데 전역 API가 없으면 onReady에서 이미 오류로 표시했다.
    if (!api) return;
    let active = true;
    const widget = api.Widget(iframeRef.current);
    widgetRef.current = widget;
    widget.bind(api.Widget.Events.READY, () => {
      if (!active) return;
      readyRef.current = true;
      setError(false);
      onPlaybackReady?.();
      applySeek();
    });
    widget.bind(api.Widget.Events.ERROR, () => {
      if (active) setError(true);
    });
    const playbackEvents = [
      [api.Widget.Events.PLAY, true],
      [api.Widget.Events.PAUSE, false],
      [api.Widget.Events.FINISH, false],
    ] as const;
    for (const [event, playing] of playbackEvents) {
      if (event) widget.bind(event, () => { if (active) onPlayingChangeRef.current?.(playing); });
    }
    return () => {
      active = false;
      readyRef.current = false;
      widgetRef.current = null;
      widget.unbind(api.Widget.Events.READY);
      widget.unbind(api.Widget.Events.ERROR);
      for (const [event] of playbackEvents) if (event) widget.unbind(event);
      widget.pause();
    };
  }, [applySeek, onPlaybackReady, sdkReady]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      if (!readyRef.current) setError(true);
    }, 15_000);
    return () => window.clearTimeout(timeout);
  }, []);

  useEffect(() => {
    if (!onPositionReaderChange) return;
    onPositionReaderChange(() => new Promise<number | null>((resolve) => {
      const widget = widgetRef.current;
      if (!widget || !readyRef.current) {
        resolve(null);
        return;
      }
      const timer = window.setTimeout(() => resolve(null), POSITION_READ_TIMEOUT_MS);
      widget.getPosition((milliseconds) => {
        window.clearTimeout(timer);
        resolve(Number.isFinite(milliseconds) && milliseconds >= 0 ? milliseconds / 1000 : null);
      });
    }));
    return () => onPositionReaderChange(null);
  }, [onPositionReaderChange]);

  useEffect(() => {
    if (!onControllerChange) return;
    onControllerChange({
      play: () => widgetRef.current?.play(),
      // 준비 전에 예약된 "옮긴 뒤 재생"도 함께 취소한다. 남겨 두면 widget READY 순간 다시 재생된다.
      pause: () => { pendingPlayRef.current = false; widgetRef.current?.pause(); },
      seek: (seconds, options) => {
        pendingSeekRef.current = seconds;
        pendingPlayRef.current = options?.play !== false;
        applySeek();
      },
      readDuration: () => new Promise<number | null>((resolve) => {
        const widget = widgetRef.current;
        if (!widget || !readyRef.current) {
          resolve(null);
          return;
        }
        const timer = window.setTimeout(() => resolve(null), POSITION_READ_TIMEOUT_MS);
        widget.getDuration((milliseconds) => {
          window.clearTimeout(timer);
          resolve(Number.isFinite(milliseconds) && milliseconds > 0 ? milliseconds / 1000 : null);
        });
      }),
    });
    return () => onControllerChange(null);
  }, [applySeek, onControllerChange]);

  useEffect(() => {
    if (!seekRequest || !Number.isFinite(seekRequest.seconds) || seekRequest.seconds < 0) return;
    pendingSeekRef.current = seekRequest.seconds;
    pendingPlayRef.current = true;
    applySeek();
  }, [applySeek, seekRequest]);

  return <>
    <Script src="https://w.soundcloud.com/player/api.js" onReady={() => {
      if (readSoundCloudApi()) setSdkReady(true);
      else setError(true);
    }} onError={() => setError(true)} />
    <iframe
      ref={iframeRef}
      title={title}
      src={`https://w.soundcloud.com/player/?${new URLSearchParams({ url, auto_play: "false", show_artwork: "true", visual: "false" })}`}
      allow="autoplay"
      hidden={error}
      className={cn(variant === "playlist" ? "h-[352px]" : "h-[166px]", "w-full md:rounded-lg")}
    />
    {error && <PlaybackError url={url} onRetry={onRetry} />}
  </>;
}

/** ReactPlayer v3 has no SoundCloud provider; use its official widget contract. */
export function SoundCloudPlayer(props: SoundCloudPlayerProps) {
  const [attempt, setAttempt] = useState(0);
  return <SoundCloudEmbed key={attempt} {...props} onRetry={() => setAttempt((value) => value + 1)} />;
}
