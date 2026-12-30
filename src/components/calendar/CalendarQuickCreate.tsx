/**
 * @file src/components/calendar/CalendarQuickCreate.tsx
 * @description 캘린더 칸을 누르거나 끌어 고른 자리에서 바로 노트·일정·레슨을 만드는 창.
 * 넓은 화면은 고른 칸 옆의 300px 떠 있는 창(캔버스 AdminSchedule), 좁은 화면은 아래 시트(MobileQuickCreate).
 */
"use client";

import { NotifyStudentsOption, useNotifyStudents } from "@/components/push/NotifyStudentsOption";
import { useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useProgressRouter } from "@/components/app-shell/NavigationProgress";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Content as ModalContent } from "@radix-ui/react-dialog";
import { Dialog, DialogOverlay, DialogPortal, DialogTitle } from "@/components/ui/dialog";
import { useOverlayFocus } from "@/components/ui/use-overlay-focus";
import { announce } from "@/components/ui/live-announcer";
import { useNarrowViewport } from "./useNarrowViewport";
import { createCalendarEvent } from "@/lib/actions/calendarEvents";
import { createGroupLesson, createLesson } from "@/lib/actions/lessons";
import { CALENDAR_EVENT_TITLE_MAX_LENGTH } from "@/lib/calendar-event-contract";
import { formatKstDateLabel, parseKstDateTimeInput } from "@/lib/date-input";
import { PRIVATE_NOTE_MAX_TITLE_LENGTH } from "@/lib/private-note-continuity";
import { createCalendarEventUnifiedItem, createLessonUnifiedItem } from "@/lib/unified-item-normalization";
import type { UnifiedItem } from "@/lib/utils/unifiedItemUtils";
import {
  getQuickCreateDefaults,
  type CalendarQuickCreateKind,
  type CalendarQuickCreateSelection,
} from "@/lib/calendar-quick-create";
import { cn } from "@/lib/utils";
import { formatDayLong } from "./calendar-dates";
import { findStudentLessonGroup, LessonRecipientChoice, LessonRecipientSummary, memberGroupLessonTagFor } from "./LessonRecipientChoice";
import { tagMemberGroupLesson } from "@/lib/group-lesson-items";
import { LESSON_WITH_GROUP_FIELD } from "@/lib/lesson-group-rules";
import { NativeSelect } from "@/components/ui/native-select";
import { FIELD_SURFACE_CLASS } from "@/components/ui/input";

export type QuickCreateStudentChoice = { id: string; label: string };
/** 관리자 "전체 학생"에서 레슨 대상으로 고를 수 있는 그룹. 고르면 멤버마다 레슨이 하나씩 생긴다. */
export type QuickCreateGroupChoice = { id: string; label: string; members: QuickCreateStudentChoice[] };
export const GROUP_CHOICE_PREFIX = "group:";

/** 그룹레슨 예약 결과를 멤버별 레슨 항목으로 만든다(화면은 다시 합쳐 보인다). */
export function createGroupLessonItems(
  lessons: readonly { id: string; studentId: string; scheduledAt: string }[],
  group: QuickCreateGroupChoice,
): UnifiedItem[] {
  return lessons.map((lesson) => {
    const label = group.members.find((member) => member.id === lesson.studentId)?.label ?? group.label;
    return createLessonUnifiedItem(
      { id: lesson.id, scheduledAt: new Date(lesson.scheduledAt) },
      { id: lesson.studentId, email: label, displayName: label },
    );
  });
}

export function groupLessonNotice(group: QuickCreateGroupChoice): string {
  return `${group.members.map((member) => member.label).join(" · ")}에게 레슨이 하나씩 들어갑니다.`;
}

export type CalendarQuickCreateOptions = {
  /**
   * 노트 composer 주소. 없으면 노트를 만들 수 없다.
   * "전체 학생"(studentChoices)이면 창에서 고른 학생 id를 세 번째 값으로 받는다.
   */
  buildNoteHref?: (dateKey: string, title: string, studentId: string) => string;
  canCreateEvent: boolean;
  canCreateLesson: boolean;
  studentId: string;
  spaceLabel: string;
  /**
   * 관리자 일정 "전체 학생": 만들 학생을 먼저 고르게 한다(필수). 노트·레슨은 고른 학생 스페이스에 만든다.
   * 학생 개인 일정(canCreateEvent)은 학생 본인 스페이스에서만 열리므로 함께 쓰지 않는다.
   */
  studentChoices?: readonly QuickCreateStudentChoice[];
  /**
   * studentChoices와 함께 쓰면 레슨 대상에 그룹이 나온다. 학생 한 명 화면(studentChoices 없음)에서는 그 학생의 그룹을 찾아
   * 레슨 "받는 학생"으로 그룹 전체를 고르게 한다.
   */
  groupChoices?: readonly QuickCreateGroupChoice[];
};

/**
 * 만든 뒤 창이 닫혀 초점이 body로 떨어졌으면 달력에 새로 그려진 그 항목(제목이 같은 칩)으로 옮긴다.
 * 칩을 찾지 못하면(다른 달·접힌 칸) 그대로 둔다. 결과는 live 안내로 함께 알린다.
 */
function focusCreatedChip(title: string) {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (document.activeElement && document.activeElement !== document.body) return;
    const chip = [...document.querySelectorAll<HTMLElement>(".fc-event")]
      .find((element) => element.getClientRects().length > 0 && (element.textContent ?? "").includes(title));
    if (!chip) return;
    if (!chip.hasAttribute("tabindex") && !chip.matches("a[href], button")) chip.tabIndex = -1;
    chip.focus({ preventScroll: true });
  }));
}

/** 만들 수 있는 항목이 하나라도 있을 때만 빠른 만들기를 연다. */
export function canUseQuickCreate(options: CalendarQuickCreateOptions | undefined): options is CalendarQuickCreateOptions {
  return Boolean(options && (options.buildNoteHref || options.canCreateEvent || options.canCreateLesson));
}

/** 버튼에서 연 창은 버튼 바로 아래에 붙인다. */
export function getQuickCreateAnchor(element: HTMLElement): { x: number; y: number } {
  const rect = element.getBoundingClientRect();
  return { x: rect.left + Math.min(rect.width, 300) / 2, y: rect.bottom };
}

type Props = {
  selection: CalendarQuickCreateSelection;
  anchor: { x: number; y: number } | null;
  options: CalendarQuickCreateOptions;
  onCreated: (item: UnifiedItem) => void;
  onClose: () => void;
};

const KIND_META: Record<CalendarQuickCreateKind, { label: string; submit: string }> = {
  note: { label: "노트", submit: "노트 쓰기" },
  event: { label: "일정", submit: "일정 만들기" },
  lesson: { label: "레슨", submit: "레슨 예약" },
};

const PANEL_WIDTH = 300;
const VIEWPORT_GUTTER = 12;
export function CalendarQuickCreate({ selection, anchor, options, onCreated, onClose }: Props) {
  const router = useProgressRouter();
  const titleId = useId();
  const errorId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const kinds = (["note", "event", "lesson"] as const).filter((kind) =>
    kind === "note" ? Boolean(options.buildNoteHref) : kind === "event" ? options.canCreateEvent : options.canCreateLesson,
  );
  const defaults = getQuickCreateDefaults(selection, kinds);
  const [kind, setKind] = useState<CalendarQuickCreateKind>(defaults.kind);
  const [title, setTitle] = useState("");
  const [start, setStart] = useState(defaults.start);
  const [end, setEnd] = useState(defaults.end);
  const push = useNotifyStudents();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sheet = useNarrowViewport();
  const { captureFocus, restoreFocus } = useOverlayFocus();
  const [position, setPosition] = useState<CSSProperties>({});
  const [kindChosen, setKindChosen] = useState(false);
  const studentChoices = options.studentChoices;
  const [chosenStudentId, setChosenStudentId] = useState("");
  const studentSelectRef = useRef<HTMLSelectElement>(null);
  const studentSelectId = useId();
  const chosenStudent = studentChoices?.find((student) => student.id === chosenStudentId) ?? null;
  const groupChoices = kind === "lesson" && studentChoices ? options.groupChoices ?? [] : [];
  // 학생 한 명 화면: 그 학생이 그룹 멤버면 "받는 학생"으로 그룹 전체를 고를 수 있다(캔버스 UxReview1120Lessons ⑥).
  const memberGroup = kind === "lesson" && !studentChoices ? findStudentLessonGroup(options.groupChoices, options.studentId) : null;
  const [lessonWithGroup, setLessonWithGroup] = useState(false);
  const chosenGroup = groupChoices.find((group) => `${GROUP_CHOICE_PREFIX}${group.id}` === chosenStudentId) ?? null;
  // 학생을 고르는 창이면 고른 학생(레슨은 그룹도), 아니면 지금 학생 스페이스가 대상이다.
  const target = studentChoices
    ? chosenStudent ? { id: chosenStudent.id, label: chosenStudent.label } : chosenGroup ? { id: chosenGroup.id, label: chosenGroup.label } : null
    : { id: options.studentId, label: options.spaceLabel };

  // 창이 열린 채 다른 칸을 고르면 시각을 새 선택으로 옮기고, 입력한 제목과 직접 고른 유형은 그대로 둔다.
  const selectionKey = `${selection.startStr}|${selection.endStr}|${selection.allDay}`;
  const [appliedSelectionKey, setAppliedSelectionKey] = useState(selectionKey);
  if (appliedSelectionKey !== selectionKey) {
    setAppliedSelectionKey(selectionKey);
    setStart(defaults.start);
    setEnd(defaults.end);
    setError(null);
    if (!kindChosen || !kinds.includes(kind)) setKind(defaults.kind);
  }

  // 폼 높이(오류·대상·종류), 회전, 화면 키보드가 바뀌어도 보이는 영역 안에 둔다.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    const viewport = window.visualViewport;
    const place = () => {
      const width = viewport?.width || window.innerWidth;
      const height = viewport?.height || window.innerHeight;
      const y = viewport?.offsetTop ?? 0;
      const maxHeight = Math.max(0, height - VIEWPORT_GUTTER * 2);
      if (sheet) {
        setPosition({ maxHeight, bottom: Math.max(0, window.innerHeight - height - y) });
        return;
      }
      const x = viewport?.offsetLeft ?? 0;
      const panelWidth = Math.min(PANEL_WIDTH, width - VIEWPORT_GUTTER * 2);
      const panelHeight = Math.min(panel?.offsetHeight ?? 0, maxHeight);
      const left = (anchor?.x ?? x + width / 2) - panelWidth / 2;
      const below = anchor ? anchor.y + 8 : y + (height - panelHeight) / 3;
      const bottomLimit = y + height - panelHeight - VIEWPORT_GUTTER;
      const top = anchor && below > bottomLimit ? anchor.y - panelHeight - 8 : below;
      setPosition({
        left: Math.max(x + VIEWPORT_GUTTER, Math.min(left, x + width - panelWidth - VIEWPORT_GUTTER)),
        top: Math.max(y + VIEWPORT_GUTTER, Math.min(top, bottomLimit)),
        width: panelWidth,
        maxHeight,
      });
    };
    place();
    const observer = new ResizeObserver(place);
    if (panel && !sheet) observer.observe(panel);
    window.addEventListener("resize", place);
    viewport?.addEventListener("resize", place);
    viewport?.addEventListener("scroll", place);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
      viewport?.removeEventListener("resize", place);
      viewport?.removeEventListener("scroll", place);
    };
  }, [anchor, sheet]);

  const focusField = () => {
    (studentSelectRef.current ?? titleRef.current ?? panelRef.current)?.focus({ preventScroll: true });
  };
  useLayoutEffect(() => {
    if (!sheet) focusField();
  }, [sheet]);

  // 바깥을 누르면 닫되, 입력한 제목이 있으면 실수로 잃지 않게 창을 유지한다.
  useLayoutEffect(() => {
    if (sheet) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (pending || panelRef.current?.contains(event.target as Node)) return;
      if (kind !== "lesson" && title.trim()) {
        titleRef.current?.focus({ preventScroll: true });
        return;
      }
      onClose();
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    return () => document.removeEventListener("pointerdown", handlePointerDown, true);
  }, [kind, onClose, pending, sheet, title]);

  async function submit() {
    if (pending) return;
    setError(null);
    const trimmed = title.trim();
    if (!target) {
      setError("학생을 골라 주세요.");
      studentSelectRef.current?.focus();
      return;
    }
    if (kind === "note") {
      if (!options.buildNoteHref) return;
      router.push(options.buildNoteHref(defaults.dateKey, trimmed, target.id));
      onClose();
      return;
    }
    const startDate = parseKstDateTimeInput(start);
    if (!startDate) {
      setError("시작 시간을 확인해 주세요.");
      return;
    }
    setPending(true);
    try {
      if (kind === "event") {
        if (!trimmed) {
          setError("일정 제목을 입력해 주세요.");
          titleRef.current?.focus();
          return;
        }
        const formData = new FormData();
        formData.set("title", trimmed);
        formData.set("eventType", "PRACTICE");
        formData.set("startTime", start);
        formData.set("endTime", end);
        formData.set("description", "");
        const result = await createCalendarEvent({}, formData);
        if (!result.event) {
          setError(result.error ?? "일정을 만들지 못했습니다.");
          return;
        }
        onCreated(createCalendarEventUnifiedItem({
          ...result.event,
          startTime: new Date(result.event.startTime),
          endTime: result.event.endTime ? new Date(result.event.endTime) : null,
        }, { id: target.id, email: target.label, displayName: target.label }));
        announce(`‘${trimmed}’ 일정을 만들었습니다.`);
        focusCreatedChip(trimmed);
      } else {
        const formData = new FormData();
        formData.set("pushMode", push.mode);
        formData.set("scheduledAt", start);
        if (chosenGroup) {
          const result = await createGroupLesson(chosenGroup.id, {}, formData);
          if (!result.lessons) {
            setError(result.error ?? "그룹레슨을 예약하지 못했습니다.");
            return;
          }
          push.reset();
          for (const item of createGroupLessonItems(result.lessons, chosenGroup)) onCreated(item);
          announce("그룹레슨을 예약했습니다.");
          onClose();
          return;
        }
        const withGroup = memberGroup !== null && lessonWithGroup;
        if (withGroup) formData.set(LESSON_WITH_GROUP_FIELD, "1");
        const result = await createLesson(target.id, {}, formData);
        if (!result.lesson) {
          setError(result.error ?? "레슨을 예약하지 못했습니다.");
          return;
        }
        push.reset();
        const created = createLessonUnifiedItem(
          { id: result.lesson.id, scheduledAt: new Date(result.lesson.scheduledAt) },
          { id: target.id, email: target.label, displayName: target.label },
        );
        onCreated(withGroup ? tagMemberGroupLesson(created, memberGroupLessonTagFor(memberGroup, target.id)) : created);
        announce("레슨을 예약했습니다.");
      }
      onClose();
    } catch {
      setError("저장 결과를 확인하지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
    } finally {
      setPending(false);
    }
  }

  const Meta = KIND_META[kind];
  const showTitle = kind !== "lesson";
  const maxTitle = kind === "note" ? PRIVATE_NOTE_MAX_TITLE_LENGTH : CALENDAR_EVENT_TITLE_MAX_LENGTH;
  const caption = [formatKstDateLabel(defaults.dateKey), defaults.spanLabel, options.canCreateLesson && !studentChoices ? options.spaceLabel : null]
    .filter(Boolean)
    .join(" · ");
  const timeInput = cn(FIELD_SURFACE_CLASS, "h-11 w-full rounded-touch px-3 font-mono text-base md:fine-hover:h-[30px] md:w-[150px] md:rounded-md md:px-2 md:fine-hover:text-xs");

  const form = (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      className="flex flex-col gap-4 md:gap-3"
      aria-describedby={error ? errorId : undefined}
    >
      <div className="flex items-center justify-between gap-3">
        {sheet ? (
          <DialogTitle className="pr-0 text-md font-semibold">{formatDayLong(defaults.dateKey)}에 만들기</DialogTitle>
        ) : (
          <h2 id={titleId} className="text-xs font-normal text-muted-foreground">{caption}</h2>
        )}
        <button
          type="button"
          onClick={onClose}
          disabled={pending}
          aria-label="빠른 만들기 닫기"
          className="-mr-3 flex size-11 shrink-0 items-center justify-center rounded-touch text-secondary-foreground hover:bg-plate-key focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden"
        >
          <X className="size-[18px]" strokeWidth={1.6} aria-hidden="true" />
        </button>
      </div>

      {studentChoices ? (
        <label htmlFor={studentSelectId} className="flex flex-col gap-1.5 text-ui text-secondary-foreground md:flex-row md:items-center md:justify-between md:text-xs md:text-muted-foreground">
          {groupChoices.length > 0 ? "대상" : "학생"}
          <NativeSelect
            ref={studentSelectRef}
            id={studentSelectId}
            value={chosenStudentId}
            onChange={(event) => {
              setChosenStudentId(event.target.value);
              setError(null);
            }}
            required
            aria-required="true"
            aria-invalid={error !== null && !target ? true : undefined}
            className="h-11 w-full rounded-touch px-3 text-base md:fine-hover:h-[30px] md:w-[150px] md:rounded-md md:px-2 md:fine-hover:text-xs"
          >
            <option value="">{groupChoices.length > 0 ? "대상 고르기" : "학생 고르기"}</option>
            {groupChoices.length > 0 ? (
              <>
                <optgroup label="그룹">
                  {groupChoices.map((group) => (
                    <option key={group.id} value={`${GROUP_CHOICE_PREFIX}${group.id}`}>{group.label} ({group.members.length}명)</option>
                  ))}
                </optgroup>
                <optgroup label="학생">
                  {studentChoices.map((student) => (
                    <option key={student.id} value={student.id}>{student.label}</option>
                  ))}
                </optgroup>
              </>
            ) : studentChoices.map((student) => (
              <option key={student.id} value={student.id}>{student.label}</option>
            ))}
          </NativeSelect>
        </label>
      ) : null}
      {chosenGroup ? <p className="text-xs text-muted-foreground">{groupLessonNotice(chosenGroup)}</p> : null}

      {kinds.length > 1 ? (
        <div
          role="radiogroup"
          aria-label="만들 항목"
          className="flex h-12 gap-0.5 rounded-lg bg-muted p-0.5 md:fine-hover:h-8 md:rounded-md"
          onKeyDown={(event) => {
            // 라디오 묶음 규칙: 화살표로 고르고, 탭 정지는 선택된 항목 하나만 둔다.
            const step = event.key === "ArrowRight" || event.key === "ArrowDown"
              ? 1
              : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
            if (!step) return;
            event.preventDefault();
            const next = kinds[(kinds.indexOf(kind) + step + kinds.length) % kinds.length];
            setKind(next);
            setKindChosen(true);
            event.currentTarget.querySelector<HTMLElement>(`[data-kind="${next}"]`)?.focus();
          }}
        >
          {kinds.map((candidate) => {
            const checked = candidate === kind;
            return (
              <button
                key={candidate}
                type="button"
                role="radio"
                data-kind={candidate}
                aria-checked={checked}
                tabIndex={checked ? 0 : -1}
                onClick={(event) => {
                  setKind(candidate);
                  setKindChosen(true);
                  // 마우스로 고르면 바로 제목을 이어 쓰게 한다. 키보드 선택은 포커스를 그대로 둔다.
                  if (event.detail > 0 && candidate !== "lesson") {
                    requestAnimationFrame(() => titleRef.current?.focus({ preventScroll: true }));
                  }
                }}
                className={cn(
                  "flex-1 rounded-touch text-md transition-colors duration-[var(--duration-fast)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:rounded-sm md:text-xs",
                  checked ? "bg-foreground font-medium text-background" : "text-secondary-foreground hover:text-foreground",
                )}
              >
                {KIND_META[candidate].label}
              </button>
            );
          })}
        </div>
      ) : null}

      {showTitle ? (
        <input
          ref={titleRef}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={maxTitle}
          placeholder={kind === "note" ? "새 노트 제목" : "일정 제목"}
          aria-label={kind === "note" ? "노트 제목" : "일정 제목"}
          className={cn(FIELD_SURFACE_CLASS, "h-[52px] w-full px-3 text-xl font-semibold touch:text-xl! md:fine-hover:h-9 md:px-2.5 md:fine-hover:text-md")}
        />
      ) : null}

      {kind !== "note" ? (
        <div className="flex flex-col gap-3 md:gap-2">
          <label className="flex flex-col gap-1.5 text-ui text-secondary-foreground md:flex-row md:items-center md:justify-between md:text-xs md:text-muted-foreground">
            시작
            <input
              type="datetime-local"
              value={start}
              onChange={(event) => setStart(event.target.value)}
              required
              className={timeInput}
            />
          </label>
          {kind === "event" ? (
            <label className="flex flex-col gap-1.5 text-ui text-secondary-foreground md:flex-row md:items-center md:justify-between md:text-xs md:text-muted-foreground">
              종료
              <input
                type="datetime-local"
                value={end}
                min={start}
                onChange={(event) => setEnd(event.target.value)}
                className={timeInput}
              />
            </label>
          ) : null}
        </div>
      ) : (
        <p className="text-ui text-muted-foreground md:text-xs">이 날짜의 노트를 만들고 바로 이어서 씁니다.</p>
      )}

      {memberGroup ? (
        <LessonRecipientChoice
          studentId={options.studentId}
          studentLabel={options.spaceLabel}
          group={memberGroup}
          withGroup={lessonWithGroup}
          onChange={setLessonWithGroup}
          disabled={pending}
        />
      ) : null}

      {error ? (
        <p id={errorId} role="alert" className="text-ui text-destructive md:text-xs">{error}</p>
      ) : null}

      {kind === "lesson" ? (
        <LessonRecipientSummary student={target?.label} group={chosenGroup ?? (lessonWithGroup ? memberGroup : null)} />
      ) : null}
      {kind === "lesson" ? <NotifyStudentsOption choice={push} disabled={pending} /> : null}
      <div className="flex items-center justify-end gap-1.5 touch:gap-2">
        <Button type="button" variant="ghost" className="hidden h-[30px] px-2.5 text-xs md:inline-flex" onClick={onClose} disabled={pending}>
          취소
        </Button>
        <Button type="submit" size="touch" className="w-full md:h-[30px] md:w-auto md:rounded-md md:px-3 md:text-xs" disabled={pending} aria-busy={pending}>
          {pending ? "저장 중..." : Meta.submit}
        </Button>
      </div>
    </form>
  );

  // 폭이 바뀌어도 제목·날짜·종류는 그대로 둔다. 시트에서만 공통 모달의 배경 비활성화·초점 순환을 쓴다.
  if (sheet) {
    return (
      <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
        <DialogPortal>
          <DialogOverlay className="z-[var(--z-overlay)]" />
          <ModalContent
            ref={panelRef}
            aria-modal="true"
            aria-describedby={undefined}
            className="calendar-quick-create portal-dialog fixed inset-x-0 bottom-0 z-[var(--z-overlay)] overflow-y-auto overscroll-contain bg-surface-elevated px-5 pb-[calc(2.125rem+env(safe-area-inset-bottom))] pt-2 shadow-sheet focus-visible:outline-none"
            style={{ maxHeight: position.maxHeight, bottom: position.bottom }}
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              captureFocus();
              focusField();
            }}
            onCloseAutoFocus={(event) => {
              // 시트를 닫지 않고 넓은 창으로 바꾼 경우 새 입력의 초점을 지킨다.
              if (!panelRef.current) restoreFocus(event);
              event.preventDefault();
            }}
            onEscapeKeyDown={(event) => { if (pending) event.preventDefault(); }}
            onPointerDownOutside={(event) => {
              if (pending || (kind !== "lesson" && title.trim())) event.preventDefault();
            }}
          >
            <span aria-hidden="true" className="mx-auto mb-4 block h-1 w-9 bg-border" />
            {form}
          </ModalContent>
        </DialogPortal>
      </Dialog>
    );
  }

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-labelledby={titleId}
      tabIndex={-1}
      data-state="open"
      className="calendar-quick-create portal-dialog fixed z-[var(--z-overlay)] overflow-y-auto overscroll-contain bg-surface-elevated p-3.5 shadow-overlay focus-visible:outline-none"
      style={position}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !pending) {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      {form}
    </div>
  );
}
