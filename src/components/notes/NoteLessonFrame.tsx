"use client";

import { useTabLocation } from "@/components/app-shell/tabs/tab-location";
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { useOptionalPanelPreferences } from "@/components/app-shell/PanelPreferencesProvider";
import { writePanelPreference } from "@/components/app-shell/panel-preferences";
import { usePaneControls } from "@/components/app-shell/panes/pane-controls";
import { InstructorLessonPanel, type InstructorLessonPanelProps } from "@/components/lesson/InstructorLessonPanel";
import { RecordingDock } from "@/components/lesson/RecordingDock";
import { cn } from "@/lib/utils";
import { LessonToolsButton, type LessonToolsHeaderStatus } from "./LessonToolsButton";
import { LessonColumns } from "./DocumentLayout";
import { Button } from "@/components/ui/button";

/** 관리자 화면에서만 서버가 넘기는 수업 도구 값. 노트 id와 열림·접기 상태는 화면이 정한다. */
export type NoteInstructorTools = Omit<
  InstructorLessonPanelProps,
  | "noteId"
  | "actorId"
  | "noteContainerRef"
  | "panelId"
  | "open"
  | "desktopFolded"
  | "isXl"
  | "paneSplit"
  | "liveBarFolded"
  | "onClose"
  | "onOpen"
  | "onFoldDesktop"
  | "onUnfoldDesktop"
  | "onFoldLiveBar"
  | "onReturnFocus"
  | "onStatusChange"
>;

/** 위쪽 막대에 둘 "수업 도구" 버튼. 넓은 화면은 0px 접기/펼치기, 중간·좁은 화면은 서랍을 연다. */
export type NoteLessonToolsButton = (size: "touch" | "sm") => ReactNode;

const XL_MEDIA_QUERY = "(min-width: 80rem)";

function subscribeIsXl(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const media = window.matchMedia(XL_MEDIA_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function readIsXl(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return true;
  return window.matchMedia(XL_MEDIA_QUERY).matches;
}

const readIsXlServer = () => true;

/**
 * 노트 편집 화면(새 노트·문서) 옆에 관리자 수업 도구(타이머·비밀 메모)를 두고,
 * 누구에게나 본문의 녹음 링크로 [시점] 재생 칸을 보인다.
 * 넓은 화면(xl) 접기 선호와 좁은·중간 화면 서랍 열림을 분리해 기기 선호가 섞이지 않게 한다.
 */
export function NoteLessonFrame({
  noteId,
  actorId,
  instructor,
  initialToolsFolded = false,
  children,
}: {
  /** null이면 아직 만들지 않은 새 노트다. */
  noteId: string | null;
  actorId: string;
  instructor?: NoteInstructorTools;
  /** PanelPreferencesProvider 밖 단독 렌더 시 초기 오른쪽 접기 상태. */
  initialToolsFolded?: boolean;
  children: (toolsButton: NoteLessonToolsButton) => ReactNode;
}) {
  const panelPreferences = useOptionalPanelPreferences();
  const [localToolsFolded, setLocalToolsFolded] = useState(initialToolsFolded);
  const desktopFolded = panelPreferences ? panelPreferences.toolsFolded : localToolsFolded;
  const setDesktopFolded = useCallback((folded: boolean) => {
    if (panelPreferences) {
      panelPreferences.setToolsFolded(folded);
      return;
    }
    setLocalToolsFolded(folded);
    writePanelPreference("toolsFolded", folded);
  }, [panelPreferences]);
  const toggleDesktopFolded = useCallback(() => {
    if (panelPreferences) {
      panelPreferences.toggleToolsFolded();
      return;
    }
    setLocalToolsFolded((previous) => {
      const next = !previous;
      writePanelPreference("toolsFolded", next);
      return next;
    });
  }, [panelPreferences]);

  // 좁은·중간 화면 서랍 열림과 하단 라이브 막대 접기는 화면 진입마다 초기화하며 기기 쿠키에 쓰지 않는다.
  const [drawerOpen, setDrawerOpen] = useState(false);
  const tab = useTabLocation();
  const lessonSelected = tab?.noteLesson?.selected ?? true;
  const foreground = tab?.visible ?? tab?.active ?? true;
  if (!foreground && drawerOpen) setDrawerOpen(false);
  const [liveBarFolded, setLiveBarFolded] = useState(false);
  const [toolsStatus, setToolsStatus] = useState<LessonToolsHeaderStatus>({ timerRunning: false, memoFailed: false });
  const viewportIsXl = useSyncExternalStore(subscribeIsXl, readIsXl, readIsXlServer);
  const paneSplit = usePaneControls()?.split ?? false;
  const isXl = viewportIsXl && !paneSplit && lessonSelected;
  const liveBarHidden = liveBarFolded || paneSplit || !lessonSelected;
  const panelId = useId();
  const contentRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const smButtonRef = useRef<HTMLButtonElement>(null);
  const touchButtonRef = useRef<HTMLButtonElement>(null);
  const hasTools = Boolean(instructor);

  // 태그·안내 줄·기기 안전 영역이 바뀌면 본문 여백과 녹음 칸을 같은 실측 높이만큼 올린다.
  // 라이브 막대를 접었거나 숨겼으면 여백을 0으로 돌려 본문 끝 빈 공간을 남기지 않는다.
  useEffect(() => {
    const frame = frameRef.current;
    if (!hasTools || !frame) return;
    if (liveBarHidden) {
      frame.style.setProperty("--lesson-live-height", "0px");
      return;
    }
    const bar = frame.querySelector<HTMLElement>(".lesson-live-bar");
    if (!bar || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      if (bar.offsetHeight) frame.style.setProperty("--lesson-live-height", `${bar.offsetHeight}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [hasTools, liveBarHidden]);

  const focusToggleButton = useCallback(() => {
    const candidates = [smButtonRef.current, touchButtonRef.current].filter((el): el is HTMLButtonElement => Boolean(el?.isConnected));
    const visible = candidates.find((el) => {
      if (el.closest("[hidden], [inert]")) return false;
      if (el.offsetParent !== null) return true;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 || rect.height > 0;
    }) ?? candidates[0];
    visible?.focus({ preventScroll: true });
  }, []);

  const handleToggle = useCallback((size: "touch" | "sm") => {
    if (size === "touch" || !isXl) {
      setDrawerOpen((open) => {
        const next = !open;
        if (next) setLiveBarFolded(false);
        return next;
      });
      return;
    }
    toggleDesktopFolded();
  }, [isXl, toggleDesktopFolded]);

  const handleStatusChange = useCallback((next: LessonToolsHeaderStatus) => {
    setToolsStatus((previous) => (
      previous.timerRunning === next.timerRunning && previous.memoFailed === next.memoFailed ? previous : next
    ));
  }, []);

  const panelVisible = foreground && (isXl ? !desktopFolded : drawerOpen);
  const drawerBlocking = foreground && hasTools && !isXl && drawerOpen;
  const frameStyle = { "--lesson-panel-width": desktopFolded || paneSplit || !lessonSelected ? "0px" : "340px" } as CSSProperties;

  const toolsButton: NoteLessonToolsButton = (size) => instructor && lessonSelected ? (
    <LessonToolsButton
      ref={size === "touch" ? touchButtonRef : smButtonRef}
      size={size}
      open={size === "touch" ? drawerOpen : panelVisible}
      controls={panelId}
      status={toolsStatus}
      onToggle={() => handleToggle(size)}
    />
  ) : instructor && tab?.noteLesson ? (
    <Button type="button" size="sm" variant="ghost" className="min-h-11 shrink-0"
      title={toolsStatus.timerRunning ? "이 노트의 타이머가 진행 중입니다." : undefined}
      onClick={tab.noteLesson.select}>이 노트에서 수업</Button>
  ) : null;

  return (
    <div
      ref={frameRef}
      style={frameStyle}
      data-lesson-tools-fold={desktopFolded ? "folded" : "open"}
      className="contents [--lesson-live-height:7rem] touch:[--lesson-live-height:8.125rem]"
    >
      <LessonColumns
        contentRef={contentRef}
        liveBarVisible={hasTools && !liveBarHidden}
        contentInert={drawerBlocking}
        tools={instructor ? (
          <InstructorLessonPanel
            {...instructor}
            noteId={noteId}
            actorId={actorId}
            noteContainerRef={frameRef}
            panelId={panelId}
            open={foreground && drawerOpen}
            desktopFolded={desktopFolded}
            isXl={isXl}
            paneSplit={paneSplit}
            lessonSelected={lessonSelected}
            liveBarFolded={liveBarHidden}
            onClose={() => setDrawerOpen(false)}
            onOpen={() => {
              setLiveBarFolded(false);
              setDrawerOpen(true);
            }}
            onFoldDesktop={() => setDesktopFolded(true)}
            onUnfoldDesktop={() => setDesktopFolded(false)}
            onFoldLiveBar={() => {
              setLiveBarFolded(true);
              focusToggleButton();
            }}
            onReturnFocus={focusToggleButton}
            onStatusChange={handleStatusChange}
          />
        ) : null}
      >
        {children(toolsButton)}
      </LessonColumns>
      {/* 본문의 녹음 링크와 [시점]으로 수업 녹음을 다시 듣는다. 재생 칸은 찾는 범위(contentRef) 밖에 둔다. */}
      <RecordingDock
        rootRef={contentRef}
        className={instructor
          ? cn(
              !liveBarHidden && "lesson-recording-dock-above-bar bottom-[calc(var(--lesson-live-height)+0.5rem+var(--mini-player-offset,0px))] md:bottom-[calc(var(--lesson-live-height)+0.5rem+var(--mini-player-offset,0px))]",
              "xl:bottom-[calc(1.25rem+var(--mini-player-offset,0px))] xl:pr-[calc(1.25rem+var(--lesson-panel-width))]",
            )
          : undefined}
      />
    </div>
  );
}
