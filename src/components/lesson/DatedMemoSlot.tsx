"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { RichTextContent } from "@/components/editor/RichTextContent";
import { Button } from "@/components/ui/button";
import { KEY_CLASS } from "@/components/ui/plate";
import {
  getInstructorMemo,
  getNoteMemoHead,
  mergeLegacyNoteMemoAction,
  type InstructorMemoScope,
  type InstructorMemoSnapshot,
  type NoteMemoContext,
  type SaveInstructorMemoState,
} from "@/lib/actions/instructorMemos";
import { useBusyNavigationGuard } from "@/lib/hooks/useBusyNavigationGuard";
import { isRichTextEmpty } from "@/lib/rich-text";
import { cn } from "@/lib/utils";
import { savedNoteMemoDate, validNoteMemoDate } from "@/lib/note-memo-date";
import { InstructorMemoEditor, type MemoEditorActivity, type MemoEditorControl } from "./InstructorMemoEditor";
import { memoScopeKey } from "./MemoEditorOwner";
import { formatMemoDate } from "./memo-date";

export type NoteMemoDateState = { candidate: string; version: number };
export type NoteMemoHead = { date: string; createdAt: Date; version: number; groupId: string | null };
export type MemoMember = { studentId: string; name: string };

export type NoteMemoConfig = {
  groupId: string | null;
  members: MemoMember[];
  initialHead?: NoteMemoHead;
  defaultDate?: string;
  dateState?: NoteMemoDateState;
  legacyMemo: InstructorMemoSnapshot | null;
};

type Selection = { studentId: string; kind: "date" | "student"; date: string | null };

export function DatedMemoSlot({
  config, noteId, anchorStudentId, actorId, visible, reveal, onFailureChange, beforeRevealPeer, onDateTargetChange, focusPeerDate,
}: {
  config: NoteMemoConfig;
  noteId: string | null;
  anchorStudentId: string;
  actorId: string;
  visible: boolean;
  reveal: () => void;
  beforeRevealPeer?: () => void;
  onDateTargetChange?: (target: { studentId: string; date: string } | null) => void;
  focusPeerDate?: (studentId: string, date: string) => boolean;
  /** 접힌 수업 도구 머리줄에 실패 상태만 알린다(비밀 메모 내용은 넘기지 않는다). */
  onFailureChange?: (failed: boolean) => void;
}) {
  const { groupId, members, dateState } = config;
  const [head, setHead] = useState(config.initialHead ?? null);
  const [checkedNoteId, setCheckedNoteId] = useState<string | null>(null);
  const [headError, setHeadError] = useState(false);
  const [memberId, setMemberId] = useState(anchorStudentId);
  const [kind, setKind] = useState<Selection["kind"]>("date");
  const [keptDate, setKeptDate] = useState<string | null>(null);
  const [previousDate, setPreviousDate] = useState<string | null>(null);
  const [choiceRequired, setChoiceRequired] = useState(false);
  const [switchError, setSwitchError] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [activity, setActivity] = useState<MemoEditorActivity>("idle");
  const onFailureChangeRef = useRef(onFailureChange);
  useEffect(() => {
    onFailureChangeRef.current = onFailureChange;
  }, [onFailureChange]);
  useEffect(() => {
    onFailureChangeRef.current?.(activity === "error" || activity === "conflict");
  }, [activity]);
  useEffect(() => () => {
    onFailureChangeRef.current?.(false);
  }, []);
  const blocked = activity !== "idle";
  const [merging, setMerging] = useState(false);
  const [editorReady, setEditorReady] = useState(false);
  const operationRef = useRef(false);
  useBusyNavigationGuard(merging || switching);
  const [confirmGroupMerge, setConfirmGroupMerge] = useState<string | null>(null);
  const [mergeResult, setMergeResult] = useState<{ key: string; message: string } | null>(null);
  const headRequest = useRef(0);
  const everOpened = useRef(visible);
  const memo = useRef<MemoEditorControl | null>(null);

  const refreshHead = useCallback(async () => {
    if (!noteId) return;
    const request = ++headRequest.current;
    try {
      const next = await getNoteMemoHead(noteId);
      if (request !== headRequest.current) return;
      if (!next || next.groupId !== groupId) {
        setHeadError(true);
        return;
      }
      setCheckedNoteId(noteId);
      setHeadError(false);
      setHead((current) => !current || current.version <= next.version ? next : current);
    } catch {
      if (request === headRequest.current) setHeadError(true);
    }
  }, [groupId, noteId]);

  // A room peer can publish a new head; a calendar edit can also happen outside the room.
  useEffect(() => {
    if (!visible && !everOpened.current) return;
    everOpened.current = true;
    const task = window.setTimeout(() => void refreshHead(), 0);
    return () => window.clearTimeout(task);
  }, [refreshHead, dateState?.version, visible]);
  useEffect(() => {
    const onFocus = () => { if (everOpened.current) void refreshHead(); };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refreshHead]);

  const candidate = dateState?.candidate;
  const currentDate = noteId ? head?.date ?? config.defaultDate ?? null
    : candidate === undefined ? config.defaultDate ?? null : validNoteMemoDate(candidate);
  const expectedDate = candidate === undefined ? currentDate
    : validNoteMemoDate(candidate) ?? (head ? savedNoteMemoDate(null, head.createdAt) : null);
  const waitingForHead = !!noteId && (headError || !head ||
    (dateState !== undefined && dateState.version > head.version));
  const candidateChanged = !!noteId && currentDate !== expectedDate && (!head || (dateState?.version ?? 0) >= head.version);
  const [settledDate, setSettledDate] = useState(currentDate);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettledDate(currentDate), 300);
    return () => window.clearTimeout(timer);
  }, [currentDate]);
  const member = members.find((entry) => entry.studentId === memberId) ?? members[0];
  const selectedId = member?.studentId ?? null;
  const selectedDate = keptDate ?? settledDate;
  const [active, setActive] = useState<Selection | null>(() => selectedId ? { studentId: selectedId, kind, date: selectedDate } : null);
  const dateChanged = active?.kind === "date" && active.date !== selectedDate;
  const moved = active?.studentId !== selectedId || active?.kind !== kind || dateChanged;
  const independent = active?.kind === "date" && active.date !== null && active.date === keptDate;

  useEffect(() => {
    if (!moved || blocked || merging || switching || (kind === "date" && (waitingForHead || (candidateChanged && !independent) || choiceRequired))) return;
    const task = window.setTimeout(() => {
      const status = memo.current?.flush();
      if (!selectedId) {
        setActive(null);
        return;
      }
      if (status?.blocked) return;
      if (active?.studentId === selectedId && dateChanged && status?.dirty) {
        setChoiceRequired(true);
        return;
      }
      if (dateChanged && active?.date) setPreviousDate(active.date);
      setActive({ studentId: selectedId, kind, date: selectedDate });
    }, 0);
    return () => window.clearTimeout(task);
  }, [active, blocked, candidateChanged, choiceRequired, dateChanged, independent, kind, merging, moved, selectedDate, selectedId, switching, waitingForHead]);

  // While the note is saving a different date, put the latest keystroke in its original draft.
  useLayoutEffect(() => {
    if (candidateChanged || waitingForHead) memo.current?.flush();
  }, [candidateChanged, waitingForHead]);

  const context = useMemo<NoteMemoContext>(() => noteId
    ? { noteId, groupId }
    : { newNoteStudentId: anchorStudentId, groupId }, [anchorStudentId, groupId, noteId]);
  const activeMember = members.find((entry) => entry.studentId === active?.studentId);
  const scope = useMemo<InstructorMemoScope | null>(() => {
    if (!active) return null;
    if (active.kind === "student") return { kind: "student", studentId: active.studentId, noteContext: context };
    if (!active.date) return null;
    return {
      kind: "date", studentId: active.studentId, date: active.date,
      noteContext: independent ? undefined : context,
    };
  }, [active, context, independent]);

  useLayoutEffect(() => {
    onDateTargetChange?.(scope?.kind === "date" ? scope : null);
    return () => onDateTargetChange?.(null);
  }, [onDateTargetChange, scope]);

  const datePending = waitingForHead || candidateChanged || currentDate !== settledDate;
  const paused = active?.kind === "date" && !independent && (datePending || dateChanged || choiceRequired);
  const transitionBusy = switching || merging;

  const transitionMemo = async (commit: () => void, preserveDraft = false) => {
    if (operationRef.current) return;
    const editor = memo.current;
    const status = editor?.flush();
    if (status?.blocked) {
      setSwitchError(true);
      return;
    }
    setSwitchError(false);
    if (status?.dirty && editor && !preserveDraft) {
      operationRef.current = true;
      setSwitching(true);
      try {
        if (!await editor.save() || editor.flush().dirty) {
          setSwitchError(true);
          return;
        }
      } finally {
        setSwitching(false);
        operationRef.current = false;
      }
    }
    commit();
  };

  const switchSelection = (nextId: string, nextKind: Selection["kind"]) => {
    if (transitionBusy || (nextKind === "date" && (paused || (!independent && datePending)))) return;
    // During an unconfirmed date move, an explicit switch to the student memo leaves the old date draft in place.
    const date = nextId === memberId ? selectedDate : settledDate;
    if (nextKind === "date" && date && focusPeerDate?.(nextId, date)) return;
    void transitionMemo(() => {
      if (nextId !== memberId) setKeptDate(null);
      setChoiceRequired(false);
      setMemberId(nextId);
      setKind(nextKind);
      setActive({ studentId: nextId, kind: nextKind, date: nextId === memberId ? selectedDate : settledDate });
    }, paused && nextKind === "student");
  };

  const changeViewedDate = (date: string | null) => {
    if (transitionBusy || paused || datePending) return;
    void transitionMemo(() => setKeptDate(date));
  };

  const mergeKey = scope?.kind === "date" ? memoScopeKey(scope) : null;
  const mergeLegacy = async () => {
    const editor = memo.current;
    if (!noteId || scope?.kind !== "date" || !mergeKey || independent || paused || operationRef.current) return;
    if (!editor || !editorReady) {
      setMergeResult({ key: mergeKey, message: "날짜 메모를 열어 편집할 수 있게 된 뒤 다시 눌러 주세요." });
      return;
    }
    const status = editor.flush();
    if (status.blocked || status.dirty) {
      setMergeResult({ key: mergeKey, message: "현재 메모를 저장한 뒤 다시 눌러 주세요." });
      return;
    }
    operationRef.current = true;
    setMerging(true);
    const result: SaveInstructorMemoState = await mergeLegacyNoteMemoAction({
      noteId, groupId, studentId: scope.studentId, date: scope.date, baseVersion: editor.snapshot().version,
    }).catch(() => ({ ok: false, error: "이전 노트 메모를 합치지 못했습니다." }));
    if (result.ok) editor.apply(result.memo, true);
    else if (result.conflict) editor.apply(result.conflict);
    setMergeResult({ key: mergeKey, message: result.ok ? "합쳐짐" : result.error });
    setConfirmGroupMerge(null);
    setMerging(false);
    operationRef.current = false;
  };

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {groupId && members.length ? (
        <label className="flex min-w-0 flex-col gap-1 text-ui">
          학생
          <select value={selectedId ?? ""} className={cn(KEY_CLASS, "h-9 px-2.5 text-ui touch:min-h-11 touch:text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50")}
            disabled={transitionBusy || (kind === "date" && (paused || datePending))}
            onChange={(event) => { void switchSelection(event.target.value, kind); }}>
            {members.map((entry) => <option key={entry.studentId} value={entry.studentId}>{entry.name}</option>)}
          </select>
        </label>
      ) : null}
      {member ? (
        <>
          <div className="flex flex-wrap items-center gap-1.5" aria-label="메모 범위">
            {(["date", "student"] as const).map((value) => (
              <Button key={value} type="button" size="sm"
                variant={active?.kind === value ? "default" : "ghost"}
                aria-pressed={active?.kind === value}
                disabled={transitionBusy || (value === "date" && (paused || (!independent && datePending)))}
                onClick={() => void switchSelection(member.studentId, value)}>
                {value === "date" ? "날짜별" : "학생 전체"}
              </Button>
            ))}
          </div>
          {activeMember ? (
            <p className="break-words text-sm font-medium">
              {activeMember.name} · {active?.kind === "student" ? "학생 전체" : active?.date ? formatMemoDate(active.date) : "날짜 선택"} · 나만 보기
            </p>
          ) : null}
          {!noteId && kind === "date" && active?.date ? <p className="text-ui text-muted-foreground">노트를 만들지 않아도 남습니다.</p> : null}
          <div aria-live="polite" className="empty:hidden">
            {headError ? (
              <div className="text-ui">
                노트 날짜를 확인할 수 없습니다.
                <Button type="button" size="sm" variant="ghost" onClick={() => void refreshHead()}>다시 확인</Button>
              </div>
            ) : active?.kind === "date" && !independent && (candidateChanged || waitingForHead) ? (
              <p className="text-ui text-muted-foreground">노트 날짜가 저장되면 메모 날짜를 확인합니다.</p>
            ) : null}
            {switchError ? <p className="text-ui text-muted-foreground">현재 메모의 저장을 마친 뒤 다시 선택해 주세요.</p> : null}
          </div>
          {!choiceRequired && !independent && active?.kind === "date" && active.date && checkedNoteId === noteId &&
              ((activity === "error" && dateChanged) || datePending) ? (
            <Button type="button" size="sm" variant="ghost" className="self-start" disabled={transitionBusy || activity === "saving" || activity === "conflict"} onClick={() => {
              memo.current?.flush();
              setKeptDate(active.date);
              setChoiceRequired(false);
            }}>기존 날짜에서 계속</Button>
          ) : null}
          {choiceRequired && active?.date ? (
            <div className="flex flex-col gap-2 bg-row p-3 text-ui">
              <p>{formatMemoDate(active.date)} 메모 입력을 이 기기에 보관했습니다.</p>
              <div className="flex flex-wrap gap-1.5">
                <Button type="button" size="sm" disabled={transitionBusy || activity === "saving" || activity === "conflict"} onClick={() => {
                  memo.current?.flush();
                  setKeptDate(active.date);
                  setChoiceRequired(false);
                }}>기존 날짜 계속</Button>
                <Button type="button" size="sm" variant="ghost" disabled={datePending || transitionBusy || blocked} onClick={() => {
                  memo.current?.flush();
                  setPreviousDate(active.date);
                  setKeptDate(null);
                  setChoiceRequired(false);
                  setActive({ studentId: member.studentId, kind, date: currentDate });
                }}>새 날짜 열기</Button>
              </div>
            </div>
          ) : keptDate ? (
            <div className="flex flex-wrap items-center gap-2 text-ui">
              <span>이전 날짜의 날짜별 메모를 편집 중입니다.</span>
              <Button type="button" size="sm" variant="ghost" disabled={paused || datePending || transitionBusy}
                onClick={() => changeViewedDate(null)}>노트 날짜 열기</Button>
            </div>
          ) : previousDate && previousDate !== currentDate && kind === "date" ? (
            <Button type="button" size="sm" variant="ghost" className="self-start" disabled={paused || datePending || transitionBusy}
              onClick={() => changeViewedDate(previousDate)}>이전 날짜 보기</Button>
          ) : null}
          {scope && activeMember ? (
            <LoadedMemoEditor key={memoScopeKey(scope)} scope={scope} actorId={actorId}
              label={`${activeMember.name} ${active?.kind === "date" ? `${active.date} 날짜별` : "학생 전체"} 메모`}
              visible={visible} paused={paused || transitionBusy}
              loadAllowed={!noteId || scope.kind !== "date" || independent || checkedNoteId === noteId}
              controlRef={memo} reveal={reveal} beforeRevealPeer={beforeRevealPeer} onActivity={setActivity} onReady={setEditorReady} />
          ) : <p className="text-ui text-muted-foreground">노트 날짜를 선택하면 메모를 쓸 수 있습니다.</p>}
        </>
      ) : (
        <p className="text-ui text-muted-foreground">메모를 작성할 수강 중인 학생이 없습니다.</p>
      )}
      {config.legacyMemo?.memoId && !isRichTextEmpty(config.legacyMemo.contentHtml) ? (
        <details className="bg-row p-3">
          <summary className="cursor-pointer text-ui font-medium">이전 노트 메모</summary>
          <RichTextContent html={config.legacyMemo.contentHtml} className="mt-2 text-sm" />
          {mergeKey && !independent ? (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {groupId && confirmGroupMerge === mergeKey ? (
                <>
                  <Button type="button" size="sm" variant="outline" pending={merging} disabled={paused || switching || !editorReady}
                    onClick={() => void mergeLegacy()}>{activeMember?.name} 날짜 메모에 추가</Button>
                  <Button type="button" size="sm" variant="ghost" disabled={merging} onClick={() => setConfirmGroupMerge(null)}>취소</Button>
                </>
              ) : (
                <Button type="button" size="sm" variant="outline" pending={merging} disabled={paused || switching || !editorReady}
                  onClick={() => groupId ? setConfirmGroupMerge(mergeKey) : void mergeLegacy()}>날짜 메모로 합치기</Button>
              )}
              {!editorReady ? <span className="text-ui text-muted-foreground">날짜 메모 편집이 준비되면 합칠 수 있습니다.</span> : null}
              {mergeResult?.key === mergeKey ? <span role="status" className="text-ui">{mergeResult.message}</span> : null}
            </div>
          ) : null}
        </details>
      ) : null}
    </div>
  );
}

function LoadedMemoEditor({ scope, actorId, label, visible, paused, loadAllowed, controlRef, reveal, onActivity, onReady, beforeRevealPeer }: {
  scope: InstructorMemoScope;
  actorId: string;
  label: string;
  visible: boolean;
  paused: boolean;
  loadAllowed: boolean;
  controlRef: RefObject<MemoEditorControl | null>;
  reveal: () => void;
  beforeRevealPeer?: () => void;
  onActivity: (activity: MemoEditorActivity) => void;
  onReady: (ready: boolean) => void;
}) {
  const [initial, setInitial] = useState<InstructorMemoSnapshot | null>();
  const loaded = initial != null;
  useEffect(() => {
    if (!visible || paused || !loadAllowed || loaded || initial === null) return;
    let current = true;
    void getInstructorMemo(scope).then(
      (value) => { if (current) setInitial(value); },
      () => { if (current) setInitial(null); },
    );
    return () => { current = false; };
  }, [scope, visible, paused, loadAllowed, loaded, initial]);
  if (!initial && !visible) return null;
  if (initial === undefined) return <p role="status" className="text-ui text-muted-foreground">메모를 불러오는 중…</p>;
  if (initial === null) return (
    <div className="text-ui">
      메모 대상을 확인할 수 없습니다.
      <Button type="button" variant="ghost" size="sm" onClick={() => setInitial(undefined)}>다시 확인</Button>
    </div>
  );
  return <InstructorMemoEditor scope={scope} initial={initial} actorId={actorId} label={label}
    placeholder={scope.kind === "student" ? "성향, 장기 과제, 주의할 점처럼 계속 볼 메모" : "진도와 다음 수업에 참고할 메모"}
    visible={visible} paused={paused} controlRef={controlRef} reveal={reveal} beforeRevealPeer={beforeRevealPeer} onActivity={onActivity} onReady={onReady} />;
}
