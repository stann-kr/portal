"use client";

import { useEffect, useState, type RefObject } from "react";
import { ChevronDown, ChevronUp, Headphones } from "lucide-react";
import { VideoPlayer, type MediaSeekRequest } from "@/components/player/VideoPlayer";
import { mediaSourceLabel } from "@/components/player/media-source";
import { formatLessonClock, findLessonRecording, type LessonRecording } from "./lesson-timestamps";
import { cn } from "@/lib/utils";

/**
 * 수업 녹음 재생 칸. 노트 본문의 첫 YouTube·SoundCloud 링크를 녹음으로 보고, 본문의 `[12:34]`를 누르면 그 시점을 재생한다.
 * 링크에 시작 위치(`t=`)가 있으면 믹스가 녹음의 그 지점부터라는 뜻으로 시점에 더한다.
 * 본문이 바뀔 때(공동 편집 포함) 링크를 다시 찾는다.
 */
export function RecordingDock({
  rootRef,
  className,
}: {
  rootRef: RefObject<HTMLElement | null>;
  /** 옆 칸이 있는 화면은 그만큼 비워 본문 가운데에 둔다. */
  className?: string;
}) {
  const [recording, setRecording] = useState<LessonRecording | null>(null);
  const [open, setOpen] = useState(false);
  const [seek, setSeek] = useState<{
    recording: LessonRecording;
    request: MediaSeekRequest;
    start: number;
    end: number | null;
  } | null>(null);
  // 같은 URL·오프셋이면 scan은 객체도 유지한다. 링크를 지웠다 다시 붙인 경우에는 새 녹음이다.
  const lastSeek = seek?.recording === recording ? seek : null;

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let frame = 0;
    const scan = () => {
      frame = 0;
      const next = findLessonRecording(root);
      setRecording((previous) => (
        previous?.url === next?.url && previous?.offsetSeconds === next?.offsetSeconds ? previous : next
      ));
    };
    scan();
    const observer = new MutationObserver(() => {
      if (!frame) frame = window.requestAnimationFrame(scan);
    });
    observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["href", "src"] });
    return () => {
      observer.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [rootRef]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (recording) root.setAttribute("data-lesson-recording", "");
    else root.removeAttribute("data-lesson-recording");
    if (!recording) return;
    const handleClick = (event: MouseEvent) => {
      const marker = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-lesson-seconds]") : null;
      if (!marker || !root.contains(marker)) return;
      const seconds = Number(marker.dataset.lessonSeconds);
      if (!Number.isFinite(seconds)) return;
      setOpen(true);
      const end = marker.dataset.lessonEndSeconds === undefined ? null : Number(marker.dataset.lessonEndSeconds);
      setSeek({ recording, request: { seconds: recording.offsetSeconds + seconds },
        start: seconds, end: end !== null && Number.isFinite(end) && end > seconds ? end : null });
    };
    root.addEventListener("click", handleClick);
    return () => {
      root.removeEventListener("click", handleClick);
      root.removeAttribute("data-lesson-recording");
    };
  }, [recording, rootRef]);

  if (!recording) return null;

  return (
    // 미니 플레이어가 켜져 있으면 그 막대 높이만큼 더 띄운다(--mini-player-offset, player.css).
    // 휴대폰에서 편집 중이면 서식 줄 위로 올린다(lesson-recording-dock, globals.css·player.css).
    <div
      className={cn(
        "lesson-recording-dock pointer-events-none sticky bottom-[calc(0.75rem+var(--mini-player-offset,0px))] z-30 flex justify-center px-5 md:bottom-[calc(1.25rem+var(--mini-player-offset,0px))]",
        className,
      )}
    >
      <section
        aria-label="수업 녹음"
        className="pointer-events-auto flex w-full max-w-[720px] flex-col gap-2 bg-panel p-2 shadow-floating"
      >
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="flex min-h-9 items-center gap-2 px-2 text-left text-ui hover:bg-plate-key touch:min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Headphones className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.8} aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">
            수업 녹음 · {mediaSourceLabel(recording.url)}
            <span className="text-muted-foreground">
              {lastSeek !== null
                ? lastSeek.end !== null
                  ? ` · ${formatLessonClock(lastSeek.start)}~${formatLessonClock(lastSeek.end)} 구간`
                  : ` · ${formatLessonClock(lastSeek.start)}부터`
                : " · 본문의 [시점]을 누르면 그 부분을 재생합니다"}
            </span>
          </span>
          {open
            ? <ChevronDown className="size-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
            : <ChevronUp className="size-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />}
        </button>
        {/* 접어도 플레이어를 유지해 재생이 끊기지 않는다. */}
        <div hidden={!open} className="mx-auto w-full max-w-[calc(40dvh*16/9)]">
          <VideoPlayer key={`${recording.url}:${recording.offsetSeconds}`} url={recording.url} seekRequest={lastSeek?.request} />
        </div>
      </section>
    </div>
  );
}
