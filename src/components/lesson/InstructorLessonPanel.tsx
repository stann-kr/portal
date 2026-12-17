"use client";

import { LESSON_PANEL_WIDTH } from "@/components/notes/DocumentLayout";

import { useCallback, useEffect, useId, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { ArrowLeftRight, ChevronRight, Lock, Pause, Play, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DatedMemoSlot, type NoteMemoConfig } from "./DatedMemoSlot";
import { NoteStudentAccessControl } from "./NoteStudentAccessControl";
import {
  insertLessonLine,
  lessonTargetEditor,
  lessonTargetOf,
  type LessonInsertTarget,
} from "./lesson-insert";
import {
  focusLessonTrack,
  insertLessonTag,
  insertNextTrack,
  insertSongFeedback,
  insertTransitionNote,
  nextTrackNumber,
  padTrack,
} from "./lesson-structure";
import { formatLessonClock, lessonTimestampRangeText, lessonTimestampText } from "./lesson-timestamps";
import { lessonTimerScope, useLessonTimer } from "./useLessonTimer";
import { useLessonNoteEditor, useLessonNoteStructure } from "./useLessonNoteStructure";
import { ErrorText } from "@/components/ui/error-text";

export type InstructorLessonPanelProps = {
  noteId: string | null;
  /** 새 노트 타이머를 붙이는 학생. 저장 위치를 바꿔도 같은 타이머를 쓴다. */
  studentId: string;
  actorId: string;
  memo: NoteMemoConfig;
  /** 그룹 노트면 그룹 이름(캔버스 UxReview1120Policies ⑪). 메모 탭을 멤버 이름으로 둔다. */
  groupName?: string | null;
  /** 관리자가 만든 저장된 노트면 학생 편집 설정(함께 쓰기·읽기 전용). 없으면 고르기를 두지 않는다. */
  studentAccess?: { readOnly: boolean } | null;
  /** 좁은 화면에서 서랍으로 열려 있는지(넓은 화면은 늘 옆에 둔다). */
  open: boolean;
  onClose: () => void;
  /** 좁은 화면 아래 막대에서 전체 수업 도구(세트·타이머·메모)를 연다. */
  onOpen: () => void;
};

/** 빠른 태그. 노트 본문(학생에게도 보임)에 굵은 접두 라벨로 들어간다. */
export const LESSON_TAGS = ["비트매칭", "루프", "EQ·커브", "잔음", "볼륨", "프레이즈", "선곡·키"] as const;

/** Alt(Option)와 함께 누르는 키. 입력 중에도 쓰도록 편집기보다 먼저 받는다. */
const SHORTCUTS = { next: "KeyN", song: "KeyF", transition: "KeyM", toggle: "KeyP", stamp: "KeyT", range: "KeyR" } as const;

/** 편집기 초점(커서 줄)을 지키며 누르게 한다. 키보드로 누르면 초점은 버튼에 있고 동작은 커서와 관계없이 맞는다. */
const keepEditorFocus = (event: ReactMouseEvent) => event.preventDefault();

const TARGET_LABEL: Record<LessonInsertTarget, string> = { note: "노트", memo: "메모" };

/**
 * 관리자 수업 도구(노트 옆 패널, AdminNoteLesson 보드). 라이브 큐: 지금 트랙·다음 곡으로(전환 칸 + 다음 트랙 제목),
 * 곡 피드백·전환 메모, 빠른 태그, 본문에서 센 세트 목록. 타이머와 비공개 메모(날짜별·학생 전체)는 접어 둔다.
 * 좁은 화면은 아래 고정 막대(MobileAdminNoteLesson 보드)로 같은 동작을 누른다. 이 패널의 메모는 학생에게 보내지 않는다.
 */
export function InstructorLessonPanel({
  noteId,
  studentId,
  actorId,
  memo,
  groupName = null,
  studentAccess = null,
  open,
  onClose,
  onOpen,
}: InstructorLessonPanelProps) {
  const headingId = useId();
  const timer = useLessonTimer(lessonTimerScope(noteId, studentId));
  const editor = useLessonNoteEditor();
  const structure = useLessonNoteStructure(editor);
  const isGroup = groupName !== null;
  const memoSummary = isGroup ? `멤버 ${memo.members.length}명` : memo.members[0]?.name;
  const [timerOpen, setTimerOpen] = useState(false);
  const [memoOpen, setMemoOpen] = useState(false);
  const memoRoot = useRef<HTMLDivElement>(null);
  const revealMemo = useCallback(() => {
    onOpen();
    setMemoOpen(true);
  }, [onOpen]);
  const [stampTarget, setStampTarget] = useState<LessonInsertTarget>("note");
  const [nextTitle, setNextTitle] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  // 구간 찍기: 처음 누르면 시작만 기억하고, 다시 누르면 `[시작~끝]`을 한 번에 넣는다(넣은 시점을 나중에 고치지 않는다).
  const [rangeStart, setRangeStart] = useState<{ seconds: number; scope: Element | null; kind: LessonInsertTarget } | null>(null);

  const current = structure.tracks.at(-1) ?? null;
  const upcoming = nextTrackNumber(structure);

  // 시점 찍기는 마지막으로 초점을 둔 편집기(노트·메모)에 넣는다.
  useEffect(() => {
    const remember = (event: FocusEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const next = target?.closest("[data-private-memo-editor]") ? "memo" : lessonTargetOf(target);
      if (next) setStampTarget(next);
    };
    document.addEventListener("focusin", remember);
    return () => document.removeEventListener("focusin", remember);
  }, []);

  const timestamp = () => (timer.started ? lessonTimestampText(timer.readSeconds()) : null);

  const withEditor = (run: (target: NonNullable<typeof editor>) => void) => {
    if (!editor || editor.isDestroyed) {
      setNotice("노트 편집기가 아직 준비되지 않았습니다.");
      return;
    }
    setNotice(null);
    run(editor);
  };

  const nextTrack = () => withEditor((target) => {
    insertNextTrack(target, { title: nextTitle, timestamp: timestamp() });
    setNextTitle("");
  });
  const songFeedback = () => withEditor(insertSongFeedback);
  const transitionNote = () => withEditor((target) => {
    if (!insertTransitionNote(target, { timestamp: timestamp() })) setNotice("먼저 다음 곡으로 첫 트랙을 넣습니다.");
  });
  const tag = (label: string) => withEditor((target) => insertLessonTag(target, label));

  const memoTarget = () => memoRoot.current?.querySelector('[data-lesson-target="memo"]') ?? null;

  const insertStamp = (text: string) => {
    const target = stampTarget === "memo"
      ? (memoRoot.current && lessonTargetEditor(memoRoot.current, "memo"))
      : editor;
    if (!target || target.isDestroyed || !target.isEditable) {
      setNotice(stampTarget === "memo" ? "메모를 열고 다시 눌러 주세요." : "노트 편집기가 아직 준비되지 않았습니다.");
      return false;
    }
    setNotice(null);
    insertLessonLine(target, text);
    return true;
  };

  const stamp = () => {
    // 시작 전에 찍으면 그 순간을 믹스 시작으로 삼는다.
    if (!timer.running && !timer.started) timer.toggle();
    insertStamp(lessonTimestampText(timer.started ? timer.readSeconds() : 0));
  };

  const stampRange = () => {
    if (rangeStart === null) {
      if (!timer.running && !timer.started) timer.toggle();
      setNotice(null);
      const scope = stampTarget === "memo" ? memoTarget() : null;
      if (stampTarget === "memo" && (!scope || !memoRoot.current || !lessonTargetEditor(memoRoot.current, "memo"))) {
        setNotice("메모를 열고 다시 눌러 주세요.");
        return;
      }
      setRangeStart({ seconds: timer.started ? timer.readSeconds() : 0, scope, kind: stampTarget });
      return;
    }
    if (rangeStart.kind !== stampTarget || (stampTarget === "memo" && rangeStart.scope !== memoTarget())) {
      setRangeStart(null);
      setNotice("구간을 넣을 곳이 바뀌었습니다. 시작 시점을 다시 찍어 주세요.");
      return;
    }
    const end = timer.started ? timer.readSeconds() : 0;
    if (end <= rangeStart.seconds) {
      setNotice("구간 끝은 시작보다 뒤여야 합니다. 조금 더 진행한 뒤 눌러 주세요.");
      return;
    }
    if (insertStamp(lessonTimestampRangeText(rangeStart.seconds, end))) setRangeStart(null);
  };

  const resetTimer = () => {
    setRangeStart(null);
    timer.reset();
  };

  const actionsRef = useRef({ nextTrack, songFeedback, transitionNote, stamp, stampRange, toggle: timer.toggle });
  useEffect(() => {
    actionsRef.current = { nextTrack, songFeedback, transitionNote, stamp, stampRange, toggle: timer.toggle };
  });
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if (!event.altKey || event.metaKey || event.ctrlKey || event.shiftKey || event.isComposing) return;
      const sharedNoteCommand = event.code === SHORTCUTS.next || event.code === SHORTCUTS.song || event.code === SHORTCUTS.transition;
      const focus = document.activeElement;
      if (sharedNoteCommand && (focus?.closest("[data-private-memo-editor]") || memoRoot.current?.contains(focus))) return;
      const actions = actionsRef.current;
      if (event.code === SHORTCUTS.next) actions.nextTrack();
      else if (event.code === SHORTCUTS.song) actions.songFeedback();
      else if (event.code === SHORTCUTS.transition) actions.transitionNote();
      else if (event.code === SHORTCUTS.stamp) actions.stamp();
      else if (event.code === SHORTCUTS.range) actions.stampRange();
      else if (event.code === SHORTCUTS.toggle) actions.toggle();
      else return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("keydown", handle, true);
    return () => window.removeEventListener("keydown", handle, true);
  }, []);

  const clock = timer.started ? (
    <span role="timer" aria-label="믹스 시간" className="inline-flex items-center gap-1.5 font-mono tabular-nums">
      {timer.running ? <span aria-hidden="true" className="size-2 shrink-0 bg-highlight" /> : null}
      {formatLessonClock(timer.elapsedSeconds)}
    </span>
  ) : null;

  const tagButtons = (className: string) => LESSON_TAGS.map((label) => (
    <button
      key={label}
      type="button"
      onMouseDown={keepEditorFocus}
      onClick={() => tag(label)}
      className={cn(
        "shrink-0 bg-plate-key px-3 text-ui touch:min-h-11 touch:min-w-11 text-foreground hover:bg-plate-key-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      {label}
    </button>
  ));

  return (
    <>
      <aside
        aria-labelledby={headingId}
        className={cn(
          "z-40 flex-col gap-5 overflow-y-auto bg-sidebar p-4",
          // 좁은 화면: 아래에서 올라오는 서랍, 중간 화면: 오른쪽 서랍, 넓은 화면: 노트 옆 고정 칸
          "fixed inset-x-0 bottom-0 max-h-[78dvh] shadow-sheet md:shadow-overlay",
          "md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:w-[360px]",
          // 넓은 화면 고정 칸은 미니 플레이어가 켜져 있으면 그 높이만큼 짧아져 끝 줄이 가려지지 않는다.
          "xl:sticky xl:top-0 xl:z-auto xl:h-[calc(100dvh-var(--mini-player-offset,0px))] xl:shadow-none",
          LESSON_PANEL_WIDTH,
          open ? "flex" : "hidden xl:flex",
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id={headingId} className="inline-flex min-w-0 items-center gap-1.5 text-sm font-semibold text-foreground">
            <Lock className="size-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span className="shrink-0">수업 도구</span>
            <span className="truncate text-xs font-normal text-muted-foreground">
              {isGroup ? `· 그룹레슨 · ${groupName}` : "· 나만 보기"}
            </span>
          </h2>
          <Button type="button" variant="ghost" size="icon" className="xl:hidden" onClick={onClose} aria-label="수업 도구 닫기">
            <X className="size-4" strokeWidth={1.8} aria-hidden="true" />
          </Button>
        </div>

        {noteId && studentAccess ? (
          <NoteStudentAccessControl noteId={noteId} initialReadOnly={studentAccess.readOnly} isGroup={isGroup} />
        ) : null}

        <section aria-label="지금 트랙" className="flex flex-col gap-3 bg-row p-3.5">
          <div className="flex items-end justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="label-ko text-muted-foreground">지금</span>
              <span className="truncate text-[22px] font-semibold leading-[30px] tracking-[-0.01em] text-foreground">
                {current ? `트랙 ${padTrack(current.number)}` : "시작 전"}
                {current?.title ? <span className="font-normal text-muted-foreground"> · {current.title}</span> : null}
              </span>
            </div>
            {clock ? <span className="text-[15px] leading-[22px] text-foreground">{clock}</span> : null}
          </div>
          <label className="label-ko flex flex-col gap-1.5 text-muted-foreground">
            다음 곡 제목 (선택)
            <input
              type="text"
              value={nextTitle}
              onChange={(event) => setNextTitle(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                event.preventDefault();
                nextTrack();
              }}
              placeholder="비워도 됩니다"
              className="h-9 border-0 border-b-2 border-input bg-muted px-2.5 font-sans text-sm tracking-normal text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </label>
          <Button type="button" className="h-11 text-sm" onMouseDown={keepEditorFocus} onClick={nextTrack} aria-keyshortcuts="Alt+N">
            <ArrowLeftRight className="size-4" strokeWidth={1.8} aria-hidden="true" />
            {current ? "다음 곡으로" : "첫 곡 시작"} · 트랙 {padTrack(upcoming)}
            <kbd className="ml-1 font-mono text-xs text-primary-foreground/60">⌥N</kbd>
          </Button>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" className="h-9" onMouseDown={keepEditorFocus} onClick={songFeedback} aria-keyshortcuts="Alt+F">
              곡 피드백 <kbd className="font-mono text-[11px] text-muted-foreground">⌥F</kbd>
            </Button>
            <Button type="button" variant="outline" className="h-9" onMouseDown={keepEditorFocus} onClick={transitionNote} aria-keyshortcuts="Alt+M">
              전환 메모 <kbd className="font-mono text-[11px] text-muted-foreground">⌥M</kbd>
            </Button>
          </div>
          <p className="text-xs leading-[18px] text-muted-foreground">
            다음 곡으로: 전환 칸과 다음 트랙 제목을 함께 넣고 전환 칸에 커서를 둡니다. 곡 피드백·전환 메모는 지금 트랙 구간 끝에 줄을 엽니다.
          </p>
          {notice ? <ErrorText role="status" className="text-xs">{notice}</ErrorText> : null}
        </section>

        <section aria-labelledby={`${headingId}-tags`} className="flex flex-col gap-2">
          <h3 id={`${headingId}-tags`} className="label-ko text-muted-foreground">빠른 태그 · 지금 쓰는 줄 앞에 붙습니다</h3>
          <div className="flex flex-wrap gap-1.5 touch:gap-2">{tagButtons("h-[30px]")}</div>
        </section>

        <section aria-labelledby={`${headingId}-set`} className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <h3 id={`${headingId}-set`} className="label-ko text-muted-foreground">세트 · <span className="tabular-nums">{structure.tracks.length}</span>곡</h3>
            <span className="inline-flex items-center gap-2.5 text-[11px] text-muted-foreground" aria-hidden="true">
              <span>● 곡</span>
              <span>⇄ 전환</span>
            </span>
          </div>
          {structure.tracks.length ? (
            <ol className="flex flex-col">
              {structure.tracks.map((track, index) => {
                const isCurrent = index === structure.tracks.length - 1;
                const empty = track.songCount === 0 && !track.transition?.hasNotes;
                const label = [
                  `트랙 ${padTrack(track.number)}`,
                  track.title,
                  track.songCount ? `곡 피드백 ${track.songCount}` : null,
                  track.transition?.hasNotes ? "전환 피드백 있음" : null,
                ].filter(Boolean).join(", ");
                return (
                  <li key={`${track.number}-${track.from}`}>
                    <button
                      type="button"
                      aria-label={label}
                      aria-current={isCurrent ? "step" : undefined}
                      onClick={() => editor && focusLessonTrack(editor, track.number)}
                      className={cn(
                        "flex h-[30px] w-full items-center gap-2 px-2 text-left text-ui focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        // 지금 트랙은 뒤집어 보인다(패밀리룩: 현재 항목 = 반전).
                        isCurrent ? "bg-foreground font-medium text-background" : cn("press-row", empty ? "text-muted-foreground" : "text-foreground"),
                      )}
                    >
                      <span className={cn("w-[22px] font-mono text-xs tabular-nums", isCurrent ? "text-background/70" : "text-muted-foreground")}>{padTrack(track.number)}</span>
                      <span className="min-w-0 flex-1 truncate">{track.title || `트랙 ${padTrack(track.number)}`}</span>
                      <span aria-hidden="true" className="w-7 text-right text-[10px] tracking-[1px]">
                        {"●".repeat(Math.min(track.songCount, 3))}
                      </span>
                      <span aria-hidden="true" className="w-4 text-right">{track.transition?.hasNotes ? "⇄" : ""}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="bg-row px-3 py-3 text-xs leading-5 text-muted-foreground">
              첫 곡 시작을 누르면 본문에 트랙 제목이 들어가고 여기 세트 목록이 만들어집니다.
            </p>
          )}
        </section>

        <section aria-label="보조 도구" className="flex flex-col gap-0.5">
          <button
            type="button"
            aria-expanded={timerOpen}
            aria-controls={`${headingId}-timer`}
            onClick={() => setTimerOpen((value) => !value)}
            className="flex h-11 items-center gap-2 bg-row px-3 text-left text-ui text-foreground press-row focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronRight className={cn("size-3.5 text-muted-foreground transition-transform motion-reduce:transition-none", timerOpen && "rotate-90")} strokeWidth={1.8} aria-hidden="true" />
            믹스 타이머
            <span className="flex-1" />
            <span className="label-ko font-normal text-muted-foreground">
              {timer.running ? "진행 중" : timer.started ? "일시정지" : "꺼짐"} · ⌥P
            </span>
          </button>
          <div id={`${headingId}-timer`} hidden={!timerOpen} className="bg-background p-3">
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <span className="label-ko text-muted-foreground">믹스 시간</span>
                <span className="font-mono text-2xl tabular-nums text-foreground">{formatLessonClock(timer.elapsedSeconds)}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant="outline" size="sm" onClick={timer.toggle} aria-keyshortcuts="Alt+P">
                  {timer.running ? <Pause className="size-3.5" aria-hidden="true" /> : <Play className="size-3.5" aria-hidden="true" />}
                  {timer.running ? "일시정지" : timer.started ? "이어서" : "믹스 시작"}
                </Button>
                <Button type="button" variant="secondary" size="sm" onMouseDown={keepEditorFocus} onClick={stamp} aria-keyshortcuts="Alt+T">
                  시점 찍기
                </Button>
                <Button
                  type="button"
                  variant={rangeStart === null ? "secondary" : "outline"}
                  size="sm"
                  onMouseDown={keepEditorFocus}
                  onClick={stampRange}
                  aria-keyshortcuts="Alt+R"
                  aria-pressed={rangeStart !== null}
                  className={rangeStart === null ? undefined : "bg-foreground text-background hover:bg-foreground/90"}
                >
                  {rangeStart === null ? "구간 찍기" : <>구간 끝 <span className="font-mono tabular-nums">({formatLessonClock(rangeStart.seconds)}~)</span></>}
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={resetTimer} disabled={!timer.started}>
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  초기화
                </Button>
              </div>
              {rangeStart !== null ? (
                <p className="flex flex-wrap items-center gap-x-2 text-xs leading-5 text-secondary-foreground">
                  {formatLessonClock(rangeStart.seconds)}부터 구간을 재는 중 · 다시 누르면 끝을 찍습니다
                  <button
                    type="button"
                    onClick={() => setRangeStart(null)}
                    className="-my-3 inline-flex h-11 items-center bg-plate-key px-2.5 text-xs font-medium text-foreground hover:bg-plate-key-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:my-0 md:h-7"
                  >
                    취소
                  </button>
                </p>
              ) : null}
              <p className="text-xs leading-5 text-muted-foreground">
                타이머가 돌면 다음 곡·전환 칸에 시점이 붙습니다 · 시점 찍기(⌥T)·구간 찍기(⌥R)는 {TARGET_LABEL[stampTarget]}에 넣습니다
              </p>
            </div>
          </div>
          {memo.members.length || memo.legacyMemo?.memoId || isGroup ? (
            <>
              <button
                type="button"
                aria-expanded={memoOpen}
                aria-controls={`${headingId}-memos`}
                onClick={() => setMemoOpen((value) => !value)}
                className="flex h-11 items-center gap-2 bg-row px-3 text-left text-ui text-foreground press-row focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ChevronRight className={cn("size-3.5 text-muted-foreground transition-transform motion-reduce:transition-none", memoOpen && "rotate-90")} strokeWidth={1.8} aria-hidden="true" />
                비공개 메모
                <span className="flex-1" />
                <span className="truncate text-xs font-normal text-muted-foreground">{memoSummary}</span>
              </button>
              {/* 초안과 저장은 항상 유지하고, 무거운 편집기만 해당 탭을 처음 열 때 만든다. */}
              <div ref={memoRoot} id={`${headingId}-memos`} hidden={!memoOpen} className="bg-background p-3">
                <DatedMemoSlot config={memo} noteId={noteId} anchorStudentId={studentId}
                  actorId={actorId} visible={memoOpen} reveal={revealMemo} />
              </div>
            </>
          ) : null}
        </section>
      </aside>

      {/* 좁은 화면: 서랍을 열지 않고 다음 곡·곡/전환·태그를 누르는 아래 고정 막대(MobileAdminNoteLesson 보드). */}
      <section
        aria-label="수업 도구 · 지금 트랙"
        className={cn(
          "lesson-live-bar fixed inset-x-0 bottom-0 z-30 md:left-60 flex-col gap-2.5 bg-panel px-3 pt-2.5",
          "pb-[max(1rem,env(safe-area-inset-bottom))] xl:hidden",
          open ? "hidden" : "flex",
        )}
      >
        <div className="scroll-row flex gap-1.5 touch:gap-2">{tagButtons("h-8")}</div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpen}
            aria-label="수업 도구 전체 열기"
            className="flex min-h-11 min-w-16 flex-col items-start justify-center px-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="text-[15px] font-semibold leading-5 text-foreground">{current ? `트랙 ${padTrack(current.number)}` : "시작 전"}</span>
            {clock ? <span className="text-xs leading-4 tabular-nums text-muted-foreground">{clock}</span> : null}
          </button>
          <Button type="button" variant="outline" className="h-11 px-3" onMouseDown={keepEditorFocus} onClick={songFeedback}>곡</Button>
          <Button type="button" variant="outline" className="h-11 px-3" onMouseDown={keepEditorFocus} onClick={transitionNote}>전환</Button>
          <Button type="button" className="h-11 flex-1 text-sm" onMouseDown={keepEditorFocus} onClick={nextTrack}>
            <ArrowLeftRight className="size-4" strokeWidth={1.8} aria-hidden="true" />
            {current ? "다음 곡" : "첫 곡 시작"}
          </Button>
        </div>
        {notice ? <ErrorText role="status" className="text-xs">{notice}</ErrorText> : null}
      </section>
    </>
  );
}
