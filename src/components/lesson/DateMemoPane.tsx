"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { KEY_CLASS } from "@/components/ui/plate";
import { getInstructorMemo, getRecentPaneMemoDates, type InstructorMemoScope, type InstructorMemoSnapshot, type NoteMemoContext } from "@/lib/actions/instructorMemos";
import { validNoteMemoDate } from "@/lib/note-memo-date";
import { cn } from "@/lib/utils";
import { InstructorMemoEditor } from "./InstructorMemoEditor";
import { formatMemoDate } from "./memo-date";
import type { MemoMember } from "./DatedMemoSlot";

export type DateMemoBinding = {
  owner: string;
  instance: object;
  anchor: string;
  context: NoteMemoContext;
  members: MemoMember[];
  date: string;
};

export type DateMemoTarget = { studentId: string | null; date: string };

function adjacentDate(date: string, delta: number) {
  const day = new Date(`${date}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + delta);
  const next = day.toISOString().slice(0, 10);
  return validNoteMemoDate(next) ? next : date;
}

export function DateMemoPane({ actorId, binding, target, attached, visible, onTarget, reveal }: {
  actorId: string;
  binding: DateMemoBinding;
  target: DateMemoTarget;
  attached: boolean;
  visible: boolean;
  onTarget: (target: DateMemoTarget) => void;
  reveal: () => void;
}) {
  const member = binding.members.find(({ studentId }) => studentId === target.studentId);
  const scope = useMemo<Extract<InstructorMemoScope, { kind: "date" }> | null>(() => member ? {
    kind: "date", studentId: member.studentId, date: target.date, paneNoteContext: binding.context,
  } : null, [binding.context, member, target.date]);
  return (
    <div className="grid min-w-0 gap-3">
      {binding.context.groupId ? (
        <label className="grid gap-1 text-ui">
          학생
          <select
            className={cn(KEY_CLASS, "min-h-11 min-w-0 px-2 text-ui touch:text-base")}
            value={member?.studentId ?? ""}
            onChange={(event) => onTarget({ ...target, studentId: event.currentTarget.value || null })}
          >
            <option value="" disabled>학생 선택</option>
            {binding.members.map((item) => <option key={item.studentId} value={item.studentId}>{item.name}</option>)}
          </select>
        </label>
      ) : null}
      {member ? <p className="break-words text-ui text-muted-foreground">{member.name} · 나만 보기</p> : null}
      <div className="flex flex-wrap items-center gap-2" aria-label="메모 날짜">
        <Button type="button" variant="ghost" size="icon" aria-label="전날" className="min-h-11 min-w-11"
          onClick={() => onTarget({ ...target, date: adjacentDate(target.date, -1) })}>
          <ChevronLeft aria-hidden="true" />
        </Button>
        <time dateTime={target.date} className="min-w-0 text-ui tabular-nums">{formatMemoDate(target.date)}</time>
        <Button type="button" variant="ghost" size="icon" aria-label="다음 날" className="min-h-11 min-w-11"
          onClick={() => onTarget({ ...target, date: adjacentDate(target.date, 1) })}>
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
      {member && scope ? (
        <MemoBody key={`${actorId}:${member.studentId}:${target.date}`} actorId={actorId} scope={scope}
          label={`${member.name} ${target.date} 날짜별 메모`} visible={visible} attached={attached} reveal={reveal}
          selectDate={(date) => onTarget({ ...target, date })} />
      ) : <p className="text-ui text-muted-foreground">날짜별 메모를 쓸 학생을 골라 주세요.</p>}
    </div>
  );
}

function MemoBody({ actorId, scope, label, attached, visible, reveal, selectDate }: {
  actorId: string;
  scope: Extract<InstructorMemoScope, { kind: "date" }>;
  label: string;
  attached: boolean;
  visible: boolean;
  reveal: () => void;
  selectDate: (date: string) => void;
}) {
  const [initial, setInitial] = useState<InstructorMemoSnapshot>();
  type Access = "checking" | "allowed" | "denied" | "error";
  const [verified, setVerified] = useState<{ scope: typeof scope; attached: boolean; access: Access }>({ scope, attached, access: "checking" });
  const [attempt, setAttempt] = useState(0);
  const sameRequest = verified.scope === scope && verified.attached === attached;
  const access = sameRequest ? verified.access : "checking";
  if (!sameRequest) setVerified({ scope, attached, access: "checking" });
  useEffect(() => {
    if (!attached) return;
    let active = true;
    let sequence = 0;
    const check = () => {
      const request = ++sequence;
      void getInstructorMemo(scope).then((value) => {
        if (!active || request !== sequence) return;
        if (value) setInitial(value);
        setVerified({ scope, attached, access: value ? "allowed" : "denied" });
      }, () => {
        if (active && request === sequence) setVerified({ scope, attached, access: "error" });
      });
    };
    check();
    window.addEventListener("focus", check);
    return () => {
      active = false;
      window.removeEventListener("focus", check);
    };
  }, [scope, attached, attempt]);
  return (
    <>
      {access === "error" || access === "denied" ? (
        <div className="flex flex-wrap items-center gap-2 text-ui" role="status">
          메모 대상을 확인할 수 없습니다.
          <Button type="button" size="sm" variant="outline" onClick={() => setAttempt((current) => current + 1)}>다시 확인</Button>
        </div>
      ) : null}
      {access === "allowed" ? <RecentMemoDates scope={scope} selectDate={selectDate} /> : null}
      {initial && access !== "denied" ? (
        <div hidden={access !== "allowed"} inert={access !== "allowed"}>
          <InstructorMemoEditor scope={scope} initial={initial} actorId={actorId} label={label}
            placeholder="진도와 다음 수업에 참고할 메모" minHeight="160px"
            visible={visible && access === "allowed"} background={!attached} insertEnabled={false} reveal={reveal} />
        </div>
      ) : null}
      {access === "checking" ? <p role="status" className="text-ui">메모를 불러오는 중…</p> : null}
    </>
  );
}

function RecentMemoDates({ scope, selectDate }: {
  scope: Extract<InstructorMemoScope, { kind: "date" }>;
  selectDate: (date: string) => void;
}) {
  const [dates, setDates] = useState<string[] | null>();
  const lastRequest = useRef(0);
  return (
    <details className="group bg-row p-2 text-ui" onToggle={(event) => {
      const request = ++lastRequest.current;
      if (!event.currentTarget.open) return;
      setDates(undefined);
      void getRecentPaneMemoDates(scope).then(
        (result) => { if (request === lastRequest.current) setDates(result); },
        () => { if (request === lastRequest.current) setDates(null); },
      );
    }}>
      <summary className="flex min-h-11 cursor-pointer items-center gap-1 px-2 font-medium">
        <ChevronRight className="size-4 group-open:rotate-90" aria-hidden="true" />
        최근 메모 날짜
      </summary>
      {dates?.length ? (
        <ul className="rows-alt">
          {dates.map((date) => (
            <li key={date}>
              <Button size="sm" variant="ghost" type="button" aria-pressed={date === scope.date} className="min-h-11"
                onClick={() => selectDate(date)}>{formatMemoDate(date)}</Button>
            </li>
          ))}
        </ul>
      ) : <p role="status" className="px-2 pb-1 text-muted-foreground">
        {dates === undefined ? "날짜를 불러오는 중…" : dates === null ? "최근 날짜를 확인하지 못했습니다." : "기록한 날짜가 없습니다."}
      </p>}
    </details>
  );
}
