"use client";

import { useCallback, useEffect, useId, useState, useTransition } from "react";
import Link from "@/components/ui/app-link";
import { Button } from "@/components/ui/button";
import { ConfirmPanel, useConfirmAction } from "@/components/ui/confirm-action";
import { ErrorText } from "@/components/ui/error-text";
import { OPEN_ESCAPE_LAYER } from "@/components/ui/escape-layer";
import { SkeletonText } from "@/components/ui/skeleton";
import {
  getCalendarSyncTargetState,
  removeCalendarMapping,
  syncCalendarMappingNow,
  type CalendarSyncFormState,
  type CalendarSyncTarget,
  type CalendarSyncTargetState,
} from "@/lib/actions/calendarSync";
import { CALENDAR_SYNC_ADMIN_PATH } from "@/lib/calendar-sync/google-oauth-result";
import { formatKst } from "@/lib/kst-format";
import { cn } from "@/lib/utils";
import { FeedbackMessages, feedbackDescribedBy } from "./FeedbackMessages";
import { MappingForm } from "./MappingForm";
import { ACTION_BUTTON_CLASS, CALENDAR_SYNC_MESSAGES, PROVIDER_LABEL } from "./calendar-sync-ui";

type Feedback = { tone: "error" | "success"; text: string } | null;

/** 동기화 화면으로 가는 조용한 링크(계정 연결·다시 연결은 그 화면이 맡는다). */
const SETTINGS_LINK_CLASS =
  "inline-flex -mx-1 min-h-11 items-center self-start px-1 text-ui font-medium text-foreground hover:bg-plate-key focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:fine-hover:min-h-7";

/**
 * 학생 한 명 또는 그룹 하나의 캘린더 동기화(Google·iCloud 양방향, IA-01): 관리자 연결 계정마다 이 대상에 정한 원격 캘린더,
 * 마지막 동기화·오류, "지금 동기화"·"해제", 정하지 않았으면 대상이 고정된 "캘린더 연결" 폼.
 * 학생 상세 개요는 서버가 읽은 `initial`을 넘기고, 그룹 관리 창은 열릴 때 읽는다. 바꾼 뒤에는 이 대상만 다시 읽는다.
 */
export function CalendarSyncTargetPanel({
  target,
  targetName,
  initial,
  className,
}: {
  target: CalendarSyncTarget;
  /** 확인 문구에 쓰는 학생·그룹 이름. */
  targetName: string;
  /** 서버가 읽은 상태. undefined면 열릴 때 읽는다. */
  initial?: CalendarSyncTargetState | null;
  className?: string;
}) {
  const statusId = useId();
  const connectId = (connectionId: string) => `${statusId}-connect-${connectionId}`;
  const [state, setState] = useState<CalendarSyncTargetState | null | undefined>(initial);
  const [loadError, setLoadError] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [formFor, setFormFor] = useState<string | null>(null);
  const removeConfirm = useConfirmAction<string>();
  const isGroup = target.kind === "group";
  const targetValue = `${target.kind}:${target.id}`;

  // 서버가 다시 그려 새 값을 넘기면(작업 탭 새로고침) 그 값을 쓴다. 이전 값과 렌더 중에 비교해 바로 맞춘다.
  const [initialSource, setInitialSource] = useState(initial);
  if (initial !== initialSource) {
    setInitialSource(initial);
    if (initial !== undefined) setState(initial);
  }

  const reload = useCallback(async () => {
    try {
      setState(await getCalendarSyncTargetState(target));
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }, [target]);

  // 서버 값 없이 열리면(그룹 관리 창) 한 번 읽는다.
  const lazy = initial === undefined;
  const targetKind = target.kind;
  const targetId = target.id;
  useEffect(() => {
    if (!lazy) return;
    let cancelled = false;
    getCalendarSyncTargetState({ kind: targetKind, id: targetId }).then(
      (value) => { if (!cancelled) setState(value); },
      () => { if (!cancelled) setLoadError(true); },
    );
    return () => {
      cancelled = true;
    };
  }, [lazy, targetKind, targetId]);

  function run(key: string, action: () => Promise<CalendarSyncFormState>) {
    setPendingAction(key);
    setFeedback(null);
    startTransition(async () => {
      try {
        const result = await action();
        setFeedback(result.error ? { tone: "error", text: result.error } : result.success ? { tone: "success", text: result.success } : null);
        if (!result.error) await reload();
      } catch {
        setFeedback({ tone: "error", text: CALENDAR_SYNC_MESSAGES.unexpected });
      } finally {
        setPendingAction(null);
      }
    });
  }

  if (state === undefined) {
    return (
      <div className={cn("flex flex-col gap-1", className)}>
        {loadError ? (
          <div className="flex flex-wrap items-center gap-x-3">
            <ErrorText className="md:text-xs">캘린더 연결 상태를 읽지 못했습니다.</ErrorText>
            <Button type="button" variant="ghost" className={ACTION_BUTTON_CLASS} onClick={() => void reload()}>다시 읽기</Button>
          </div>
        ) : (
          <p className="text-ui text-muted-foreground" aria-busy="true"><SkeletonText className="w-40" /></p>
        )}
      </div>
    );
  }
  if (state === null) {
    return <p className={cn("text-ui text-muted-foreground", className)}>{isGroup ? "수강 중인 멤버가 둘 이상인 그룹만 캘린더를 연결할 수 있습니다." : "학생을 찾을 수 없습니다."}</p>;
  }

  if (state.connections.length === 0) {
    const configured = state.availability.encryptionConfigured;
    return (
      <div className={cn("flex flex-col gap-1", className)}>
        <p className="text-ui text-secondary-foreground">
          {configured ? "동기화할 Google·iCloud 계정이 아직 없습니다." : "서버 설정이 필요해 캘린더 동기화가 꺼져 있습니다."}
        </p>
        <Link href={CALENDAR_SYNC_ADMIN_PATH} className={SETTINGS_LINK_CLASS}>
          {configured ? "먼저 캘린더 동기화에서 계정 연결" : "캘린더 동기화 설정 보기"} <span aria-hidden="true">&nbsp;→</span>
        </Link>
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <ul className={cn("flex flex-col", !isGroup && "-mx-3.5")}>
        {state.connections.map((connection) => {
          const provider = PROVIDER_LABEL[connection.provider];
          const mapping = connection.mapping;
          const needsReauth = connection.status === "NEEDS_REAUTH";
          const lastSynced = mapping?.lastSyncedAt ? formatKst(mapping.lastSyncedAt, undefined, "") : "";
          const confirming = mapping !== null && removeConfirm.value === mapping.id;
          return (
            <li key={connection.id} className="flex flex-col gap-2 px-3.5 py-3 even:bg-row">
              <div className="flex min-w-0 flex-col gap-0.5">
                <p className="text-body text-foreground md:text-ui">
                  <span className="font-medium">{provider}</span>
                  <span className="text-muted-foreground"> · </span>
                  <span className="break-all text-secondary-foreground">{connection.accountLabel}</span>
                </p>
                <p className="text-ui text-secondary-foreground md:text-xs">
                  {mapping
                    ? <><span className="break-all text-foreground">{mapping.remoteCalendarName}</span> · {lastSynced ? `마지막 동기화 ${lastSynced}` : "아직 동기화 전"}</>
                    : needsReauth ? "계정 인증이 만료되어 동기화를 멈췄습니다." : "이 계정의 캘린더를 아직 정하지 않았습니다."}
                </p>
                {isGroup && mapping ? <p className="text-ui text-muted-foreground md:text-xs">멤버 모두 같은 시각인 그룹레슨만 올립니다.</p> : null}
                {mapping?.lastError ? <ErrorText className="md:text-xs">동기화 오류: {mapping.lastError}</ErrorText> : null}
              </div>
              {needsReauth ? (
                <Link href={CALENDAR_SYNC_ADMIN_PATH} className={SETTINGS_LINK_CLASS}>
                  캘린더 동기화에서 다시 연결 <span aria-hidden="true">&nbsp;→</span>
                </Link>
              ) : mapping ? (
                confirming ? (
                  <div {...OPEN_ESCAPE_LAYER}>
                    <ConfirmPanel
                      confirm={removeConfirm}
                      message={isGroup
                        ? `${targetName} 그룹의 이 캘린더 동기화를 멈추고, 이 캘린더와 연결된 그룹 일정을 멤버 모두의 포탈에서 지웁니다. 레슨과 이 캘린더의 일정은 남고, 그룹레슨은 이 계정의 멤버 개인 캘린더로 다시 올라갑니다.`
                        : `${targetName} 학생의 동기화를 멈추고, 이 캘린더와 연결된 ${targetName}의 포탈 일정을 지웁니다. 레슨과 원격 캘린더의 일정은 남습니다.`}
                      confirmLabel="연결 해제 확인"
                      pendingLabel="해제 중"
                      pending={isPending && pendingAction === `remove:${mapping.id}`}
                      onConfirm={() => run(`remove:${mapping.id}`, () => removeCalendarMapping(mapping.id))}
                    />
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className={cn(ACTION_BUTTON_CLASS, "flex-auto md:flex-none")}
                      pending={isPending && pendingAction === `sync:${mapping.id}`}
                      disabled={isPending}
                      aria-describedby={feedbackDescribedBy(statusId)}
                      aria-label={`${provider} ${mapping.remoteCalendarName} 지금 동기화`}
                      onClick={() => run(`sync:${mapping.id}`, () => syncCalendarMappingNow(mapping.id))}
                    >
                      {isPending && pendingAction === `sync:${mapping.id}` ? "동기화 중" : "지금 동기화"}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      className={cn(ACTION_BUTTON_CLASS, "flex-auto md:flex-none")}
                      disabled={isPending}
                      aria-expanded={false}
                      aria-label={`${provider} ${mapping.remoteCalendarName} 연결 해제`}
                      onClick={(event) => removeConfirm.request(event.currentTarget, mapping.id)}
                    >
                      연결 해제
                    </Button>
                  </div>
                )
              ) : formFor === connection.id ? (
                <div {...OPEN_ESCAPE_LAYER}>
                  <MappingForm
                    connectionId={connection.id}
                    target={targetValue}
                    onSaved={(message) => {
                      setFormFor(null);
                      setFeedback({ tone: "success", text: message });
                      void reload();
                    }}
                    onCancel={() => {
                      setFormFor(null);
                      // 폼을 닫으면 연 버튼으로 초점을 돌려준다.
                      requestAnimationFrame(() => document.getElementById(connectId(connection.id))?.focus());
                    }}
                  />
                </div>
              ) : (
                <Button
                  id={connectId(connection.id)}
                  type="button"
                  variant="outline"
                  className={cn(ACTION_BUTTON_CLASS, "self-start max-md:w-full")}
                  disabled={isPending}
                  aria-label={`${provider} ${connection.accountLabel}에서 ${isGroup ? "그룹 캘린더" : "캘린더"} 연결`}
                  onClick={() => setFormFor(connection.id)}
                >
                  캘린더 연결
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <FeedbackMessages
        id={statusId}
        error={feedback?.tone === "error" ? feedback.text : undefined}
        success={feedback?.tone === "success" ? feedback.text : undefined}
      />
    </div>
  );
}
