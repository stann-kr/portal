"use client";

import { useActionState, useEffect, useId, useRef, useState, useTransition, type FormEvent } from "react";
import { useTabRefresh } from "@/components/app-shell/tabs/tab-location";
import { Button } from "@/components/ui/button";
import {
  listRemoteCalendars,
  saveCalendarMapping,
  type CalendarSyncFormState,
  type RemoteCalendarOption,
} from "@/lib/actions/calendarSync";
import { cn } from "@/lib/utils";
import { FeedbackMessages, feedbackErrorId } from "./FeedbackMessages";
import { ACTION_BUTTON_CLASS, CALENDAR_SYNC_MESSAGES, FIELD_LABEL_CLASS, SELECT_CLASS } from "./calendar-sync-ui";
import { ERROR_MARK_CLASS } from "@/components/ui/error-text";

type CalendarList =
  | { phase: "idle" }
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; calendars: RemoteCalendarOption[] };

const READ_ONLY_SUFFIX = " (읽기 전용이라 선택할 수 없음)";

/**
 * 연결 계정의 원격 캘린더 하나를 정해진 대상(학생 한 명 또는 레슨 그룹 하나)에 잇는다(IA-01: 학생 상세 개요 "캘린더" 구역과
 * 그룹 관리 창이 대상을 고정해 연다. 대상 검증은 saveCalendarMapping이 그대로 한다).
 * 캘린더 목록은 관리자가 요청할 때만 불러온다.
 * 입력값은 컴포넌트 state가 가지고, 제출은 form 자동 초기화 없이 action만 부르므로 오류 뒤에도 고른 값이 남는다.
 */
export function MappingForm({
  connectionId,
  target,
  onSaved,
  onCancel,
}: {
  connectionId: string;
  /** 고정 대상: `student:<id>` 또는 `group:<id>`. */
  target: string;
  /** 저장(첫 동기화 결과 포함) 뒤 알릴 한 줄. */
  onSaved?: (message: string) => void;
  onCancel?: () => void;
}) {
  const refresh = useTabRefresh();
  const baseId = useId();
  const headingId = `${baseId}-heading`;
  const calendarFieldId = `${baseId}-calendar`;
  const calendarHelpId = `${baseId}-calendar-help`;
  const resultId = `${baseId}-result`;

  const [remoteCalendarId, setRemoteCalendarId] = useState("");
  const [list, setList] = useState<CalendarList>({ phase: "idle" });
  const loadButtonRef = useRef<HTMLButtonElement>(null);
  // 연 버튼은 폼으로 바뀌어 사라지므로 첫 조작(목록 불러오기)으로 초점을 옮긴다. Esc는 폼을 닫는다.
  useEffect(() => {
    loadButtonRef.current?.focus();
  }, []);
  const [, startSubmit] = useTransition();
  const [state, formAction, pending] = useActionState<CalendarSyncFormState, FormData>(
    async (previous, data) => {
      try {
        const result = await saveCalendarMapping(previous, data);
        if (result.success) {
          setRemoteCalendarId("");
          onSaved?.(result.success);
          refresh();
        }
        return result;
      } catch {
        return { error: CALENDAR_SYNC_MESSAGES.unexpected };
      }
    },
    {},
  );

  async function loadCalendars() {
    setList({ phase: "loading" });
    try {
      const result = await listRemoteCalendars(connectionId);
      if ("error" in result) {
        setList({ phase: "error", message: result.error });
        return;
      }
      setList({ phase: "ready", calendars: result.calendars });
      // 다시 불러온 목록에 없거나 읽기 전용이 된 캘린더는 선택에서 뺀다.
      setRemoteCalendarId((current) =>
        result.calendars.some((calendar) => calendar.id === current && !calendar.readOnly) ? current : "",
      );
    } catch {
      setList({ phase: "error", message: "캘린더 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요." });
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    // form action 대신 직접 dispatch해 React의 제출 뒤 form 초기화를 피한다.
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startSubmit(() => formAction(data));
  }

  const groupSelected = target.startsWith("group:");

  const writableCount = list.phase === "ready" ? list.calendars.filter((calendar) => !calendar.readOnly).length : 0;
  const hasReadOnly = list.phase === "ready" && list.calendars.some((calendar) => calendar.readOnly);
  const canSubmit = list.phase === "ready" && Boolean(remoteCalendarId) && !pending;
  const calendarHelp =
    list.phase === "idle"
      ? "이 계정의 캘린더 목록을 불러온 뒤 고를 수 있습니다."
      : list.phase === "loading"
        ? "캘린더 목록을 불러오는 중입니다."
        : list.phase === "error"
          ? list.message
          : writableCount === 0
            ? "쓰기 권한이 있는 캘린더가 없습니다. 원격 캘린더에서 편집 권한을 준 뒤 다시 불러와 주세요."
            : hasReadOnly
              ? "읽기 전용 캘린더는 포탈 일정을 쓸 수 없어 고를 수 없습니다."
              : groupSelected
                ? "멤버 모두 같은 시각인 그룹레슨을 일정 하나로 올리고, 이 캘린더에서 새로 만든 일정은 멤버 모두의 포탈 일정으로 가져옵니다. 그룹레슨은 이제 이 계정의 멤버 개인 캘린더에는 올라가지 않습니다(다른 계정의 개인 캘린더에는 그대로 올라갑니다)."
                : "고른 캘린더와 이 학생의 포탈 레슨·일정을 양쪽으로 맞춥니다.";

  return (
    <form
      onSubmit={submit}
      aria-labelledby={headingId}
      className="flex flex-col gap-3 bg-background p-3.5"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !pending && onCancel) {
          event.stopPropagation();
          onCancel();
        }
      }}
    >
      <h4 id={headingId} className="label-ko text-muted-foreground">{groupSelected ? "그룹 캘린더 연결" : "캘린더 연결"}</h4>
      <input type="hidden" name="connectionId" value={connectionId} />
      <input type="hidden" name="target" value={target} />
      <div className="flex min-w-0 flex-col gap-3 md:flex-row md:items-end">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <label htmlFor={calendarFieldId} className={FIELD_LABEL_CLASS}>원격 캘린더</label>
          <select
            id={calendarFieldId}
            name="remoteCalendarId"
            required
            disabled={pending || list.phase !== "ready" || writableCount === 0}
            value={remoteCalendarId}
            onChange={(event) => setRemoteCalendarId(event.target.value)}
            aria-describedby={`${calendarHelpId}${state.error ? ` ${feedbackErrorId(resultId)}` : ""}`}
            aria-invalid={list.phase === "error" ? true : undefined}
            className={SELECT_CLASS}
          >
            <option value="">{list.phase === "ready" ? "캘린더 선택" : "목록을 먼저 불러오세요"}</option>
            {list.phase === "ready"
              ? list.calendars.map((calendar) => (
                  <option key={calendar.id} value={calendar.id} disabled={calendar.readOnly}>
                    {calendar.readOnly ? `${calendar.name}${READ_ONLY_SUFFIX}` : calendar.name}
                  </option>
                ))
              : null}
          </select>
        </div>
        <Button
          ref={loadButtonRef}
          type="button"
          variant="outline"
          pending={list.phase === "loading"}
          disabled={pending || list.phase === "loading"}
          onClick={() => void loadCalendars()}
          className={cn(ACTION_BUTTON_CLASS, "w-full md:w-auto")}
        >
          {list.phase === "loading" ? "불러오는 중" : list.phase === "idle" ? "캘린더 목록 불러오기" : "목록 다시 불러오기"}
        </Button>
      </div>
      <p
        id={calendarHelpId}
        aria-live="polite"
        className={cn("text-ui md:text-xs", list.phase === "error" ? ERROR_MARK_CLASS : "text-muted-foreground")}
      >
        {calendarHelp}
      </p>
      <div className="flex flex-col-reverse gap-2 md:flex-row md:items-center md:justify-end">
        {onCancel ? (
          <Button type="button" variant="ghost" disabled={pending} onClick={onCancel} className={cn(ACTION_BUTTON_CLASS, "w-full md:w-auto")}>
            취소
          </Button>
        ) : null}
        <Button type="submit" pending={pending} disabled={!canSubmit} className={cn(ACTION_BUTTON_CLASS, "w-full md:w-auto")}>
          {pending ? "저장하고 동기화 중" : "저장하고 동기화"}
        </Button>
      </div>
      <FeedbackMessages id={resultId} error={state.error} success={state.success} />
    </form>
  );
}
