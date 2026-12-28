/**
 * @file src/components/student-portal/MixAnalysisWriteForm.tsx
 * @description 믹스셋 분석 쓰기(AnalysisWrite·MobileAnalysisWrite 보드).
 * 폭은 화면이 아니라 폼 자리의 폭(@container)으로 나눈다. 900px 이상은 [링크·플레이어 | 평점·추천·한줄평·시점 메모],
 * 720–899px(태블릿 가로)은 같은 두 칸에 손가락 크기(44px) 칸과 "링크 고치기"를 쓰고, 그보다 좁은 md 화면(태블릿 세로)은
 * 한 칸으로 두되 플레이어 묶음을 불투명 막대로 위에 붙여 아래 줄과 겹치지 않게 한다.
 * 좁은 화면(모바일)은 플레이어를 위에 고정하고 "지금 위치 추가"와 "제출"을 아래 막대에 둔다. 쓰는 내용은 이 기기에 임시 저장되고(이탈 보호 포함),
 * 시점 메모는 제출할 때 시점 순으로 정렬된다(서버 검증과 같은 규칙).
 */
"use client";

import { useActionState, useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useTabLocation, useTabVisible } from "@/components/app-shell/tabs/tab-location";
import { useProgressRouter } from "@/components/app-shell/NavigationProgress";
import { DraftStatus } from "@/components/editor/DraftStatus";
import { VideoPlayer, type PlaybackPositionReader } from "@/components/player/VideoPlayer";
import { Input, FIELD_SURFACE_CLASS } from "@/components/ui/input";
import { AnalysisFields } from "./AnalysisFields";
import {
  submitAssignmentTask,
  updateMyTaskSubmission,
  type AssignmentTaskActionState,
  type AssignmentTaskItem,
} from "@/lib/actions/assignmentTasks";
import { normalizeAssignmentMediaUrl } from "@/lib/assignment-media-url";
import { createDocumentDraftKey } from "@/lib/form-draft";
import { useBusyNavigationGuard } from "@/lib/hooks/useBusyNavigationGuard";
import { useFormDraft } from "@/lib/hooks/useFormDraft";
import { useAccountDraftSync } from "@/lib/hooks/useAccountDraftSync";
import { AccountDraftNotice, draftPreviewText } from "@/components/student-portal/AccountDraftNotice";
import { useSeenBasis } from "@/lib/hooks/useSeenBasis";
import { SUBMISSION_BASIS_FIELD, submissionBasis, TASK_BASIS_FIELD, taskBasis } from "@/lib/submission-basis";
import { useStaleDraftDrop } from "@/lib/hooks/useStaleDraftDrop";
import {
  MIX_ANALYSIS_MEMO_MAX_LENGTH,
  formatAnalysisClock,
  mixAnalysisToDraft,
  parseStoredMixAnalysis,
  type MixAnalysisDraft,
} from "@/lib/mix-analysis";
import { AssignmentBrief } from "@/components/student-portal/AssignmentBrief";
import { keepEnterFromSubmitting } from "@/components/community/empty-title-enter";
import { cn } from "@/lib/utils";

type Entry = { key: string; at: string; memo: string };
type WriteDraft = { mediaUrl: string; analysis: MixAnalysisDraft };
type FormState = Omit<MixAnalysisDraft, "entries"> & { mediaUrl: string; entries: Entry[] };

/** 지금 위치 줄 추가 단축키(Alt/Option+M). 피드백의 "시점 찍어 두기"와 같은 키다. */
const ADD_NOW_SHORTCUT_CODE = "KeyM";

let entryKeySeed = 0;
function nextEntryKey(): string {
  entryKeySeed += 1;
  return `entry-${entryKeySeed}`;
}

function withKeys(entries: MixAnalysisDraft["entries"]): Entry[] {
  return entries.map((entry) => ({ key: nextEntryKey(), at: entry.at, memo: entry.memo }));
}

function toForm(value: WriteDraft): FormState {
  return { mediaUrl: value.mediaUrl, ...value.analysis, entries: withKeys(value.analysis.entries) };
}

function toDraft(form: FormState): WriteDraft {
  return {
    mediaUrl: form.mediaUrl,
    analysis: {
      rating: form.rating,
      recommended: form.recommended,
      oneLiner: form.oneLiner,
      entries: form.entries.map(({ at, memo }) => ({ at, memo })),
    },
  };
}

function readDraftEntries(value: unknown): MixAnalysisDraft["entries"] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const { at, memo } = entry as Record<string, unknown>;
    return [{ at: typeof at === "string" ? at : "", memo: typeof memo === "string" ? memo : "" }];
  });
}

export function MixAnalysisWriteForm({
  task,
  actorId,
  dueLabel,
  backHref,
  draftKey = `analysis:${task.id}`,
}: {
  task: AssignmentTaskItem;
  actorId: string;
  dueLabel: string;
  /** 과제 목록. 닫기와 제출 뒤 상세 화면의 돌아가기가 여기로 간다. */
  backHref: string;
  /** 초안 key. 과제가 지워져 자유 제출로 남은 분석은 자유 제출 key를 쓴다. */
  draftKey?: string;
}) {
  const router = useProgressRouter();
  const submission = task.submission;
  const editing = submission !== null;
  const [initial] = useState<WriteDraft>(() => ({
    mediaUrl: submission?.mediaUrl ?? "",
    analysis: mixAnalysisToDraft(parseStoredMixAnalysis(submission?.analysisJson)),
  }));
  const [form, setFormState] = useState<FormState>(() => toForm(initial));
  // 재생 위치를 읽는 동안(await) 쓴 글자를 잃지 않도록 변경은 항상 마지막 값에서 이어 만든다.
  const formRef = useRef(form);
  const setForm = (next: FormState) => {
    formRef.current = next;
    setFormState(next);
  };
  const { mediaUrl, entries } = form;
  const [showResult, setShowResult] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [editingLink, setEditingLink] = useState(false);
  // 재생이 막힌 링크. 링크를 바꾸면 그 링크로 다시 판단한다.
  const [blockedUrl, setBlockedUrl] = useState<string | null>(null);
  const focusKeyRef = useRef<string | null>(null);

  const applyDraft = (value: WriteDraft) => {
    setForm(toForm(value));
    setShowResult(false);
  };
  const restoreDraft = (saved: WriteDraft) => {
    const analysis = saved.analysis && typeof saved.analysis === "object" ? saved.analysis : initial.analysis;
    applyDraft({
      mediaUrl: typeof saved.mediaUrl === "string" ? saved.mediaUrl : initial.mediaUrl,
      analysis: {
        rating: typeof analysis.rating === "number" && analysis.rating >= 1 && analysis.rating <= 5 ? analysis.rating : null,
        recommended: analysis.recommended === true,
        oneLiner: typeof analysis.oneLiner === "string" ? analysis.oneLiner : "",
        entries: readDraftEntries(analysis.entries),
      },
    });
  };
  const savedAt = submission ? submission.updatedAt ?? submission.submittedAt : null;
  const draft = useFormDraft<WriteDraft>(
    createDocumentDraftKey("assignment-feedback", actorId, draftKey),
    restoreDraft,
    { onReset: () => applyDraft(initial) },
  );
  // 다른 기기에서 제출·수정한 뒤에 남은 이 기기의 이전 초안은 열 때 지우고 저장된 분석을 보인다.
  const { staleDropped, dismissStaleNotice } = useStaleDraftDrop(draft, savedAt, () => applyDraft(initial));

  const update = (patch: Partial<FormState> | ((previous: FormState) => Partial<FormState>)) => {
    const previous = formRef.current;
    const next = { ...previous, ...(typeof patch === "function" ? patch(previous) : patch) };
    dismissStaleNotice();
    setForm(next);
    setShowResult(false);
    const nextDraft = toDraft(next);
    if (JSON.stringify(nextDraft) === JSON.stringify(initial)) draft.clear();
    else draft.save(nextDraft);
  };
  const updateEntry = (key: string, patch: Partial<Entry>) => update((previous) => ({
    entries: previous.entries.map((item) => (item.key === key ? { ...item, ...patch } : item)),
  }));

  // 쓰는 분석을 계정에도 임시 저장해 다른 기기에서 이어 쓴다(이 기기 초안은 그대로 둔다).
  const currentDraft = toDraft(form);
  const account = useAccountDraftSync<WriteDraft>({
    ownerId: actorId,
    savedValue: initial,
    draftKey,
    draft,
    value: JSON.stringify(currentDraft) === JSON.stringify(initial) ? null : currentDraft,
    apply: restoreDraft,
    reset: () => applyDraft(initial),
    savedAt,
    preview: (data) => draftPreviewText(
      data.analysis?.oneLiner,
      ...(Array.isArray(data.analysis?.entries) ? data.analysis.entries.map((entry) => entry?.memo) : []),
      data.mediaUrl,
    ),
  });
  // 고치기 form은 연 순간의 분석을 계속 보이므로, 아직 고치지 않았어도 기준값을 뒤에서 새로 읽은 제출로 옮기지 않는다.
  const seen = useSeenBasis(submission ? submissionBasis(submission) : taskBasis(task), editing || JSON.stringify(currentDraft) !== JSON.stringify(initial));
  const [state, action, isPending] = useActionState<AssignmentTaskActionState, FormData>(async (previous, data) => {
    if (seen.basis) data.set(editing ? SUBMISSION_BASIS_FIELD : TASK_BASIS_FIELD, seen.basis);
    let result: AssignmentTaskActionState;
    try {
      account.attachVersion(data);
      result = editing
        ? await updateMyTaskSubmission(submission.id, previous, data)
        : await submitAssignmentTask(task.id, previous, data);
    } catch {
      account.pause(false);
      return { error: "제출 결과를 확인하지 못했습니다. 과제 목록을 새로고침해 확인한 뒤 다시 시도해 주세요." };
    }
    if (result.success && result.id) {
      const submitted = toDraft(formRef.current);
      account.markSubmitted();
      draft.clear({ reason: "submitted", submittedData: submitted, submittedAliases: [submitted] });
    }
    if (result.changed) seen.followLatest();
    // 제출이 안 됐으면 다시 계정에 맞춘다.
    if (!result.success) account.pause(false);
    return result;
  }, {});
  useBusyNavigationGuard(isPending);
  // 제출 중 이탈 보호가 풀린 뒤에 옮긴다. 작업 탭이 가려져 있으면 다시 볼 때 옮긴다.
  const visible = useTabVisible();
  const submittedId = state.success && !isPending ? state.id : undefined;
  const movedTo = useRef<string | null>(null);
  const finishDraft = useTabLocation()?.finishDraft;
  const { title: taskTitle } = task;
  useEffect(() => {
    if (!submittedId || movedTo.current === submittedId || (!finishDraft && !visible)) return;
    movedTo.current = submittedId;
    const href = `/dashboard/student/assignments/${encodeURIComponent(submittedId)}?returnTo=${encodeURIComponent(backHref)}`;
    // 작업 탭은 보는 칸의 초점과 주소를 두고 이 탭만 제출 상세로 바꾼다.
    if (finishDraft) {
      finishDraft(href, taskTitle);
      return;
    }
    router.replace(href);
    router.refresh();
  }, [backHref, finishDraft, router, submittedId, taskTitle, visible]);

  // 링크가 재생 가능한 형식일 때만 플레이어를 띄운다(입력 중 글자마다 다시 만들지 않도록 정규화한 주소로 판단).
  const media = normalizeAssignmentMediaUrl(mediaUrl);
  const playableUrl = media.ok ? media.url : null;
  const playbackBlocked = playableUrl !== null && blockedUrl === playableUrl;
  const positionReaderRef = useRef<PlaybackPositionReader | null>(null);
  const handlePositionReaderChange = useCallback((reader: PlaybackPositionReader | null) => {
    positionReaderRef.current = reader;
  }, []);
  const handlePlaybackReady = useCallback(() => setBlockedUrl(null), []);
  const handlePlaybackError = useCallback(() => setBlockedUrl(playableUrl), [playableUrl]);

  // 새 줄을 만든 뒤 그 줄 메모 칸으로 옮겨 바로 쓰게 한다.
  useEffect(() => {
    const key = focusKeyRef.current;
    if (!key) return;
    focusKeyRef.current = null;
    document.getElementById(`analysis-memo-${key}`)?.focus();
  }, [entries]);

  const addEntry = (at: string) => {
    const entry = { key: nextEntryKey(), at, memo: "" };
    focusKeyRef.current = entry.key;
    update((previous) => ({ entries: [...previous.entries, entry] }));
  };
  const addNow = async () => {
    setNotice(null);
    const reader = positionReaderRef.current;
    const seconds = reader ? await reader().catch(() => null) : null;
    if (seconds === null) {
      setNotice("재생 위치를 읽지 못했습니다. 플레이어를 재생한 뒤 다시 누르거나, 시점을 직접 적어 주세요.");
      return;
    }
    addEntry(formatAnalysisClock(seconds));
  };
  const active = useTabLocation()?.active ?? true;
  const addNowRef = useRef(addNow);
  useEffect(() => {
    addNowRef.current = addNow;
  });
  const canAddNow = Boolean(playableUrl) && !playbackBlocked;
  useEffect(() => {
    if (!canAddNow || !active) return;
    const handle = (event: KeyboardEvent) => {
      if (!event.altKey || event.metaKey || event.ctrlKey || event.shiftKey || event.isComposing) return;
      if (event.code !== ADD_NOW_SHORTCUT_CODE) return;
      event.preventDefault();
      void addNowRef.current();
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [active, canAddNow]);

  // 제출이 끝나 상세로 옮기는 사이 다시 제출하지 않는다.
  const locked = isPending || Boolean(state.success);
  const disabled = !draft.loaded || locked;
  const showLinkInput = !playableUrl || editingLink;
  const analysisValue = JSON.stringify(toDraft(form).analysis);

  return (
    <AnalysisFields
      title={task.title}
      dueLabel={dueLabel}
      brief={task.descriptionHtml ? <AssignmentBrief html={task.descriptionHtml} open className="mt-3" /> : null}
      formProps={{
        action,
        "aria-label": `${task.title} ${editing ? "분석 수정" : "분석 쓰기"}`,
        onBlur: () => {
          draft.flush();
          account.flush();
        },
        // Enter가 입력 한 줄에서 폼 전체를 제출하지 않도록 한다.
        onKeyDown: keepEnterFromSubmitting,
        onSubmit: (event) => {
          if (!draft.loaded || !draft.canSubmit || locked) {
            event.preventDefault();
            return;
          }
          draft.flush();
          account.pause(true);
          setShowResult(true);
        },
      }}
      controls={{
        fields: form, update, showLinkInput, onEditLink: () => setEditingLink(true),
        playbackBlocked, canAddNow, addNow, count: entries.length, onAddEntry: () => addEntry(""),
        onClose: () => router.push(backHref), notice, editing, disabled, isPending, canSubmit: draft.canSubmit,
      }}
      analysisValue={analysisValue}
      player={playableUrl ? (
        <div className="max-md:sticky max-md:top-[var(--app-topbar-height)] max-md:z-20 max-md:-order-1 max-md:bg-background">
          <VideoPlayer
            url={playableUrl}
            onPositionReaderChange={handlePositionReaderChange}
            onPlaybackError={handlePlaybackError}
            onPlaybackReady={handlePlaybackReady}
          />
          {playbackBlocked ? <p className="px-5 text-xs text-muted-foreground md:hidden">재생을 복구할 때까지 시점은 직접 적어 주세요.</p> : null}
        </div>
      ) : null}
      accountNotice={<AccountDraftNotice sync={account} disabled={isPending} />}
      entries={(
        <ol className="rows-alt">
          {entries.map((entry, index) => {
            const label = entry.at.trim() || "시점 없는";
            return (
              <li key={entry.key} className="grid grid-cols-[68px_minmax(0,1fr)_44px] items-start gap-1.5 px-2 py-2 md:grid-cols-[72px_minmax(0,1fr)_44px] @min-[900px]:grid-cols-[76px_minmax(0,1fr)_32px] @min-[900px]:gap-2 @min-[900px]:py-2.5">
                <Input
                  aria-label={`${index + 1}번째 줄 시점`}
                  type="text"
                  inputMode="numeric"
                  placeholder="MM:SS"
                  enterKeyHint="next"
                  data-enter-focus={`analysis-memo-${entry.key}`}
                  value={entry.at}
                  onChange={(event) => updateEntry(entry.key, { at: event.target.value })}
                  disabled={disabled}
                  className="bg-accent px-2 font-mono font-medium text-accent-foreground placeholder:text-secondary-foreground md:h-11 md:rounded-touch md:text-base @min-[900px]:h-8 @min-[900px]:rounded-md @min-[900px]:text-body"
                />
                <textarea
                  id={`analysis-memo-${entry.key}`}
                  aria-label={`${label} 메모`}
                  rows={2}
                  value={entry.memo}
                  maxLength={MIX_ANALYSIS_MEMO_MAX_LENGTH}
                  onChange={(event) => updateEntry(entry.key, { memo: event.target.value })}
                  placeholder="이 구간에서 들린 것, 느낀 것"
                  disabled={disabled}
                  className={cn(FIELD_SURFACE_CLASS, "min-h-11 w-full resize-none rounded-touch [field-sizing:content] px-3 py-2.5 text-base @min-[900px]:min-h-8 @min-[900px]:rounded-md @min-[900px]:px-2.5 @min-[900px]:py-1.5 @min-[900px]:text-body")}
                />
                <button
                  type="button"
                  aria-label={`${label} 줄 지우기`}
                  onClick={() => update((previous) => ({ entries: previous.entries.filter((item) => item.key !== entry.key) }))}
                  disabled={disabled}
                  className="flex size-11 items-center justify-center rounded-touch text-muted-foreground hover:bg-plate-key hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 @min-[900px]:size-8 @min-[900px]:rounded-md"
                >
                  <X className="size-4 @min-[900px]:size-3.5" strokeWidth={1.8} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ol>
      )}
      draftStatus={(
        <>
          {showResult && state.error ? <p role="alert" className="text-ui text-destructive">{state.error}</p> : null}
          <DraftStatus
            {...draft}
            staleDropped={staleDropped || account.remoteCleared}
            account={{ state: account.state, at: account.stateAt }}
            onRestoreRecovery={draft.restoreRecovery}
            onDiscardRecovery={draft.discardRecovery}
            disabled={isPending}
          />
        </>
      )}
    />
  );
}
