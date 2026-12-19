"use client";

import { useTabLocation } from "@/components/app-shell/tabs/tab-location";
import { LESSON_PANEL_WIDTH } from "@/components/notes/DocumentLayout";
import type { LessonToolsHeaderStatus } from "@/components/notes/LessonToolsButton";
import { PanelToggle } from "@/components/ui/PanelToggle";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type RefObject } from "react";
import { ArrowLeftRight, ChevronDown, ChevronRight, Lock, Pause, Play, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { usePaneControls } from "@/components/app-shell/panes/pane-controls";
import { DatedMemoSlot, type NoteMemoConfig } from "./DatedMemoSlot";
import { NoteStudentAccessControl } from "./NoteStudentAccessControl";
import {
  insertLessonLine,
  lessonTargetEditor,
  lessonTargetOf,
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
  studentAccess?: { readOnly: boolean; onChange?: (readOnly: boolean) => void } | null;
  /** 패널 영역 ID(머리줄 '수업 도구' 키의 aria-controls 대상). */
  panelId?: string;
  /** 편집 중인 노트와 수업 도구를 감싼 루트. 시점 탐색과 키 입력의 범위를 한정한다. */
  noteContainerRef: RefObject<HTMLElement | null>;
  /** 좁은·중간 화면에서 서랍으로 열려 있는지. */
  open: boolean;
  /** 넓은 화면(xl)에서 0px로 접혀 있는지. */
  desktopFolded?: boolean;
  /** 현재 뷰포트가 xl 이상인지(넓은 화면 접기 vs 서랍 판정). */
  isXl?: boolean;
  /** 지난 노트를 나란히 볼 때는 넓은 뷰포트에서도 서랍으로 연다. */
  paneSplit?: boolean;
  lessonSelected?: boolean;
  /** 좁은·중간 화면 하단 라이브 막대를 접었는지. */
  liveBarFolded?: boolean;
  onClose: () => void;
  /** 좁은 화면 아래 막대에서 전체 수업 도구(세트·타이머·메모)를 연다. */
  onOpen: () => void;
  /** 넓은 화면(xl) 패널 안 접기 버튼 동작. */
  onFoldDesktop?: () => void;
  /** 넓은 화면(xl)에서 접힌 패널을 다시 연다(중복 메모 '편집 중인 곳으로' 등). */
  onUnfoldDesktop?: () => void;
  /** 좁은·중간 화면 하단 라이브 막대 접기 버튼 동작. */
  onFoldLiveBar?: () => void;
  /** 패널을 접거나 닫을 때 내부 초점을 머리줄 열기 키로 돌려준다. */
  onReturnFocus?: () => void;
  /** 접힌 키 옆에 표시할 '타이머 실행 중'·'메모 저장 실패' 상태 알림. */
  onStatusChange?: (status: LessonToolsHeaderStatus) => void;
};

/** 빠른 태그. 노트 본문(학생에게도 보임)에 굵은 접두 라벨로 들어간다. */
export const LESSON_TAGS = ["비트매칭", "루프", "EQ·커브", "잔음", "볼륨", "프레이즈", "선곡·키"] as const;

/** Alt(Option)와 함께 누르는 키. 입력 중에도 쓰도록 편집기보다 먼저 받는다. */
const SHORTCUTS = { next: "KeyN", song: "KeyF", transition: "KeyM", toggle: "KeyP", stamp: "KeyT", range: "KeyR" } as const;

/** 편집기 초점(커서 줄)을 지키며 누르게 한다. 키보드로 누르면 초점은 버튼에 있고 동작은 커서와 관계없이 맞는다. */
const keepEditorFocus = (event: ReactMouseEvent) => event.preventDefault();

type LockedRangeTarget =
  | { kind: "note" }
  | { kind: "memo"; scopeKey: string | null; label: string };

type ActiveRange = {
  start: number;
  target: LockedRangeTarget;
};

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[contenteditable='true']",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

const SKIP_INERT_TAGS = new Set(["SCRIPT", "STYLE", "LINK", "META", "TEMPLATE"]);

function isElementVisible(element: HTMLElement, container: HTMLElement): boolean {
  if (!element.isConnected || element.closest("[hidden], [inert]")) return false;
  if (typeof window !== "undefined" && typeof window.getComputedStyle === "function") {
    let current: HTMLElement | null = element;
    while (current && current !== container) {
      const style = window.getComputedStyle(current);
      if (style.display === "none" || style.visibility === "hidden") return false;
      current = current.parentElement;
    }
  }
  const containerRect = container.getBoundingClientRect();
  if (containerRect.width > 0 || containerRect.height > 0) {
    const rect = element.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return false;
  }
  return true;
}

function visibleFocusables(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)].filter(
    (element) => element.tabIndex >= 0 && isElementVisible(element, container),
  );
}

function isUsableFocusTarget(container: HTMLElement, element: HTMLElement | null): element is HTMLElement {
  if (!element || !element.isConnected || !container.contains(element)) return false;
  if ("disabled" in element && (element as HTMLButtonElement).disabled) return false;
  return isElementVisible(element, container);
}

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
  panelId,
  noteContainerRef,
  open,
  desktopFolded = false,
  isXl = true,
  paneSplit = false,
  lessonSelected = true,
  liveBarFolded = false,
  onClose,
  onOpen,
  onFoldDesktop,
  onUnfoldDesktop,
  onFoldLiveBar,
  onReturnFocus,
  onStatusChange,
}: InstructorLessonPanelProps) {
  const headingId = useId();
  const asideRef = useRef<HTMLElement>(null);
  const memoRoot = useRef<HTMLDivElement>(null);
  const savedScrollTopRef = useRef(0);
  const lastValidFocusRef = useRef<HTMLElement | null>(null);
  const focusInsideRef = useRef(false);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  const timer = useLessonTimer(lessonTimerScope(noteId, studentId));
  const editor = useLessonNoteEditor(noteContainerRef);
  const structure = useLessonNoteStructure(editor);
  const isGroup = groupName !== null;
  const memoSummary = isGroup ? `멤버 ${memo.members.length}명` : memo.members[0]?.name;
  const [timerOpen, setTimerOpen] = useState(false);
  const [memoOpen, setMemoOpen] = useState(false);
  const [memoFailed, setMemoFailed] = useState(false);
  const revealMemo = useCallback(() => {
    if (isXl) onUnfoldDesktop?.();
    else onOpen();
    setMemoOpen(true);
  }, [isXl, onOpen, onUnfoldDesktop]);
  // 마지막으로 실제 편집 초점을 둔 대상(공유 노트 또는 특정 메모 범위)을 기억한다. 선택 조작만으로는 바꾸지 않는다.
  const [stampTarget, setStampTarget] = useState<LockedRangeTarget>({ kind: "note" });
  const [nextTitle, setNextTitle] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  // 구간 찍기: 시작 시각과 원래 대상(노트·메모 범위)을 함께 고정해, 접거나 초점을 옮겨도 비밀 메모 구간이 다른 곳에 들어가지 않게 한다.
  const [activeRange, setActiveRange] = useState<ActiveRange | null>(null);

  const tab = useTabLocation();
  const active = tab?.active ?? true;
  const foreground = tab?.visible ?? active;
  const panelVisible = foreground && (isXl ? !desktopFolded : open);
  const drawerActive = foreground && !isXl && open;
  const panes = usePaneControls();
  const focusPeerDate = (studentId: string, date: string) => {
    if (!panes?.focusMemo(studentId, date)) return false;
    if (drawerActive) onClose();
    return true;
  };
  const wasVisibleRef = useRef(panelVisible);
  const wasDrawerActiveRef = useRef(drawerActive);

  useEffect(() => {
    onStatusChange?.({ timerRunning: timer.running, memoFailed });
  }, [memoFailed, onStatusChange, timer.running]);

  // 접기·닫기 뒤 다시 열 때 aside 스크롤 위치를 복원한다(display:none은 scrollTop을 0으로 초기화한다).
  useLayoutEffect(() => {
    const aside = asideRef.current;
    if (!aside) return;
    if (panelVisible && !wasVisibleRef.current && savedScrollTopRef.current > 0) {
      aside.scrollTop = savedScrollTopRef.current;
    }
  }, [panelVisible]);

  // 1280px 미만 서랍 모드: 같은 패널 인스턴스를 유지한 채 바깥 영역 전체(사이드바·상단 막대·본문·녹음 칸·미니 플레이어)를 inert/aria-hidden으로 막는다.
  // 아래 초점 복귀 effect보다 먼저 선언해 닫힐 때 바깥 inert가 먼저 풀린 뒤 열기 버튼으로 초점이 돌아가게 한다.
  useLayoutEffect(() => {
    if (!drawerActive) return;
    const aside = asideRef.current;
    if (!aside) return;

    const modified: { element: HTMLElement; addedInert: boolean; prevAriaHidden: string | null }[] = [];
    let current: HTMLElement | null = aside;
    while (current && current !== document.body) {
      const parent: HTMLElement | null = current.parentElement;
      if (!parent) break;
      for (const child of Array.from(parent.children)) {
        if (child === current || !(child instanceof HTMLElement)) continue;
        if (SKIP_INERT_TAGS.has(child.tagName) || child.hasAttribute("data-lesson-drawer-backdrop")) continue;
        const addedInert = !child.inert;
        const prevAriaHidden = child.getAttribute("aria-hidden");
        if (addedInert) child.inert = true;
        child.setAttribute("aria-hidden", "true");
        modified.push({ element: child, addedInert, prevAriaHidden });
      }
      current = parent;
    }

    const onWindowKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      event.preventDefault();
      onCloseRef.current();
    };
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (aside.closest("[hidden], [inert]") || target instanceof Node && aside.contains(target)) return;
      const first = visibleFocusables(aside)[0];
      (first ?? aside).focus({ preventScroll: true });
    };
    window.addEventListener("keydown", onWindowKeyDown);
    document.addEventListener("focusin", onFocusIn, true);
    return () => {
      window.removeEventListener("keydown", onWindowKeyDown);
      document.removeEventListener("focusin", onFocusIn, true);
      for (const entry of modified) {
        if (entry.addedInert) entry.element.inert = false;
        if (entry.prevAriaHidden === null) entry.element.removeAttribute("aria-hidden");
        else entry.element.setAttribute("aria-hidden", entry.prevAriaHidden);
      }
    };
  }, [drawerActive]);

  // 접기 전 내부 초점은 열기 키로, 다시 열거나 넓은 화면→모달 서랍으로 전환될 때는 마지막 유효한 조작(또는 서랍 첫 표시 버튼)으로 돌린다.
  useEffect(() => {
    const previous = wasVisibleRef.current;
    const previousDrawer = wasDrawerActiveRef.current;
    wasVisibleRef.current = panelVisible;
    wasDrawerActiveRef.current = drawerActive;
    const enteredDrawer = !previousDrawer && drawerActive;
    if (previous === panelVisible && !enteredDrawer) return;
    const aside = asideRef.current;
    if (!panelVisible) {
      const hadFocusInside = focusInsideRef.current || Boolean(aside?.contains(document.activeElement));
      focusInsideRef.current = false;
      if (foreground && (hadFocusInside || previousDrawer)) onReturnFocus?.();
      return;
    }
    if (!aside) return;
    if (enteredDrawer && previous === panelVisible) {
      const currentActive = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (isUsableFocusTarget(aside, currentActive)) return;
    }
    if (isUsableFocusTarget(aside, lastValidFocusRef.current)) {
      lastValidFocusRef.current.focus({ preventScroll: true });
    } else if (drawerActive) {
      const first = visibleFocusables(aside)[0];
      (first ?? aside).focus({ preventScroll: true });
    }
  }, [foreground, drawerActive, onReturnFocus, panelVisible]);

  const current = structure.tracks.at(-1) ?? null;
  const upcoming = nextTrackNumber(structure);

  // 시점·구간 찍기는 마지막으로 실제 편집 초점을 둔 편집기(공유 노트 또는 특정 메모 범위)에 넣는다.
  useEffect(() => {
    const root = noteContainerRef.current;
    if (!root) return;
    const remember = (event: FocusEvent) => {
      const element = event.target instanceof Element ? event.target : null;
      const privateMemo = element?.closest<HTMLElement>("[data-private-memo-editor]");
      if (privateMemo) {
        setStampTarget({
          kind: "memo",
          scopeKey: privateMemo.dataset.memoScope ?? null,
          label: privateMemo.dataset.memoLabel ?? "메모",
        });
        return;
      }
      const next = lessonTargetOf(element);
      if (next === "note") {
        setStampTarget({ kind: "note" });
      } else if (next === "memo") {
        setStampTarget({ kind: "memo", scopeKey: null, label: "메모" });
      }
    };
    root.addEventListener("focusin", remember);
    return () => root.removeEventListener("focusin", remember);
  }, [noteContainerRef]);

  const targetLabel = (target: LockedRangeTarget): string => (target.kind === "note" ? "노트" : target.label);

  const currentMemoScope = () =>
    memoRoot.current?.querySelector<HTMLElement>("[data-private-memo-editor]")?.dataset.memoScope ?? null;

  const timestamp = () => (timer.started ? lessonTimestampText(timer.readSeconds()) : null);
  const focusNoteOnInsert = !drawerActive;

  const withEditor = (run: (target: NonNullable<typeof editor>) => void) => {
    if (!lessonSelected) return;
    if (!editor || editor.isDestroyed) {
      setNotice("노트 편집기가 아직 준비되지 않았습니다.");
      return;
    }
    setNotice(null);
    run(editor);
  };

  const nextTrack = () => withEditor((target) => {
    insertNextTrack(target, { title: nextTitle, timestamp: timestamp(), focus: focusNoteOnInsert });
    setNextTitle("");
  });
  const songFeedback = () => withEditor((target) => insertSongFeedback(target, { focus: focusNoteOnInsert }));
  const transitionNote = () => withEditor((target) => {
    if (!insertTransitionNote(target, { timestamp: timestamp(), focus: focusNoteOnInsert })) {
      setNotice("먼저 다음 곡으로 첫 트랙을 넣습니다.");
    }
  });
  const tag = (label: string) => withEditor((target) => insertLessonTag(target, label, { focus: focusNoteOnInsert }));

  const insertStampForTarget = (lockedTarget: LockedRangeTarget, text: string, isRangeCompletion = false) => {
    if (!lessonSelected) return false;
    if (lockedTarget.kind === "memo") {
      // 닫힌 수업 도구나 접힌 메모·다른 메모 범위로 시점을 넣지 않으며, 비밀 메모용 입력이 공유 노트로 떨어지지도 않게 한다.
      if (!panelVisible || !memoOpen) {
        setNotice(
          isRangeCompletion && panelVisible
            ? "구간을 넣을 곳이 바뀌었습니다. 메모를 열고 다시 눌러 주세요."
            : "메모가 닫혀 있어 시점을 넣지 않았습니다. 메모를 열고 다시 눌러 주세요.",
        );
        return false;
      }
      const mountedScope = currentMemoScope();
      if (lockedTarget.scopeKey !== null && mountedScope !== lockedTarget.scopeKey) {
        setNotice(
          isRangeCompletion
            ? "구간을 넣을 곳이 바뀌었습니다. 시작한 메모로 돌아간 뒤 다시 눌러 주세요."
            : "마지막으로 편집한 메모가 열려 있지 않아 시점을 넣지 않았습니다. 메모를 열고 다시 눌러 주세요.",
        );
        return false;
      }
      const target = memoRoot.current ? lessonTargetEditor(memoRoot.current, "memo") : null;
      if (!target) {
        setNotice("메모를 열고 다시 눌러 주세요.");
        return false;
      }
      setNotice(null);
      insertLessonLine(target, text);
      return true;
    }
    const root = noteContainerRef.current;
    const target = editor ?? (root ? lessonTargetEditor(root, "note") : null);
    if (!target || target.isDestroyed || !target.isEditable) {
      setNotice("노트 편집기가 아직 준비되지 않았습니다.");
      return false;
    }
    setNotice(null);
    insertLessonLine(target, text, { focus: focusNoteOnInsert });
    return true;
  };

  const stamp = () => {
    if (!lessonSelected) return;
    const target = stampTarget;
    if (target.kind === "memo") {
      if (!panelVisible || !memoOpen) {
        setNotice("메모가 닫혀 있어 시점을 넣지 않았습니다. 메모를 열고 다시 눌러 주세요.");
        return;
      }
      if (target.scopeKey !== null && currentMemoScope() !== target.scopeKey) {
        setNotice("마지막으로 편집한 메모가 열려 있지 않아 시점을 넣지 않았습니다. 메모를 열고 다시 눌러 주세요.");
        return;
      }
    }
    // 시작 전에 찍으면 그 순간을 믹스 시작으로 삼는다.
    if (!timer.running && !timer.started) timer.toggle();
    insertStampForTarget(target, lessonTimestampText(timer.started ? timer.readSeconds() : 0));
  };

  const stampRange = () => {
    if (!lessonSelected) return;
    if (activeRange === null) {
      const target = stampTarget;
      if (target.kind === "memo") {
        if (!panelVisible || !memoOpen) {
          setNotice("메모를 열고 다시 눌러 주세요.");
          return;
        }
        if (target.scopeKey !== null && currentMemoScope() !== target.scopeKey) {
          setNotice("마지막으로 편집한 메모가 열려 있지 않아 구간을 시작하지 않았습니다. 해당 메모로 돌아가거나 편집기를 누른 뒤 다시 시도해 주세요.");
          return;
        }
        if (!memoRoot.current || !lessonTargetEditor(memoRoot.current, "memo")) {
          setNotice("메모를 열고 다시 눌러 주세요.");
          return;
        }
      }
      if (!timer.running && !timer.started) timer.toggle();
      setNotice(null);
      setActiveRange({ start: timer.started ? timer.readSeconds() : 0, target });
      return;
    }
    if (activeRange.target.kind === "memo") {
      if (!panelVisible) {
        setNotice("메모가 닫혀 있어 시점을 넣지 않았습니다. 메모를 열고 다시 눌러 주세요.");
        return;
      }
      if (!memoOpen || (activeRange.target.scopeKey !== null && currentMemoScope() !== activeRange.target.scopeKey)) {
        setNotice("구간을 넣을 곳이 바뀌었습니다. 메모를 열고 다시 눌러 주세요.");
        return;
      }
    }
    const end = timer.started ? timer.readSeconds() : 0;
    if (end <= activeRange.start) {
      setNotice("구간 끝은 시작보다 뒤여야 합니다. 조금 더 진행한 뒤 눌러 주세요.");
      return;
    }
    if (insertStampForTarget(activeRange.target, lessonTimestampRangeText(activeRange.start, end), true)) {
      setActiveRange(null);
    }
  };

  const resetTimer = () => {
    setActiveRange(null);
    timer.reset();
  };

  const actionsRef = useRef({ nextTrack, songFeedback, transitionNote, stamp, stampRange, toggle: timer.toggle });
  useEffect(() => {
    actionsRef.current = { nextTrack, songFeedback, transitionNote, stamp, stampRange, toggle: timer.toggle };
  });
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if (!active || !lessonSelected) return;
      const root = noteContainerRef.current;
      if (!(event.target instanceof Node) || !root?.contains(event.target) || root.closest("[inert]")) return;
      if (!event.altKey || event.metaKey || event.ctrlKey || event.shiftKey || event.isComposing) return;
      // 비공개 메모 편집 중에는 공유 노트 전용 단축키(Alt+N/F/M)가 초점을 옮기지 않게 일반 입력에 맡긴다.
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
  }, [active, lessonSelected, noteContainerRef]);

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

  // CSS xl:flex가 hidden 속성을 덮지 않도록 desktopFolded일 때는 xl:flex를 붙이지 않는다.
  const asideDisplayClass = cn(
    open ? "flex" : "hidden",
    !paneSplit && desktopFolded && open && "xl:hidden",
    !paneSplit && !desktopFolded && !open && "xl:flex",
  );

  const handleAsideKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (!drawerActive) return;
    if (event.key === "Escape" && !event.defaultPrevented && !event.nativeEvent.isComposing) {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const aside = asideRef.current;
    if (!aside) return;
    const items = visibleFocusables(aside);
    if (items.length === 0) {
      event.preventDefault();
      aside.focus({ preventScroll: true });
      return;
    }
    const first = items[0]!;
    const last = items[items.length - 1]!;
    const active = document.activeElement;
    if (event.shiftKey) {
      if (active === first || active === aside || !aside.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last || !aside.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <>
      {drawerActive ? (
        <div
          aria-hidden="true"
          data-lesson-drawer-backdrop=""
          className={cn("portal-backdrop fixed inset-0 z-30 bg-scrim", !paneSplit && "xl:hidden")}
          onClick={onClose}
        />
      ) : null}
      <aside
        id={panelId}
        ref={asideRef}
        role={drawerActive ? "dialog" : undefined}
        aria-modal={drawerActive ? true : undefined}
        tabIndex={-1}
        aria-labelledby={headingId}
        hidden={!panelVisible}
        inert={!panelVisible || undefined}
        data-tools-fold={desktopFolded ? "folded" : "open"}
        onScroll={() => {
          if (asideRef.current && panelVisible) savedScrollTopRef.current = asideRef.current.scrollTop;
        }}
        onFocusCapture={(event) => {
          focusInsideRef.current = true;
          const target = event.target;
          if (target instanceof HTMLElement && target !== asideRef.current && !target.closest("[data-panel-dismiss]")) {
            lastValidFocusRef.current = target;
          }
        }}
        onBlurCapture={(event) => {
          const next = event.relatedTarget;
          if (!(next instanceof Node) || !asideRef.current?.contains(next)) {
            focusInsideRef.current = false;
          }
        }}
        onKeyDown={handleAsideKeyDown}
        className={cn(
          "z-40 flex-col gap-5 overflow-y-auto bg-sidebar p-4 focus:outline-none",
          // 좁은 화면: 아래에서 올라오는 서랍, 중간 화면: 오른쪽 서랍, 넓은 화면: 노트 옆 고정 칸
          "fixed inset-x-0 bottom-0 max-h-[78dvh] shadow-sheet md:shadow-overlay",
          "md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:w-[360px]",
          // 넓은 화면 고정 칸은 미니 플레이어가 켜져 있으면 그 높이만큼 짧아져 끝 줄이 가려지지 않는다.
          !paneSplit && "xl:sticky xl:top-[var(--work-sticky-offset,0px)] xl:z-auto xl:h-[calc(100dvh-var(--mini-player-offset,0px)-var(--work-sticky-offset,0px))] xl:shadow-none",
          !paneSplit && LESSON_PANEL_WIDTH,
          asideDisplayClass,
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id={headingId} className="inline-flex min-w-0 items-center gap-1.5 text-sm font-semibold text-foreground">
            <Lock className="size-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span className="shrink-0">{lessonSelected ? "수업 도구" : "비공개 메모"}</span>
            <span className="truncate text-xs font-normal text-muted-foreground">
              {isGroup ? `· 그룹레슨 · ${groupName}` : "· 나만 보기"}
            </span>
          </h2>
          {onFoldDesktop && isXl ? (
            <PanelToggle
              side="right"
              expanded={!desktopFolded}
              controls={panelId}
              label="수업 도구 접기"
              data-panel-dismiss=""
              className="hidden xl:inline-flex"
              onClick={onFoldDesktop}
            />
          ) : null}
          {!isXl ? (
            <Button type="button" variant="ghost" size="icon" data-panel-dismiss="" className={paneSplit ? undefined : "xl:hidden"} onClick={onClose} aria-label="수업 도구 닫기">
              <X className="size-4" strokeWidth={1.8} aria-hidden="true" />
            </Button>
          ) : null}
        </div>

        {lessonSelected && noteId && studentAccess ? (
          <NoteStudentAccessControl noteId={noteId} initialReadOnly={studentAccess.readOnly} isGroup={isGroup}
            onChange={studentAccess.onChange} />
        ) : null}

        <section aria-label="지금 트랙" hidden={!lessonSelected} className={cn("flex-col gap-3 bg-row p-3.5", lessonSelected && "flex")}>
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
              className="h-9 border-0 border-b-2 border-input bg-muted px-2.5 font-sans text-base tracking-normal md:text-sm touch:text-base! text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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

        <section aria-labelledby={`${headingId}-tags`} hidden={!lessonSelected} className={cn("flex-col gap-2", lessonSelected && "flex")}>
          <h3 id={`${headingId}-tags`} className="label-ko text-muted-foreground">빠른 태그 · 지금 쓰는 줄 앞에 붙습니다</h3>
          <div className="flex flex-wrap gap-1.5 touch:gap-2">{tagButtons("h-[30px]")}</div>
        </section>

        <section aria-labelledby={`${headingId}-set`} hidden={!lessonSelected} className={cn("flex-col gap-1.5", lessonSelected && "flex")}>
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
                      onClick={() => editor && focusLessonTrack(editor, track.number, { focus: focusNoteOnInsert })}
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
            hidden={!lessonSelected}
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
          <div id={`${headingId}-timer`} hidden={!lessonSelected || !timerOpen} className="bg-background p-3">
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
                  variant={activeRange === null ? "secondary" : "outline"}
                  size="sm"
                  onMouseDown={keepEditorFocus}
                  onClick={stampRange}
                  aria-keyshortcuts="Alt+R"
                  aria-pressed={activeRange !== null}
                  className={activeRange === null ? undefined : "bg-foreground text-background hover:bg-foreground/90"}
                >
                  {activeRange === null ? "구간 찍기" : <>구간 끝 <span className="font-mono tabular-nums">({formatLessonClock(activeRange.start)}~)</span></>}
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={resetTimer} disabled={!timer.started}>
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  초기화
                </Button>
              </div>
              {activeRange !== null ? (
                <p className="flex flex-wrap items-center gap-x-2 text-xs leading-5 text-secondary-foreground">
                  {formatLessonClock(activeRange.start)}부터 {targetLabel(activeRange.target)} 구간을 재는 중 · 다시 누르면 {targetLabel(activeRange.target)}에 끝을 찍습니다
                  <button
                    type="button"
                    onClick={() => setActiveRange(null)}
                    className="-my-3 inline-flex h-11 items-center bg-plate-key px-2.5 text-xs font-medium text-foreground hover:bg-plate-key-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:my-0 md:h-7"
                  >
                    취소
                  </button>
                </p>
              ) : null}
              <p className="text-xs leading-5 text-muted-foreground">
                {activeRange !== null
                  ? `타이머가 돌면 다음 곡·전환 칸에 시점이 붙습니다 · 시점 찍기(⌥T)는 ${targetLabel(stampTarget)}에, 진행 중인 구간 끝(⌥R)은 ${targetLabel(activeRange.target)}에 넣습니다`
                  : `타이머가 돌면 다음 곡·전환 칸에 시점이 붙습니다 · 시점 찍기(⌥T)·구간 찍기(⌥R)는 ${targetLabel(stampTarget)}에 넣습니다`}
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
                <DatedMemoSlot
                  config={memo}
                  noteId={noteId}
                  anchorStudentId={studentId}
                  actorId={actorId}
                  visible={memoOpen}
                  reveal={revealMemo}
                  beforeRevealPeer={drawerActive ? onClose : undefined}
                  focusPeerDate={focusPeerDate}
                  onFailureChange={setMemoFailed}
                />
              </div>
            </>
          ) : null}
        </section>
      </aside>

      {/* 좁은 화면: 서랍을 열지 않고 다음 곡·곡/전환·태그를 누르는 아래 고정 막대(MobileAdminNoteLesson 보드). */}
      <section
        aria-label="수업 도구 · 지금 트랙"
        className={cn(
          "lesson-live-bar fixed inset-x-0 bottom-0 z-30 flex-col gap-2.5 bg-panel px-3 pt-2.5 transition-[left] duration-[var(--duration-standard)] ease-studio motion-reduce:transition-none md:left-[calc(var(--app-sidebar-width)+env(safe-area-inset-left))]",
          "pb-[max(1rem,env(safe-area-inset-bottom))] xl:hidden",
          open || liveBarFolded ? "hidden" : "flex",
        )}
      >
        <div className="flex items-center gap-1.5">
          <div className="scroll-row flex min-w-0 flex-1 gap-1.5 touch:gap-2">{tagButtons("h-8")}</div>
          {onFoldLiveBar ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="빠른 도구 접기"
              onClick={onFoldLiveBar}
              className="shrink-0"
            >
              <ChevronDown className="size-4" strokeWidth={1.8} aria-hidden="true" />
            </Button>
          ) : null}
        </div>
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
      </section>
    </>
  );
}
