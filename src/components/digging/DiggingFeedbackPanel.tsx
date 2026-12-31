/**
 * @file src/components/digging/DiggingFeedbackPanel.tsx
 * @description 디깅 피드백(캔버스 FlowGaps1123 ④).
 * - 관리자(학생 상세 디깅 탭): 학생이 디깅한 날마다 트랙·플레이리스트·아티스트·레이블 수와 피드백을 보이고, 그 자리에서 남기기·고치기·지우기.
 *   피드백 없는 날은 "확인"(확인함 표시)·"확인 취소"도 둔다.
 * - 학생(디깅 화면): Stann이 남긴 피드백을 날짜 최근 순으로 읽는다.
 * 날짜 줄은 `digging-day-YYYY-MM-DD` id를 가져 알림·관리자 디깅 화면이 그 자리로 바로 간다.
 * 피드백 쓰기는 긴 글 form이라 고치는 중인 내용을 이 기기에 남기고(local draft) 이탈을 막는다.
 */
"use client";

import { NotifyStudentsOption, useNotifyStudents } from "@/components/push/NotifyStudentsOption";
import { DIGGING_DAY_ACTION, DIGGING_DAY_HEAD, DIGGING_DAY_ROW, DiggingDays } from "@/components/admin/StudentTabLayout";

import { useMobileDiggingList } from "./MobileDiggingList";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useTabLocation, useTabRefresh } from "@/components/app-shell/tabs/tab-location";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmPanel, useConfirmAction } from "@/components/ui/confirm-action";
import { SectionHeader } from "@/components/ui/section-header";
import { DraftStatus } from "@/components/editor/DraftStatus";
import { DiggingAckButton } from "@/components/digging/DiggingAckButton";
import {
  deleteDiggingFeedback,
  saveDiggingFeedback,
  type DiggingDay,
  type DiggingFeedback,
} from "@/lib/actions/digging-feedback";
import { DIGGING_FEEDBACK_MAX_LENGTH } from "@/lib/digging-contract";
import { createDocumentDraftKey } from "@/lib/form-draft";
import { useBusyNavigationGuard } from "@/lib/hooks/useBusyNavigationGuard";
import { useFormDraft } from "@/lib/hooks/useFormDraft";
import { useUnsavedUnloadGuard } from "@/lib/hooks/useUnsavedUnloadGuard";
import { formatDiggingDay } from "@/lib/digging-day";
import { formatKstMonthDayTime } from "@/lib/kst-format";
import { diggingFeedbackAnchorId } from "@/lib/student-space-routes";
import { FIELD_SURFACE_CLASS } from "@/components/ui/input";
import { TruncatedNote } from "@/components/ui/truncated-note";
import { cn } from "@/lib/utils";

const TEXTAREA_CLASS = cn(FIELD_SURFACE_CLASS, "w-full resize-y rounded-touch px-3 py-2.5 text-base md:rounded-md md:py-2 md:text-body");

function dayCounts(day: Pick<DiggingDay, "trackCount" | "playlistCount" | "nameCount">): string {
  const parts = [
    day.trackCount > 0 ? `트랙 ${day.trackCount}` : null,
    day.playlistCount > 0 ? `플레이리스트 ${day.playlistCount}` : null,
    day.nameCount > 0 ? `아티스트·레이블 ${day.nameCount}` : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : "디깅 기록 없음";
}

function FeedbackBody({ feedback, plain = false }: { feedback: DiggingFeedback; /** 학생 목록처럼 줄 자체가 피드백이면 상자를 겹치지 않는다. */ plain?: boolean }) {
  const edited = new Date(feedback.updatedAt).getTime() !== new Date(feedback.createdAt).getTime();
  return (
    <div className={cn("flex flex-col gap-1.5", !plain && "bg-panel px-3.5 py-3")}>
      <p className="label-ko text-muted-foreground">
        Stann의 피드백 · <span className="font-mono">{formatKstMonthDayTime(new Date(feedback.createdAt))}</span>
        {edited ? <> · 수정됨 <span className="font-mono">{formatKstMonthDayTime(new Date(feedback.updatedAt))}</span></> : null}
      </p>
      <p className="whitespace-pre-wrap break-words text-body text-foreground">{feedback.body}</p>
    </div>
  );
}

/**
 * 다른 화면(관리자 디깅·알림·홈 "오늘 할 것")에서 날짜 자리(`#digging-day-날짜`)로 왔으면 그 줄을 보이게 한다.
 * 브라우저의 자체 hash 이동은 목록이 그려지기 전에 끝나 맨 위에 머무르므로 화면이 붙은 뒤 한 번 더 옮긴다.
 */
function useScrollToHashOnMount<T extends HTMLElement>(rows: { dugOn: string }[]) {
  const root = useRef<T>(null);
  const tab = useTabLocation();
  const scoped = Boolean(tab);
  const [hash, setHash] = useState("");
  useEffect(() => {
    if (scoped) return;
    const sync = () => setHash(window.location.hash.slice(1));
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [scoped]);
  const anchor = tab ? tab.href.split("#")[1] : hash;
  const targetIndex = rows.findIndex((row) => diggingFeedbackAnchorId(row.dugOn) === anchor);
  const { limit, more } = useMobileDiggingList(rows.length, "feedback", targetIndex + 1);
  useEffect(() => {
    // 작업 탭에서는 호스트가 자기 본문의 data-work-anchor만 찾는다.
    if (scoped) return;

    const target = [...(root.current?.querySelectorAll<HTMLElement>("[id]") ?? [])]
      .find((element) => element.id === hash);
    if (hash) target?.scrollIntoView({ block: "start" });
  }, [scoped, hash, targetIndex]);
  return { root, scoped, limit, more };
}

/** 학생 디깅 화면: Stann이 남긴 피드백. 없으면 아무것도 그리지 않는다. */
export function DiggingFeedbackList({ feedbacks }: { feedbacks: DiggingFeedback[] }) {
  const headingId = useId();
  const { root, scoped, limit, more } = useScrollToHashOnMount<HTMLElement>(feedbacks);
  if (feedbacks.length === 0) return null;
  return (
    <section ref={root} aria-labelledby={headingId} className="flex flex-col">
      <SectionHeader title="Stann의 디깅 피드백" titleId={headingId} count={feedbacks.length} />
      <ul className="rows-alt flex flex-col">
        {feedbacks.slice(0, limit).map((feedback) => (
          <li key={feedback.dugOn} id={scoped ? undefined : diggingFeedbackAnchorId(feedback.dugOn)} data-work-anchor={scoped ? diggingFeedbackAnchorId(feedback.dugOn) : undefined} className="flex scroll-mt-24 flex-col gap-1.5 px-3.5 py-3">
            <h3 className="text-body font-semibold text-foreground">{formatDiggingDay(feedback.dugOn)}</h3>
            <FeedbackBody feedback={feedback} plain />
          </li>
        ))}
      </ul>
      {more}
    </section>
  );
}

/** 관리자 학생 상세 디깅 탭: 디깅한 날마다 피드백을 남긴다. */
export function DiggingFeedbackPanel({
  actorId,
  studentId,
  days,
  truncated,
}: {
  actorId: string;
  studentId: string;
  days: DiggingDay[];
  /** 최근 366일보다 많아 잘렸는지. */
  truncated: boolean;
}) {
  const headingId = useId();
  const refresh = useTabRefresh();
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isDeleting, startDelete] = useTransition();
  const deleteConfirm = useConfirmAction<string>();
  useBusyNavigationGuard(isDeleting);

  const { root, scoped, limit, more } = useScrollToHashOnMount<HTMLUListElement>(days);

  const remove = (day: DiggingDay) => {
    if (!day.feedback) return;
    const expectedUpdatedAt = new Date(day.feedback.updatedAt).getTime();
    setError(null);
    startDelete(async () => {
      try {
        const result = await deleteDiggingFeedback(studentId, { dugOn: day.dugOn, expectedUpdatedAt });
        if (!result.ok) setError(result.error);
        refresh();
      } catch {
        setError("피드백을 지우지 못했습니다. 새로고침한 뒤 다시 시도해 주세요.");
      }
    });
  };

  return (
    <DiggingDays headingId={headingId} count={days.length}>
      {error ? <p role="alert" className="rounded-md bg-destructive-muted px-3 py-2 text-ui text-destructive">{error}</p> : null}
      {days.length === 0 ? (
        <p className="bg-panel px-3.5 py-8 text-ui text-muted-foreground">
          아직 디깅한 날이 없습니다. 학생이 디깅을 기록하면 날짜별로 피드백을 남길 수 있습니다.
        </p>
      ) : (
        <ul ref={root} className="flex flex-col">
          {days.slice(0, limit).map((day) => {
            const label = formatDiggingDay(day.dugOn);
            const isEditing = editing === day.dugOn;
            return (
              <li key={day.dugOn} id={scoped ? undefined : diggingFeedbackAnchorId(day.dugOn)} data-work-anchor={scoped ? diggingFeedbackAnchorId(day.dugOn) : undefined} className={DIGGING_DAY_ROW}>
                <div className={DIGGING_DAY_HEAD}>
                  <h3 className="text-body font-semibold">{label}</h3>
                  <span className="font-mono text-xs text-muted-foreground">{dayCounts(day)}</span>
                  {!day.feedback && day.ackedAt ? (
                    <span className="inline-flex items-center gap-1.5 text-ui text-secondary-foreground">
                      <Check className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
                      확인함 · <span className="font-mono">{formatKstMonthDayTime(new Date(day.ackedAt))}</span>
                    </span>
                  ) : null}
                  <span className="flex-1" />
                  {!isEditing ? (
                    <span className={cn("flex items-center max-md:w-full max-md:justify-end", day.feedback && "-mr-2")}>
                      <button
                        type="button"
                        onClick={() => { setEditing(day.dugOn); setError(null); }}
                        className={DIGGING_DAY_ACTION}
                      >
                        {day.feedback ? "고치기" : "피드백 남기기"}<span className="sr-only">: {label}</span>
                      </button>
                      {day.feedback ? (
                        <button
                          type="button"
                          disabled={isDeleting}
                          aria-expanded={deleteConfirm.value === day.dugOn}
                          onClick={(event) => deleteConfirm.request(event.currentTarget, day.dugOn)}
                          className={`${DIGGING_DAY_ACTION} text-destructive hover:text-destructive`}
                        >
                          지우기<span className="sr-only">: {label} 피드백</span>
                        </button>
                      ) : null}
                      {/* 피드백 없이 봤다고만 표시한다(업무함 처리할 일에서 빠진다). 학생에게는 보이지 않는다. */}
                      {day.feedback ? null : (
                        <DiggingAckButton studentId={studentId} dugOn={day.dugOn} acked={day.ackedAt !== null} label={label} className="ml-2" />
                      )}
                    </span>
                  ) : null}
                </div>
                {isEditing ? (
                  <DiggingFeedbackForm
                    actorId={actorId}
                    studentId={studentId}
                    day={day}
                    onDone={() => { setEditing(null); refresh(); }}
                    onCancel={() => setEditing(null)}
                  />
                ) : day.feedback ? (
                  <FeedbackBody feedback={day.feedback} />
                ) : null}
                {deleteConfirm.value === day.dugOn ? (
                  <ConfirmPanel
                    confirm={deleteConfirm}
                    message={`${label} 피드백을 지울까요? 학생 화면에서도 사라지며 되돌릴 수 없습니다.`}
                    confirmLabel="피드백 지우기"
                    pendingLabel="지우는 중..."
                    pending={isDeleting}
                    onConfirm={() => remove(day)}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {more}
      {truncated ? <TruncatedNote>최근 디깅한 날 {days.length}일만 보입니다.</TruncatedNote> : null}
    </DiggingDays>
  );
}

type FeedbackDraft = { body: string; expectedUpdatedAt: number | null };

function DiggingFeedbackForm({
  actorId,
  studentId,
  day,
  onDone,
  onCancel,
}: {
  actorId: string;
  studentId: string;
  day: DiggingDay;
  onDone: () => void;
  onCancel: () => void;
}) {
  const formId = useId();
  const initialBody = day.feedback?.body ?? "";
  // 쓰기 시작할 때의 피드백 시각. 보관본을 되살리면 보관본의 기준을 써서, 그 사이 바뀐 피드백을 모르고 덮지 않는다.
  const [expectedUpdatedAt, setExpectedUpdatedAt] = useState<number | null>(
    day.feedback ? new Date(day.feedback.updatedAt).getTime() : null,
  );
  const [body, setBody] = useState(initialBody);
  const [error, setError] = useState<string | null>(null);
  const push = useNotifyStudents();
  const [isPending, startTransition] = useTransition();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const draft = useFormDraft<FeedbackDraft>(
    createDocumentDraftKey("assignment-feedback", actorId, `digging:${studentId}:${day.dugOn}`),
    (saved) => {
      if (typeof saved.body === "string") setBody(saved.body);
      if (saved.expectedUpdatedAt === null || typeof saved.expectedUpdatedAt === "number") {
        setExpectedUpdatedAt(saved.expectedUpdatedAt);
      }
    },
  );
  const dirty = body !== initialBody;
  useBusyNavigationGuard(isPending);
  useUnsavedUnloadGuard(dirty && !isPending);
  // 칸은 보관본을 불러오기 전까지 비활성이라, 불러온 뒤 한 번 초점을 준다(커서는 글 끝).
  const focusedRef = useRef(false);
  useEffect(() => {
    const node = textareaRef.current;
    if (!draft.loaded || focusedRef.current || !node) return;
    focusedRef.current = true;
    node.focus();
    node.setSelectionRange(node.value.length, node.value.length);
  }, [draft.loaded]);

  const change = (next: string) => {
    setBody(next);
    setError(null);
    if (next === initialBody) draft.clear({ reason: "empty" });
    else draft.save({ body: next, expectedUpdatedAt });
  };

  // 취소는 쓰던 내용을 버린다(이 기기 보관본도 지운다).
  const cancel = () => {
    draft.clear({ reason: "discard" });
    onCancel();
  };

  // Esc는 줄만 닫고 보관본을 남긴다. 다시 열면 되살아난다.
  const dismiss = () => {
    if (!dirty) {
      cancel();
      return;
    }
    draft.flush();
    onCancel();
  };

  return (
    <form
      aria-label={`${formatDiggingDay(day.dugOn)} 디깅 피드백`}
      className="flex flex-col gap-2"
      onBlur={draft.flush}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || isPending || event.nativeEvent.isComposing || event.keyCode === 229) return;
        event.preventDefault();
        dismiss();
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (isPending || !draft.loaded || !draft.canSubmit || !body.trim()) return;
        const submitted = { body, expectedUpdatedAt };
        setError(null);
        startTransition(async () => {
          try {
            const result = await saveDiggingFeedback(studentId, { dugOn: day.dugOn, ...submitted, pushMode: push.mode });
            if (!result.ok) {
              setError(result.error);
              return;
            }
            push.reset();
            draft.clear({ reason: "submitted", submittedData: submitted });
            onDone();
          } catch {
            setError("피드백을 저장하지 못했습니다. 다시 시도해 주세요.");
          }
        });
      }}
    >
      <label htmlFor={`${formId}-body`} className="sr-only">이날 디깅 피드백</label>
      <textarea
        ref={textareaRef}
        id={`${formId}-body`}
        rows={4}
        maxLength={DIGGING_FEEDBACK_MAX_LENGTH}
        value={body}
        disabled={!draft.loaded || isPending}
        onChange={(event) => change(event.target.value)}
        placeholder="이날 디깅에 대한 피드백"
        className={TEXTAREA_CLASS}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${formId}-error` : `${formId}-hint`}
      />
      {error ? <p id={`${formId}-error`} role="alert" className="text-ui text-destructive">{error}</p> : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span id={`${formId}-hint`} className="text-xs text-muted-foreground">
          {day.feedback ? "고친 내용은 학생 화면에 바로 보입니다." : <NotifyStudentsOption choice={push} disabled={isPending} />}
        </span>
        <span className="flex gap-2">
          <Button type="button" variant="ghost" onClick={cancel} disabled={isPending} className="max-md:h-11">취소</Button>
          <Button type="submit" pending={isPending} disabled={!draft.loaded || !draft.canSubmit || !body.trim()} className="max-md:h-11">
            {day.feedback ? "저장" : "남기기"}
          </Button>
        </span>
      </div>
      <DraftStatus {...draft} onRestoreRecovery={draft.restoreRecovery} onDiscardRecovery={draft.discardRecovery} disabled={isPending} quiet />
    </form>
  );
}
