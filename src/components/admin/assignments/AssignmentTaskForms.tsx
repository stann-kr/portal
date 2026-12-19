/**
 * @file src/components/admin/assignments/AssignmentTaskForms.tsx
 * @description 관리자 과제 내기(한 번)·정기 과제 폼. 학생 상세 과제 탭의 패널이 열고 닫는다.
 * 저장 중에는 링크 이동·문서 이탈을 막고, 만들기는 operationId로 재전송을 한 번만 저장한다.
 * React 19는 form action이 끝나면 결과와 관계없이 uncontrolled 입력을 기본값으로 되돌리므로,
 * 저장 실패(요일 누락·버전 충돌 등) 뒤에도 쓴 내용이 남도록 모든 입력을 state로 둔다.
 * 저장에 성공하면 패널이 폼을 닫고, 고치기 폼은 `id:version` key로 새로 그려진다.
 * 만들기 폼은 입력·작성 정보(operationId)·"다른 학생에게도 내기" 학생 목록을 이 기기에 보관한다(local draft).
 * 여러 학생 중 일부만 저장된 뒤 새로고침해 다시 내도 같은 학생·같은 operationId로 보내 학생별로 한 번만 저장된다.
 * 고치기 폼도 고치던 내용을 이 기기에 보관한다(설명이 길 수 있다). 보관본은 고치기 시작한 version을 함께 두고,
 * 그 사이 다른 곳에서 과제가 바뀌었으면 되살리기만 하고 저장은 막는다(바뀐 내용을 모르고 덮지 않게).
 */
"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ChoiceGroup } from "@/components/ui/choice-group";
import { Input } from "@/components/ui/input";
import {
  createAssignmentRecurrence,
  createAssignmentTask,
  updateAssignmentRecurrence,
  updateAssignmentTask,
  type AssignmentRecurrenceItem,
  type AssignmentTaskActionState,
  type AssignmentTaskItem,
} from "@/lib/actions/assignmentTasks";
import {
  ASSIGNMENT_FORMAT_LABELS,
  ASSIGNMENT_SUBMISSION_FORMATS,
  RECURRENCE_MAX_INTERVAL_WEEKS,
  RECURRENCE_MAX_OCCURRENCES,
  WEEKDAY_LABELS,
  weekdayListFromMask,
  type AssignmentSubmissionFormatValue,
} from "@/lib/assignment-recurrence";
import {
  ASSIGNMENT_DESCRIPTION_MAX_LENGTH,
  ASSIGNMENT_TITLE_MAX_LENGTH,
  htmlToPlainText,
} from "@/lib/assignment-submission";
import { CREATION_OPERATION_FIELD, createCreationOperationId, parseCreationOperationId } from "@/lib/creation-operation";
import { DraftStatus } from "@/components/editor/DraftStatus";
import { createDocumentDraftKey } from "@/lib/form-draft";
import { useFormDraft } from "@/lib/hooks/useFormDraft";
import { toKstDateInputValue, toKstDateTimeInputValue } from "@/lib/date-input";
import { useBusyNavigationGuard } from "@/lib/hooks/useBusyNavigationGuard";
import type { StudentOption } from "@/lib/actions/students";
import { cn } from "@/lib/utils";
import { ErrorText } from "@/components/ui/error-text";

// 칸 이름은 한글 라벨(Jost 12px, 자간 0.04em). 칸 안 글자에는 라벨 자간을 물려주지 않는다.
const FIELD_LABEL = "label-ko flex flex-col gap-1.5 text-muted-foreground [&_input]:tracking-normal [&_textarea]:tracking-normal [&_select]:tracking-normal";
const TEXTAREA_CLASS =
  "min-h-20 w-full resize-y border-0 border-b-2 border-input bg-muted px-3 py-2 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50 md:fine-hover:text-body";
const FORM_CLASS = "flex flex-col gap-4 bg-panel p-4";
// 168px 날짜 칸에서도 모바일 16px 글자와 브라우저의 달력 버튼을 함께 보인다.
const RECURRENCE_DATE_CLASS = "font-mono max-md:@max-[184px]:px-1 max-md:@max-[184px]:tracking-tight";
const FORMAT_OPTIONS = ASSIGNMENT_SUBMISSION_FORMATS.map((value) => ({ value, label: ASSIGNMENT_FORMAT_LABELS[value] }));
/** 월요일부터 보이는 요일 순서(값은 bit 번호: 0 = 일요일). */
const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

function splitDue(dueAt: Date | null): { date: string; time: string } {
  if (!dueAt) return { date: "", time: "" };
  const [date = "", time = ""] = toKstDateTimeInputValue(dueAt).split("T");
  return { date, time };
}

function useSubmitAction(
  run: (previous: AssignmentTaskActionState, data: FormData) => Promise<AssignmentTaskActionState>,
  onDone: () => void,
) {
  const [state, action, isPending] = useActionState<AssignmentTaskActionState, FormData>(async (previous, data) => {
    let result: AssignmentTaskActionState;
    try {
      result = await run(previous, data);
    } catch {
      return { error: "저장 결과를 확인하지 못했습니다. 목록을 새로고침해 확인한 뒤 다시 시도해 주세요." };
    }
    if (result.success) onDone();
    return result;
  }, {});
  useBusyNavigationGuard(isPending);
  return { state, action, isPending };
}

const readString = (value: unknown, fallback: string) => (typeof value === "string" ? value : fallback);
const readStringList = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []);

/**
 * 만들기·고치기 폼의 local draft. 값이 바뀔 때마다 보관하고(바꾼 것이 없으면 지운다), 저장에 성공하거나 취소하면 지운다.
 */
function useTaskFormDraft<T extends object>({
  actorId,
  contextId,
  values,
  empty,
  restore,
}: {
  actorId: string;
  contextId: string;
  values: T;
  /** 만들기는 빈 폼, 고치기는 처음 값 그대로일 때. */
  empty: boolean;
  restore: (saved: Partial<Record<keyof T, unknown>>) => void;
}) {
  const restoreRef = useRef(restore);
  useEffect(() => { restoreRef.current = restore; });
  // 되살린 횟수. 되살린 값이 form에 들어오는 render와 같은 render에서 늘어난다.
  const [restoreCount, setRestoreCount] = useState(0);
  const seenRestoreCountRef = useRef(0);
  const draft = useFormDraft<T>(createDocumentDraftKey("assignment-feedback", actorId, contextId), (saved) => {
    setRestoreCount((count) => count + 1);
    restoreRef.current(saved as Partial<Record<keyof T, unknown>>);
  });
  const signature = JSON.stringify(values);
  const lastSignatureRef = useRef(signature);
  const valuesRef = useRef(values);
  useEffect(() => { valuesRef.current = values; });
  const { loaded, save, clear } = draft;
  useEffect(() => {
    if (restoreCount !== seenRestoreCountRef.current) {
      // 방금 되살린 값은 이미 보관돼 있다. 다시 보관하면 '복원했습니다' 안내가 곧바로 지워진다.
      seenRestoreCountRef.current = restoreCount;
      lastSignatureRef.current = signature;
      return;
    }
    if (!loaded || signature === lastSignatureRef.current) return;
    lastSignatureRef.current = signature;
    if (empty) clear({ reason: "empty" });
    else save(valuesRef.current);
  }, [clear, empty, loaded, restoreCount, save, signature]);
  return draft;
}

/** 고치기 보관본의 기준 version. 없거나 이상하면 그 보관본은 되살리지 않는다(무엇을 고치던 것인지 알 수 없다). */
function readBaseVersion(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : null;
}

const STALE_EDIT_DRAFT =
  "이 기기에 남아 있던 고치던 내용을 되살렸습니다. 그 사이 다른 곳에서 바뀌어 이대로는 저장할 수 없습니다. 필요한 내용을 복사해 두고 취소한 뒤 다시 고쳐 주세요.";

function TitleAndDescription({
  idPrefix,
  title,
  onTitleChange,
  description,
  onDescriptionChange,
  disabled,
}: {
  idPrefix: string;
  title: string;
  onTitleChange: (value: string) => void;
  description: string;
  onDescriptionChange: (value: string) => void;
  disabled: boolean;
}) {
  return (
    <>
      <label htmlFor={`${idPrefix}-title`} className={FIELD_LABEL}>
        제목
        <Input
          id={`${idPrefix}-title`}
          name="title"
          value={title}
          onChange={(event) => onTitleChange(event.target.value)}
          maxLength={ASSIGNMENT_TITLE_MAX_LENGTH}
          placeholder="예: 이번 주 믹스셋 녹음"
          required
          disabled={disabled}
        />
      </label>
      <label htmlFor={`${idPrefix}-description`} className={FIELD_LABEL}>
        설명 (선택)
        <textarea
          id={`${idPrefix}-description`}
          name="description"
          value={description}
          onChange={(event) => onDescriptionChange(event.target.value)}
          rows={3}
          maxLength={ASSIGNMENT_DESCRIPTION_MAX_LENGTH}
          placeholder="연습할 내용이나 제출 방법을 적어 주세요."
          disabled={disabled}
          className={TEXTAREA_CLASS}
        />
      </label>
    </>
  );
}

function FormatField({
  value,
  onChange,
  disabled,
  note,
}: {
  value: AssignmentSubmissionFormatValue;
  onChange: (value: AssignmentSubmissionFormatValue) => void;
  disabled: boolean;
  note?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <ChoiceGroup label="제출 형식" options={FORMAT_OPTIONS} value={value} onChange={onChange} variant="segment" disabled={disabled} />
      <input type="hidden" name="submissionFormat" value={value} />
      {value === "ANALYSIS" ? (
        <p className="text-xs text-muted-foreground">학생은 믹스셋 링크와 함께 평점·추천 여부·한줄평·시점 메모를 적습니다.</p>
      ) : null}
      {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
    </div>
  );
}

/**
 * 같은 과제를 다른 학생에게도 내는 체크박스(UsabilityBundle ⑭). 지금 학생은 항상 받으므로 체크된 채 잠근다.
 * 고른 학생마다 과제(또는 정기 과제 규칙)가 따로 만들어지고 각자 알림을 받는다.
 */
/** 과제 만들기 "받는 학생"에 쓰는 그룹레슨 그룹(이름과 멤버 id). */
export type AssignmentLessonGroup = { name: string; memberIds: readonly string[] };

function AlsoStudentsField({
  studentId,
  options,
  group,
  selected,
  onChange,
  disabled,
  idPrefix,
}: {
  studentId: string;
  options: StudentOption[];
  group: AssignmentLessonGroup | null;
  selected: readonly string[];
  onChange: (next: string[]) => void;
  disabled: boolean;
  idPrefix: string;
}) {
  const current = options.find((option) => option.id === studentId);
  const others = options.filter((option) => option.id !== studentId);
  if (others.length === 0) return null;
  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter((value) => value !== id) : [...selected, id]);
  const rowClass = "flex min-h-11 items-center gap-2 text-md md:fine-hover:min-h-7 md:text-body";
  const boxClass = "size-4 shrink-0 accent-[var(--color-foreground)]";
  // 그룹 멤버 중 고를 수 있는 학생(활성 학생 목록에 있는 학생)만 그룹 전체에 넣는다.
  const partners = group ? others.filter((option) => group.memberIds.includes(option.id)) : [];
  const groupAll = partners.length > 0 && selected.length === partners.length && partners.every((option) => selected.includes(option.id));
  return (
    // 이름은 legend 대신 aria-labelledby로 붙인다. legend는 상자 윗변에 걸치고, "받는 학생" 줄보다 위로 끌려 올라간다(C-12).
    <fieldset aria-labelledby={`${idPrefix}-also-heading`} className="flex flex-col gap-1 bg-background px-3.5 pb-3 pt-1" disabled={disabled}>
      {group && partners.length > 0 ? (
        <div className="flex flex-col gap-1.5 pb-2 pt-2">
          <span id={`${idPrefix}-recipients`} className="label-ko text-muted-foreground">받는 학생</span>
          <div
            role="radiogroup"
            aria-labelledby={`${idPrefix}-recipients`}
            className="flex flex-wrap gap-1.5 touch:gap-2"
            onKeyDown={(event) => {
              // 두 칸뿐이라 방향키는 다른 쪽을 고르고 그 칸으로 옮긴다.
              if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
              event.preventDefault();
              onChange(groupAll ? [] : partners.map((option) => option.id));
              event.currentTarget.querySelector<HTMLElement>(`[data-group-all="${String(!groupAll)}"]`)?.focus();
            }}
          >
            {[
              { value: false, label: `${current?.name ?? "지금 학생"}만` },
              { value: true, label: `${group.name} 전체 (${partners.length + 1}명)` },
            ].map((choice) => (
              <button
                key={String(choice.value)}
                type="button"
                role="radio"
                aria-checked={choice.value ? groupAll : selected.length === 0}
                // 다른 학생을 직접 골라 둘 다 아니면 첫 칸으로 들어온다.
                tabIndex={(choice.value ? groupAll : !groupAll) ? 0 : -1}
                data-group-all={String(choice.value)}
                onClick={() => onChange(choice.value ? partners.map((option) => option.id) : [])}
                className="h-11 bg-plate-key px-3 text-ui text-secondary-foreground hover:bg-plate-key-hi aria-checked:bg-foreground aria-checked:font-medium aria-checked:text-background md:fine-hover:h-8"
              >
                {choice.label}
              </button>
            ))}
          </div>
          {groupAll ? (
            <p className="text-xs text-muted-foreground">
              {[current?.name ?? "지금 학생", ...partners.map((option) => option.name)].join(" · ")}에게 각각 들어갑니다. 낸 뒤에는 학생별로 고칩니다.
            </p>
          ) : null}
        </div>
      ) : null}
      <span id={`${idPrefix}-also-heading`} className="label-ko pt-2 text-muted-foreground">다른 학생에게도 내기</span>
      <label htmlFor={`${idPrefix}-also-current`} className={rowClass}>
        <input id={`${idPrefix}-also-current`} type="checkbox" checked disabled className={boxClass} />
        {current?.name ?? "지금 학생"} <span className="text-xs text-muted-foreground">(지금 학생)</span>
      </label>
      {others.map((option) => (
        <label key={option.id} htmlFor={`${idPrefix}-also-${option.id}`} className={rowClass}>
          <input
            id={`${idPrefix}-also-${option.id}`}
            type="checkbox"
            name="alsoStudentId"
            value={option.id}
            checked={selected.includes(option.id)}
            onChange={() => toggle(option.id)}
            className={boxClass}
          />
          {option.name}
        </label>
      ))}
    </fieldset>
  );
}

/** 현재 화면의 학생과 실제로 추가 선택한 학생만 센다. 부분 선택에는 그룹 이름을 붙이지 않는다. */
function AssignmentRecipients({ studentId, options, group, selected }: {
  studentId: string;
  options: StudentOption[];
  group: AssignmentLessonGroup | null;
  selected: readonly string[];
}) {
  const recipients = options.filter((option) => option.id === studentId || selected.includes(option.id));
  if (!recipients.some((option) => option.id === studentId)) return null;
  const partners = group ? options.filter((option) => group.memberIds.includes(option.id)) : [];
  const all = group && partners.length > 1 && recipients.length === partners.length && recipients.every((option) => group.memberIds.includes(option.id));
  const label = all ? group.name : recipients.map((option) => option.name).join(" · ");
  return <p className="break-words text-ui text-secondary-foreground">받는 학생 · {label} ({recipients.length}명)</p>;
}

function FormActions({ isPending, submitLabel, submitDisabled = false, onCancel }: { isPending: boolean; submitLabel: string; submitDisabled?: boolean; onCancel: () => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="submit" pending={isPending} disabled={submitDisabled} className="max-md:h-11">
        {isPending ? "저장 중..." : submitLabel}
      </Button>
      <Button type="button" variant="outline" onClick={onCancel} disabled={isPending} className="max-md:h-11">
        취소
      </Button>
    </div>
  );
}

/**
 * "마감 없음" 선택(2026-11-27 사용자 요청). 고르면 마감 칸을 비활성으로 두어 보내지 않고, 서버는 noDue로 마감을 비운다.
 * 한 번 과제는 마감 칸이 비어도 마감 없음이지만, 고르는 칸을 따로 두어 비운 것이 실수인지 의도인지 구분한다.
 */
function NoDueToggle({ idPrefix, checked, onChange, disabled }: { idPrefix: string; checked: boolean; onChange: (next: boolean) => void; disabled: boolean }) {
  return (
    <label htmlFor={`${idPrefix}-no-due`} className="flex min-h-11 w-fit items-center gap-2 text-md md:fine-hover:min-h-7 md:text-body">
      <input
        id={`${idPrefix}-no-due`}
        type="checkbox"
        name="noDue"
        value="1"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        disabled={disabled}
        className="size-4 shrink-0 accent-[var(--color-foreground)]"
      />
      마감 없음
    </label>
  );
}

function readNoDue(saved: Record<string, unknown>, fallback: boolean): boolean {
  return typeof saved.noDue === "boolean" ? saved.noDue : fallback;
}

/** 한 번 과제 내기·고치기. 제출이 있으면 형식은 바꿀 수 없다. */
export function AssignmentTaskForm({
  actorId,
  studentId,
  task,
  studentOptions = [],
  lessonGroup = null,
  initialGroupAll = false,
  onDone,
  onCancel,
}: {
  /** 이 기기 보관본(local draft)의 주인. */
  actorId: string;
  studentId: string;
  task?: AssignmentTaskItem;
  /** 만들 때 받는 학생을 처음부터 그룹 전체로 고른다("+ 만들기"의 그룹 과제). 보관본이 있으면 보관본을 따른다. */
  initialGroupAll?: boolean;
  /** 만들 때만 쓰는 "다른 학생에게도 내기" 학생 목록. */
  studentOptions?: StudentOption[];
  /** 이 학생의 그룹레슨 그룹. 있으면 "받는 학생"으로 그룹 전체를 한 번에 고른다. */
  lessonGroup?: AssignmentLessonGroup | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [format, setFormat] = useState<AssignmentSubmissionFormatValue>(task?.submissionFormat ?? "MIX");
  const [title, setTitle] = useState(task?.title ?? "");
  const [description, setDescription] = useState(() => htmlToPlainText(task?.descriptionHtml));
  const [dueDate, setDueDate] = useState(() => splitDue(task?.dueAt ?? null).date);
  const [dueTime, setDueTime] = useState(() => splitDue(task?.dueAt ?? null).time);
  // 고칠 때는 지금 마감이 없으면 "마감 없음"으로 시작한다. 새 과제는 마감을 정하는 쪽이 기본이다.
  const [noDue, setNoDue] = useState(() => Boolean(task) && task?.dueAt === null);
  const [dueError, setDueError] = useState(false);
  const [operationId, setOperationId] = useState(createCreationOperationId);
  // 그룹 과제로 열었으면 그룹 멤버를 처음부터 고른다. 이 처음 값은 "아직 아무것도 쓰지 않음"으로 본다(보관·이탈 보호 없음).
  const [initialAlsoStudentIds] = useState<string[]>(() => (
    !task && initialGroupAll && lessonGroup
      ? studentOptions.filter((option) => option.id !== studentId && lessonGroup.memberIds.includes(option.id)).map((option) => option.id)
      : []
  ));
  const [alsoStudentIds, setAlsoStudentIds] = useState<string[]>(initialAlsoStudentIds);
  const alsoStudentsUntouched = alsoStudentIds.length === initialAlsoStudentIds.length
    && alsoStudentIds.every((id) => initialAlsoStudentIds.includes(id));
  const creating = !task;
  const formatLocked = Boolean(task?.submission);
  // 고치기: 처음 값과 고치기 시작한 version. 보관본을 되살리면 보관본의 version을 그대로 보낸다.
  const [initial] = useState(() => ({ format, title, description, dueDate, dueTime, noDue }));
  const [baseVersion, setBaseVersion] = useState(task?.version ?? 0);
  const staleDraft = Boolean(task) && baseVersion !== task?.version;
  const draft = useTaskFormDraft({
    actorId,
    contextId: task ? `assignment-task-edit:${task.id}` : `assignment-task-new:${studentId}`,
    values: creating
      ? { format, title, description, dueDate, dueTime, noDue, alsoStudentIds, operationId }
      : { format, title, description, dueDate, dueTime, noDue, baseVersion },
    empty: creating
      ? !title && !description && !dueDate && !dueTime && !noDue && alsoStudentsUntouched && format === "MIX"
      : format === initial.format && title === initial.title && description === initial.description && dueDate === initial.dueDate && dueTime === initial.dueTime && noDue === initial.noDue,
    restore: (saved: Record<string, unknown>) => {
      if (!creating) {
        const savedVersion = readBaseVersion(saved.baseVersion);
        if (savedVersion === null) return;
        setBaseVersion(savedVersion);
      }
      if (!formatLocked && typeof saved.format === "string" && (ASSIGNMENT_SUBMISSION_FORMATS as readonly string[]).includes(saved.format)) setFormat(saved.format as AssignmentSubmissionFormatValue);
      setTitle(readString(saved.title, ""));
      setDescription(readString(saved.description, ""));
      setDueDate(readString(saved.dueDate, ""));
      setDueTime(readString(saved.dueTime, ""));
      // 이 칸이 생기기 전 보관본: 고치기는 마감 날짜가 비어 있었으면 마감 없음이었다.
      setNoDue(readNoDue(saved, !creating && !readString(saved.dueDate, "")));
      // 보관한 뒤 수강 종료된 학생은 고를 수 없으므로 되살리지 않는다(체크박스 없이 버튼 인원에만 남지 않게).
      setAlsoStudentIds(readStringList(saved.alsoStudentIds).filter((id) => id !== studentId && studentOptions.some((option) => option.id === id)));
      const savedOperationId = parseCreationOperationId(saved.operationId);
      if (savedOperationId) setOperationId(savedOperationId);
    },
  });
  const { state, action, isPending } = useSubmitAction(
    (previous, data) => (task
      ? updateAssignmentTask(studentId, task.id, previous, data)
      : createAssignmentTask(studentId, previous, data)),
    () => {
      draft.clear({ reason: "submitted" });
      onDone();
    },
  );
  const idPrefix = task ? `task-edit-${task.id}` : "task-new";
  const cancel = () => {
    draft.clear({ reason: "discard" });
    onCancel();
  };

  return (
    <form
      action={action}
      className={FORM_CLASS}
      aria-label={task ? `${task.title} 고치기` : "과제 내기"}
      onBlur={draft.flush}
      onSubmit={(event) => {
        // 보관본을 읽기 전이나 다른 탭 보관본과 충돌하면 보내지 않는다(작성 정보가 바뀌어 중복 저장되지 않게).
        // 되살린 보관본의 기준 version이 지금과 다르면 보내지 않는다(그 사이 바뀐 내용을 덮지 않게).
        if (!draft.loaded || !draft.canSubmit || staleDraft) event.preventDefault();
        else draft.flush();
      }}
    >
      {task ? <input type="hidden" name="version" value={baseVersion} /> : (
        <input type="hidden" name={CREATION_OPERATION_FIELD} value={operationId} />
      )}
      <TitleAndDescription
        idPrefix={idPrefix}
        title={title}
        onTitleChange={setTitle}
        description={description}
        onDescriptionChange={setDescription}
        disabled={isPending}
      />
      <FormatField
        value={format}
        onChange={setFormat}
        disabled={isPending || formatLocked}
        note={formatLocked ? "학생이 이미 제출해 형식은 바꿀 수 없습니다." : undefined}
      />
      <div className="flex flex-col gap-2">
        <NoDueToggle idPrefix={idPrefix} checked={noDue} onChange={setNoDue} disabled={isPending} />
        <div className={cn("grid gap-3 sm:grid-cols-2", noDue && "opacity-50")}>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${idPrefix}-due-date`} className={FIELD_LABEL}>
              {noDue ? "마감 날짜" : "마감 날짜 (필수)"}
              <Input
                id={`${idPrefix}-due-date`}
                name="dueDate"
                type="date"
                value={dueDate}
                onChange={(event) => {
                  setDueDate(event.target.value);
                  setDueError(false);
                }}
                // 브라우저 기본 말풍선 대신 칸 아래 문구로 알린다.
                onInvalid={(event) => {
                  event.preventDefault();
                  setDueError(true);
                  event.currentTarget.focus();
                }}
                required={!noDue}
                disabled={isPending || noDue}
                aria-invalid={dueError && !noDue ? true : undefined}
                aria-describedby={dueError && !noDue ? `${idPrefix}-due-error` : undefined}
                className="font-mono"
              />
            </label>
            {dueError && !noDue ? (
              <ErrorText id={`${idPrefix}-due-error`}>마감 날짜를 고르거나 위의 &lsquo;마감 없음&rsquo;을 켜 주세요.</ErrorText>
            ) : null}
          </div>
          <label htmlFor={`${idPrefix}-due-time`} className={FIELD_LABEL}>
            마감 시각 (선택, 비우면 23:59)
            <Input id={`${idPrefix}-due-time`} name="dueTime" type="time" value={dueTime} onChange={(event) => setDueTime(event.target.value)} disabled={isPending || noDue} className="font-mono" />
          </label>
        </div>
      </div>
      {task ? null : (
        <AlsoStudentsField studentId={studentId} options={studentOptions} group={lessonGroup} selected={alsoStudentIds} onChange={setAlsoStudentIds} disabled={isPending} idPrefix={idPrefix} />
      )}
      {staleDraft ? <ErrorText role="alert">{STALE_EDIT_DRAFT}</ErrorText> : state.error ? <ErrorText role="alert">{state.error}</ErrorText> : null}
      <DraftStatus {...draft} onRestoreRecovery={draft.restoreRecovery} onDiscardRecovery={draft.discardRecovery} disabled={isPending} quiet />
      {task ? null : <AssignmentRecipients studentId={studentId} options={studentOptions} group={lessonGroup} selected={alsoStudentIds} />}
      <FormActions isPending={isPending} submitDisabled={staleDraft} submitLabel={task ? "저장" : alsoStudentIds.length > 0 ? `${alsoStudentIds.length + 1}명에게 과제 내기` : "과제 내기"} onCancel={cancel} />
    </form>
  );
}

/** 정기 과제 만들기·고치기. */
export function AssignmentRecurrenceForm({
  actorId,
  studentId,
  recurrence,
  referenceTime,
  studentOptions = [],
  lessonGroup = null,
  onDone,
  onCancel,
}: {
  /** 이 기기 보관본(local draft)의 주인. */
  actorId: string;
  studentId: string;
  recurrence?: AssignmentRecurrenceItem;
  /** 만들 때만 쓰는 "다른 학생에게도 내기" 학생 목록. */
  studentOptions?: StudentOption[];
  /** 이 학생의 그룹레슨 그룹. 있으면 "받는 학생"으로 그룹 전체를 한 번에 고른다. */
  lessonGroup?: AssignmentLessonGroup | null;
  referenceTime: Date;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [format, setFormat] = useState<AssignmentSubmissionFormatValue>(recurrence?.submissionFormat ?? "MIX");
  const [days, setDays] = useState<number[]>(() => (recurrence ? weekdayListFromMask(recurrence.weekdays) : []));
  const [title, setTitle] = useState(recurrence?.title ?? "");
  const [description, setDescription] = useState(() => htmlToPlainText(recurrence?.descriptionHtml));
  const [intervalWeeks, setIntervalWeeks] = useState(String(recurrence?.intervalWeeks ?? 1));
  const intervalRef = useRef<HTMLSelectElement>(null);
  const [startDate, setStartDate] = useState(() => recurrence?.startDate ?? toKstDateInputValue(referenceTime));
  const [noDue, setNoDue] = useState(recurrence ? !recurrence.hasDue : false);
  // 마감 없는 규칙의 시각은 경계 23:59라 보이지 않고, 다시 마감을 켜면 기본 21:00에서 시작한다.
  const [dueTime, setDueTime] = useState(recurrence?.hasDue === false ? "21:00" : recurrence?.dueTime ?? "21:00");
  const [endDate, setEndDate] = useState(recurrence?.endDate ?? "");
  const [maxOccurrences, setMaxOccurrences] = useState(recurrence?.maxOccurrences == null ? "" : String(recurrence.maxOccurrences));
  const [operationId, setOperationId] = useState(createCreationOperationId);
  const [alsoStudentIds, setAlsoStudentIds] = useState<string[]>([]);
  const creating = !recurrence;
  const [initialStartDate] = useState(startDate);
  // 고치기: 처음 값과 고치기 시작한 version. 보관본을 되살리면 보관본의 version을 그대로 보낸다.
  const editable = { format, days, title, description, intervalWeeks, startDate, dueTime, noDue, endDate, maxOccurrences };
  const [initialSignature] = useState(() => JSON.stringify(editable));
  const [baseVersion, setBaseVersion] = useState(recurrence?.version ?? 0);
  const staleDraft = Boolean(recurrence) && baseVersion !== recurrence?.version;
  const draft = useTaskFormDraft({
    actorId,
    contextId: recurrence ? `assignment-recurrence-edit:${recurrence.id}` : `assignment-recurrence-new:${studentId}`,
    values: creating ? { ...editable, alsoStudentIds, operationId } : { ...editable, baseVersion },
    empty: creating
      ? !title && !description && days.length === 0 && !endDate && !maxOccurrences && alsoStudentIds.length === 0
        && format === "MIX" && intervalWeeks === "1" && startDate === initialStartDate && dueTime === "21:00" && !noDue
      : JSON.stringify(editable) === initialSignature,
    restore: (saved: Record<string, unknown>) => {
      if (!creating) {
        const savedVersion = readBaseVersion(saved.baseVersion);
        if (savedVersion === null) return;
        setBaseVersion(savedVersion);
      }
      if (typeof saved.format === "string" && (ASSIGNMENT_SUBMISSION_FORMATS as readonly string[]).includes(saved.format)) setFormat(saved.format as AssignmentSubmissionFormatValue);
      if (Array.isArray(saved.days)) setDays(saved.days.filter((day): day is number => Number.isInteger(day) && day >= 0 && day <= 6));
      setTitle(readString(saved.title, ""));
      setDescription(readString(saved.description, ""));
      setIntervalWeeks(readString(saved.intervalWeeks, "1"));
      setStartDate(readString(saved.startDate, initialStartDate));
      setDueTime(readString(saved.dueTime, "21:00"));
      setNoDue(readNoDue(saved, recurrence ? !recurrence.hasDue : false));
      setEndDate(readString(saved.endDate, ""));
      setMaxOccurrences(readString(saved.maxOccurrences, ""));
      // 보관한 뒤 수강 종료된 학생은 고를 수 없으므로 되살리지 않는다(체크박스 없이 버튼 인원에만 남지 않게).
      setAlsoStudentIds(readStringList(saved.alsoStudentIds).filter((id) => id !== studentId && studentOptions.some((option) => option.id === id)));
      const savedOperationId = parseCreationOperationId(saved.operationId);
      if (savedOperationId) setOperationId(savedOperationId);
    },
  });
  const { state, action, isPending } = useSubmitAction(
    (previous, data) => (recurrence
      ? updateAssignmentRecurrence(studentId, recurrence.id, previous, data)
      : createAssignmentRecurrence(studentId, previous, data)),
    () => {
      draft.clear({ reason: "submitted" });
      onDone();
    },
  );
  const cancel = () => {
    draft.clear({ reason: "discard" });
    onCancel();
  };
  const idPrefix = recurrence ? `recurrence-edit-${recurrence.id}` : "recurrence-new";
  // React는 controlled input·textarea의 기본값만 value에 맞추고 select option의 selected 속성(defaultSelected)은
  // 맞추지 않아, form action 뒤 form.reset()이 반복 주기를 첫 option으로 되돌린다. 고른 값을 기본 선택으로 맞춰 둔다.
  useEffect(() => {
    for (const option of intervalRef.current?.options ?? []) option.toggleAttribute("selected", option.value === intervalWeeks);
  }, [intervalWeeks]);
  const toggleDay = (day: number) => setDays((current) => (current.includes(day) ? current.filter((value) => value !== day) : [...current, day]));

  return (
    <form
      action={action}
      className={cn(FORM_CLASS, "@container")}
      aria-label={recurrence ? `${recurrence.title} 정기 과제 고치기` : "정기 과제 만들기"}
      onBlur={draft.flush}
      onSubmit={(event) => {
        if (!draft.loaded || !draft.canSubmit || staleDraft) event.preventDefault();
        else draft.flush();
      }}
    >
      {recurrence ? <input type="hidden" name="version" value={baseVersion} /> : (
        <input type="hidden" name={CREATION_OPERATION_FIELD} value={operationId} />
      )}
      <TitleAndDescription
        idPrefix={idPrefix}
        title={title}
        onTitleChange={setTitle}
        description={description}
        onDescriptionChange={setDescription}
        disabled={isPending}
      />
      <FormatField value={format} onChange={setFormat} disabled={isPending} />
      <fieldset className="flex flex-col gap-2" disabled={isPending}>
        <legend className="label-ko mb-2 text-muted-foreground">요일</legend>
        <div className="grid grid-cols-[repeat(4,44px)] gap-1.5 @min-[344px]:flex">
          {WEEKDAY_ORDER.map((day) => {
            const checked = days.includes(day);
            return (
              <label
                key={day}
                className={cn(
                  "inline-flex h-11 min-w-11 cursor-pointer items-center justify-center px-3 text-ui has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring md:text-xs md:fine-hover:h-[30px] md:fine-hover:min-w-[30px]",
                  checked ? "bg-primary font-medium text-primary-foreground" : "bg-plate-key text-secondary-foreground hover:bg-plate-key-hi hover:text-foreground",
                )}
              >
                <input
                  type="checkbox"
                  name="weekdays"
                  value={day}
                  checked={checked}
                  onChange={() => toggleDay(day)}
                  className="sr-only"
                />
                {WEEKDAY_LABELS[day]}
              </label>
            );
          })}
        </div>
      </fieldset>
      <NoDueToggle idPrefix={idPrefix} checked={noDue} onChange={setNoDue} disabled={isPending} />
      <div className="grid grid-cols-1 gap-3 @min-[348px]:grid-cols-2 @min-[528px]:grid-cols-3">
        <label htmlFor={`${idPrefix}-interval`} className={FIELD_LABEL}>
          반복
          <select
            id={`${idPrefix}-interval`}
            ref={intervalRef}
            name="intervalWeeks"
            value={intervalWeeks}
            onChange={(event) => setIntervalWeeks(event.target.value)}
            disabled={isPending}
            className="h-11 border-0 border-b-2 border-input bg-muted px-3 text-base text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:fine-hover:h-8 md:fine-hover:text-ui"
          >
            {Array.from({ length: RECURRENCE_MAX_INTERVAL_WEEKS }, (_, index) => index + 1).map((weeks) => (
              <option key={weeks} value={weeks}>{weeks === 1 ? "매주" : `${weeks}주마다`}</option>
            ))}
          </select>
        </label>
        <label htmlFor={`${idPrefix}-start`} className={cn(FIELD_LABEL, "@container")}>
          시작일
          <Input
            id={`${idPrefix}-start`}
            name="startDate"
            type="date"
            value={startDate}
            onChange={(event) => setStartDate(event.target.value)}
            required
            disabled={isPending}
            className={RECURRENCE_DATE_CLASS}
          />
        </label>
        <label htmlFor={`${idPrefix}-due-time`} className={cn(FIELD_LABEL, noDue && "opacity-50")}>
          마감 시각
          <Input
            id={`${idPrefix}-due-time`}
            name="dueTime"
            type="time"
            value={noDue ? "" : dueTime}
            onChange={(event) => setDueTime(event.target.value)}
            required={!noDue}
            disabled={isPending || noDue}
            className="font-mono"
          />
        </label>
        <label htmlFor={`${idPrefix}-end`} className={cn(FIELD_LABEL, "@container")}>
          종료일 (선택)
          <Input id={`${idPrefix}-end`} name="endDate" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} disabled={isPending} className={RECURRENCE_DATE_CLASS} />
        </label>
        <label htmlFor={`${idPrefix}-max`} className={FIELD_LABEL}>
          횟수 (선택)
          <Input
            id={`${idPrefix}-max`}
            name="maxOccurrences"
            type="number"
            min={1}
            max={RECURRENCE_MAX_OCCURRENCES}
            value={maxOccurrences}
            onChange={(event) => setMaxOccurrences(event.target.value)}
            disabled={isPending}
            className="font-mono"
          />
        </label>
      </div>
      <p className="text-xs text-muted-foreground">
        {noDue ? "회차는 날짜 하루 단위로 만들어지고 마감 없이 열려 있습니다. 다음 회차 하나가 미리 보입니다." : "회차는 마감일 하루 단위로 만들어지고, 다음 회차 하나가 미리 보입니다."}
        {recurrence ? " 고치면 아직 마감 전이고 제출이 없는 회차만 새 내용으로 다시 만들고, 지난 회차와 제출된 회차는 그대로 둡니다." : ""}
      </p>
      {recurrence ? null : (
        <AlsoStudentsField studentId={studentId} options={studentOptions} group={lessonGroup} selected={alsoStudentIds} onChange={setAlsoStudentIds} disabled={isPending} idPrefix={idPrefix} />
      )}
      {staleDraft ? <ErrorText role="alert">{STALE_EDIT_DRAFT}</ErrorText> : state.error ? <ErrorText role="alert">{state.error}</ErrorText> : null}
      <DraftStatus {...draft} onRestoreRecovery={draft.restoreRecovery} onDiscardRecovery={draft.discardRecovery} disabled={isPending} quiet />
      {recurrence ? null : <AssignmentRecipients studentId={studentId} options={studentOptions} group={lessonGroup} selected={alsoStudentIds} />}
      <FormActions isPending={isPending} submitDisabled={staleDraft} submitLabel={recurrence ? "저장" : alsoStudentIds.length > 0 ? `${alsoStudentIds.length + 1}명에게 정기 과제 만들기` : "정기 과제 만들기"} onCancel={cancel} />
    </form>
  );
}
