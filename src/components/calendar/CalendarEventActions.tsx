"use client";

import { startTransition, useActionState, useEffect, useId, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import type { CalendarEventType } from "@/db/schema";
import {
  deleteCalendarEvent,
  moveCalendarEvent,
  updateCalendarEventDetails,
  type CreateEventState,
} from "@/lib/actions/calendarEvents";
import { CALENDAR_EVENT_EDIT_FIELDS, openedCalendarEventFieldName } from "@/lib/calendar-event-contract";
import { toKstDateTimeInputValue } from "@/lib/date-input";
import { createCalendarEventUnifiedItem } from "@/lib/unified-item-normalization";
import type { UnifiedItem } from "@/lib/utils/unifiedItemUtils";
import { GroupCopyMoveDialog } from "./GroupCopyMoveDialog";
import { CalendarEventFields, type CalendarEventFieldValues } from "./CalendarEventFields";

const EVENT_TYPES = new Set<CalendarEventType>(["LESSON", "PRACTICE", "GIG", "NOTE"]);

/**
 * 포탈 학생 일정(직접 만든 일정·연결 캘린더에서 들어온 일정)만 수정·삭제 대상이다. 레슨·외부 일정은 읽기 전용이다.
 * 학생 본인은 수정·삭제, 관리자는 시간 변경·삭제만 한다.
 */
export function isEditableCalendarEventItem(item: UnifiedItem): boolean {
  return item.type === "EVENT"
    && item.source.kind === "PORTAL"
    && item.source.entity === "CALENDAR_EVENT";
}

function fieldsFromItem(item: UnifiedItem): CalendarEventFieldValues {
  const description = item.description
    ?? (typeof item.metadata.description === "string" ? item.metadata.description : "");
  return {
    eventType: EVENT_TYPES.has(item.subType as CalendarEventType) ? item.subType as CalendarEventType : "NOTE",
    title: item.title,
    startTime: toKstDateTimeInputValue(item.date),
    endTime: item.endDate ? toKstDateTimeInputValue(new Date(item.endDate)) : "",
    description,
  };
}

export function CalendarEventActions({
  item,
  onUpdated,
  onDeleted,
  onBusyChange,
  onEditingChange,
  studentOwner,
}: {
  item: UnifiedItem;
  onUpdated: (item: UnifiedItem) => void;
  onDeleted: (item: UnifiedItem) => void;
  onBusyChange?: (busy: boolean) => void;
  onEditingChange?: (editing: boolean) => void;
  /** 관리자가 학생 일정을 볼 때 그 학생. 있으면 시간 변경·삭제만 보여 주고 확인 문구에 학생 이름을 넣는다. */
  studentOwner?: { id: string; name: string };
}) {
  const [mode, setMode] = useState<"view" | "edit" | "confirm-delete">("view");
  const [fields, setFields] = useState(() => fieldsFromItem(item));
  // 수정을 시작할 때의 값. 서버가 이 값과 비교해 고친 칸만 저장한다.
  const [openedFields, setOpenedFields] = useState(() => fieldsFromItem(item));
  const [notice, setNotice] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // 이번에 연 수정 폼에서 저장을 눌렀는지. 저장 결과(state)는 폼을 닫아도 남으므로, 다시 연 폼에 지난 오류를 보이지 않는다.
  const [submittedInEdit, setSubmittedInEdit] = useState(false);
  const deleteMessageId = useId();
  const [pendingMove, setPendingMove] = useState<FormData | null>(null);
  const [isDeleting, startDelete] = useTransition();
  const cancelDeleteRef = useRef<HTMLButtonElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const titleInputId = `event-edit-${item.id}`;
  const [state, saveAction, isSaving] = useActionState<CreateEventState, FormData>(
    async (previous, data) => {
      try {
        let result: CreateEventState;
        if (studentOwner) {
          const moved = await moveCalendarEvent(item.id, String(data.get("startTime") ?? ""),
            String(data.get("endTime") ?? "") || null, studentOwner.id);
          if (!moved.ok) return { error: moved.error };
          result = { event: moved.event };
        } else {
          result = await updateCalendarEventDetails(previous, data);
        }
        if (result.event) {
          const updated = createCalendarEventUnifiedItem({
            ...result.event,
            startTime: new Date(result.event.startTime),
            endTime: result.event.endTime ? new Date(result.event.endTime) : null,
          }, { id: item.space.studentId, email: item.space.label, displayName: item.space.label });
          setMode("view");
          setNotice("일정을 저장했습니다.");
          onUpdated(updated);
        }
        return result;
      } catch {
        return { error: "저장 결과를 확인하지 못했습니다. 일정을 확인한 뒤 다시 시도해 주세요." };
      }
    },
    {},
  );
  const busy = isSaving || isDeleting;
  const formError = mode === "edit" && submittedInEdit && !isSaving ? state.error : undefined;

  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);

  useEffect(() => () => onBusyChange?.(false), [onBusyChange]);

  useEffect(() => {
    onEditingChange?.(mode === "edit");
    return () => onEditingChange?.(false);
  }, [mode, onEditingChange]);

  const firstInputId = `${titleInputId}-${studentOwner ? "start" : "title"}`;
  // 삭제 확인은 되돌릴 수 없는 행동이므로 취소에 먼저 초점을 둔다.
  useEffect(() => {
    if (mode === "confirm-delete") cancelDeleteRef.current?.focus();
    if (mode === "edit") document.getElementById(firstInputId)?.focus();
  }, [mode, firstInputId]);

  const startEdit = () => {
    const opened = fieldsFromItem(item);
    setFields(opened);
    setOpenedFields(opened);
    setNotice(null);
    setDeleteError(null);
    setSubmittedInEdit(false);
    setMode("edit");
  };

  const finishEdit = () => {
    setMode("view");
    requestAnimationFrame(() => editButtonRef.current?.focus());
  };

  const confirmDelete = () => {
    setDeleteError(null);
    startDelete(async () => {
      try {
        await deleteCalendarEvent(item.id, studentOwner?.id);
        onDeleted(item);
      } catch {
        setDeleteError("일정을 삭제하지 못했습니다. 다시 시도해 주세요.");
      }
    });
  };

  if (mode === "edit") {
    return (
      <form action={saveAction} onSubmit={(event) => {
        setSubmittedInEdit(true);
        if (!studentOwner) return;
        if (fields.startTime === openedFields.startTime && fields.endTime === openedFields.endTime) {
          event.preventDefault();
          finishEdit();
        } else if (item.metadata.groupCopy) {
          event.preventDefault();
          setPendingMove(new FormData(event.currentTarget));
        }
      }} className="flex flex-col gap-4 bg-panel p-3.5" aria-busy={isSaving} aria-label={studentOwner ? "일정 시간 변경" : "일정 수정"}>
        {studentOwner && pendingMove ? (
          <GroupCopyMoveDialog open studentName={studentOwner.name} onCancel={() => setPendingMove(null)}
            onConfirm={() => {
              setPendingMove(null);
              startTransition(() => saveAction(pendingMove));
            }} />
        ) : null}
        <input type="hidden" name="eventId" value={item.id} />
        {studentOwner ? null : CALENDAR_EVENT_EDIT_FIELDS.map((field) => (
          <input key={field} type="hidden" name={openedCalendarEventFieldName(field)} value={openedFields[field]} />
        ))}
        {formError ? (
          <p id={`${titleInputId}-error`} role="alert" className="rounded-touch bg-destructive-muted px-3.5 py-2 text-ui text-destructive">
            {formError}
          </p>
        ) : null}
        <CalendarEventFields
          idPrefix={titleInputId}
          timeOnly={Boolean(studentOwner)}
          values={fields}
          onChange={setFields}
          disabled={isSaving}
          errorId={formError ? `${titleInputId}-error` : undefined}
        />
        <div className="flex justify-end gap-1.5">
          <Button type="button" variant="ghost" className="h-11 rounded-touch md:h-[30px] md:rounded-md md:text-xs" onClick={finishEdit} disabled={isSaving}>
            취소
          </Button>
          <Button type="submit" className="h-11 rounded-touch px-4 md:h-[30px] md:rounded-md md:px-3 md:text-xs" disabled={isSaving}>
            {isSaving ? "저장 중..." : "저장"}
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-3 pt-1">
      {notice ? <p role="status" className="text-ui text-success">{notice}</p> : null}
      {mode === "confirm-delete" ? (
        <div role="group" aria-labelledby={deleteMessageId} className="flex flex-col gap-2.5 rounded-touch bg-destructive-muted px-3.5 py-3">
          <p id={deleteMessageId} className="text-ui text-destructive">
            {studentOwner
              ? `${studentOwner.name}의 이 일정을 삭제할까요? 연결된 캘린더에서도 지워지고 복구할 수 없습니다.`
              : "이 일정을 삭제할까요? 삭제한 일정은 복구할 수 없습니다."}
          </p>
          {deleteError ? <p role="alert" className="text-ui font-medium text-destructive">{deleteError}</p> : null}
          <div className="flex justify-end gap-1.5">
            <Button ref={cancelDeleteRef} type="button" variant="outline" className="h-11 rounded-touch md:h-[30px] md:rounded-md md:px-2.5 md:text-xs" onClick={() => setMode("view")} disabled={isDeleting}>
              취소
            </Button>
            <Button type="button" variant="destructive-solid" className="h-11 rounded-touch md:h-[30px] md:rounded-md md:px-3 md:text-xs" onClick={confirmDelete} disabled={isDeleting}>
              {isDeleting ? "삭제 중..." : "삭제"}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button ref={editButtonRef} type="button" variant="outline" className="h-11 rounded-touch px-3 md:h-8 md:rounded-md" onClick={startEdit}>
            {studentOwner ? "일정 시간 변경" : "일정 수정"}
          </Button>
          <Button
            type="button"
            variant="destructive"
            className="h-11 rounded-touch px-3 md:h-8 md:rounded-md"
            onClick={() => { setNotice(null); setDeleteError(null); setMode("confirm-delete"); }}
          >
            일정 삭제
          </Button>
        </div>
      )}
    </div>
  );
}
