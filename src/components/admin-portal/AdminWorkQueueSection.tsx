"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Check, ChevronDown, NotebookPen } from "lucide-react";
import { WORK_ACTION_CLASS, WORK_PRIMARY_ACTION_CLASS, WORK_ROW_CLASS, WorkQueueLayout } from "./WorkQueueLayout";
import { PushPromptBanner } from "@/components/push/PushPromptBanner";
import { buildAdminMemoHref } from "@/components/app-shell/navigation";
import { GroupLessonBadge } from "@/components/calendar/GroupLessonBadge";
import { LEDGER_ADD_ROW_CLASS, LedgerEmptyRow } from "@/components/student-portal/today/HomeSection";
import { UndoToast, type UndoToastMessage } from "@/components/ui/undo-toast";
import { setAssignmentReviewed } from "@/lib/actions/assignment-review";
import { markMyMentionRead } from "@/lib/actions/mentions";
import type { StudentRosterStat } from "@/lib/actions/students";
import {
  buildTodayLessons,
  buildWorkItems,
  countWorkItems,
  kstDayRange,
  lessonNoteChoices,
  WORK_ITEM_KINDS,
  type DayLessonNote,
  type DiggingWaitingDay,
  type LessonNoteChoice,
  type TodayLessonEntry,
  type TodayLessonRow,
  type WorkItem,
  type WorkItemKind,
} from "@/lib/admin-work-inbox";
import {
  ADMIN_WORK_QUEUE_PATH,
  buildAssignmentQueueHref,
  buildQnaQueueHref,
  getAdminWorkQueue,
  sortPendingAssignments,
  type AdminQueueThread,
  type PendingFeedbackAssignment,
} from "@/lib/admin-work-queue";
import { kstTodayKey } from "@/lib/assignment-recurrence";
import { formatDugOn } from "@/lib/digging-day";
import { formatKst, formatKstDot } from "@/lib/kst-format";
import type { LessonGroupSummary } from "@/lib/lesson-group-rules";
import { buildGroupLessonNoteLink, buildLessonNoteLink } from "@/lib/lesson-note-links";
import type { MentionInboxItem } from "@/lib/mention-records";
import { mentionHref } from "@/lib/mentions";
import { buildAdminStudentDetailHref, diggingFeedbackAnchorId } from "@/lib/student-space-routes";
import { describeAssignmentSubmission } from "@/lib/unified-item-normalization";
import { cn } from "@/lib/utils";

/** 처리할 일을 처음에 보이는 줄 수. 나머지는 펼쳐 본다. */
const WORK_PREVIEW_COUNT = 8;
const WORK_QUEUE_PATH = ADMIN_WORK_QUEUE_PATH;
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
/** 이 시간 안에 시작했거나 시작할 수업을 "지금 할 수업"으로 보고 수업 열기를 주 버튼으로 둔다. */
const CURRENT_LESSON_WINDOW_MS = 90 * 60 * 1000;

/** 되돌리기 안내. assignmentId가 있으면 그 행의 확인을 되돌릴 수 있고, 오류 안내는 null이다. */
type AckToast = UndoToastMessage & { assignmentId: string | null };

type KindFilter = WorkItemKind | "all";

/** 질문이 답을 기다린 시간: 하루 이상은 일, 그 아래는 시간(1시간 미만은 1시간). */
function formatWaiting(since: Date | null | undefined, referenceTime: Date): string | null {
  if (!since) return null;
  const elapsed = Math.max(0, referenceTime.getTime() - since.getTime());
  if (elapsed >= DAY_MS) return `${Math.floor(elapsed / DAY_MS)}일`;
  return `${Math.max(1, Math.floor(elapsed / HOUR_MS))}시간`;
}

function displayStudent({
  studentName,
  studentEmail,
}: {
  studentName: string | null | undefined;
  studentEmail: string | null | undefined;
}) {
  return studentName?.trim() || studentEmail?.split("@")[0] || "이름 미등록";
}

function studentLabel(student: StudentRosterStat): string {
  return student.displayName?.trim() || student.email.split("@")[0] || student.email;
}

/** "14:00"(KST). */
function formatClock(date: Date): string {
  return formatKst(date, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}

/** 오늘(KST)이면 "18:24", 아니면 "12.13". */
function formatRecent(date: Date, referenceTime: Date): string {
  return kstTodayKey(date) === kstTodayKey(referenceTime) ? formatClock(date) : formatKstDot(date, { referenceTime });
}

function WorkTag({ children }: { children: ReactNode }) {
  return (
    // 종류는 색 대신 글자로 구분한다(캔버스 FamilyLook1217 ②): 한글 라벨(Jost 12px, 자간 0.04em), 보조 글자.
    <span className="label-ko inline-flex shrink-0 items-center text-muted-foreground md:w-13">{children}</span>
  );
}

export function AdminWorkQueueSection({
  students,
  threads,
  mentions = [],
  mentionTotal = 0,
  pendingAssignments,
  todayLessons = [],
  dayNotes = [],
  diggingDays = [],
  diggingTotal = 0,
  referenceTime,
  onOpenSchedule,
  pushOwnerId,
  lessonGroups = [],
  setReviewed = setAssignmentReviewed,
}: {
  students: StudentRosterStat[];
  threads: AdminQueueThread[];
  /** 아직 열지 않은, Stann을 부른 커뮤니티 멘션(최신 위, 최근 20건). */
  mentions?: MentionInboxItem[];
  /** 읽지 않은 멘션 전체 수. */
  mentionTotal?: number;
  pendingAssignments: PendingFeedbackAssignment[];
  /** 오늘(KST) 포탈 레슨. 학생 목록의 다음 레슨이 오늘이면(연결된 바깥 일정) 그것도 더한다. */
  todayLessons?: TodayLessonEntry[];
  /** 그날 개인·그룹 노트("수업 열기"). */
  dayNotes?: DayLessonNote[];
  /** 피드백 전 디깅한 날(오래된 날 먼저)과 전체 수. */
  diggingDays?: DiggingWaitingDay[];
  diggingTotal?: number;
  referenceTime: Date;
  onOpenSchedule: () => void;
  /** 업무함 맨 위 "알림 받기" 줄의 계정. */
  pushOwnerId: string;
  /** 오늘·이번 주 레슨에서 멤버 모두 같은 시각인 레슨을 그룹 한 줄로 합칠 때 쓴다. */
  lessonGroups?: readonly LessonGroupSummary[];
  /** 확인함 표시·취소 action. 테스트가 바꿔 끼운다. */
  setReviewed?: typeof setAssignmentReviewed;
}) {
  // 확인함으로 표시한 제출은 서버 응답을 기다리지 않고 목록에서 뺀다(되돌리면 다시 보인다).
  const [acknowledgedIds, setAcknowledgedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [ackToast, setAckToast] = useState<AckToast | null>(null);
  const ackToastRef = useRef<AckToast | null>(null);
  // 다른 행의 되돌리기 안내가 떠 있는 동안 도착한 오류(행마다 하나, 도착 순서). 그 안내가 닫히거나 되돌리기를 누르면
  // 하나씩 보인다. 그 행에 새 요청이 시작되면 그 행의 미룬 오류는 버린다(다시 확인해 성공한 동작에 옛 실패를 알리지 않는다).
  const deferredErrors = useRef(new Map<string, AckToast>());
  const ackChains = useRef(new Map<string, Promise<unknown>>());
  // 행별 마지막 요청 번호. 늦게 도착한 앞선 요청의 결과는 행 상태·안내를 바꾸지 않는다.
  const latestRequest = useRef(new Map<string, number>());
  const ackButtons = useRef(new Map<string, HTMLButtonElement>());
  const undoButtonRef = useRef<HTMLButtonElement>(null);
  const toastSeq = useRef(0);
  const pendingRows = sortPendingAssignments(pendingAssignments.filter((assignment) => !acknowledgedIds.has(assignment.id)));
  const setAcknowledged = (assignmentId: string, hidden: boolean) => setAcknowledgedIds((current) => {
    const next = new Set(current);
    if (hidden) next.add(assignmentId);
    else next.delete(assignmentId);
    return next;
  });
  const showToast = (next: AckToast | null) => {
    ackToastRef.current = next;
    setAckToast(next);
  };
  const dismissToast = () => {
    const next = deferredErrors.current.entries().next();
    if (next.done) {
      showToast(null);
      return;
    }
    const [assignmentId, deferred] = next.value;
    deferredErrors.current.delete(assignmentId);
    showToast(deferred);
  };
  const showError = (kind: "ack-error" | "undo-error", assignmentId: string, message: string) => {
    const error: AckToast = { key: `${kind}:${assignmentId}:${++toastSeq.current}`, assignmentId: null, message, tone: "error" };
    const current = ackToastRef.current;
    if (current?.assignmentId && current.assignmentId !== assignmentId) {
      deferredErrors.current.delete(assignmentId);
      deferredErrors.current.set(assignmentId, error);
    } else {
      showToast(error);
    }
  };
  // 같은 제출의 표시·취소 요청은 보낸 순서대로 처리하고, 결과는 그 행의 마지막 요청만 반영한다.
  const runReview = (assignmentId: string, reviewed: boolean) => {
    const seq = (latestRequest.current.get(assignmentId) ?? 0) + 1;
    latestRequest.current.set(assignmentId, seq);
    deferredErrors.current.delete(assignmentId);
    const previous = ackChains.current.get(assignmentId) ?? Promise.resolve();
    const request = previous.catch(() => undefined).then(() => setReviewed(assignmentId, reviewed));
    ackChains.current.set(assignmentId, request);
    return { request, isLatest: () => latestRequest.current.get(assignmentId) === seq };
  };
  const acknowledge = (assignment: PendingFeedbackAssignment, title: string) => {
    // 행이 사라지므로 focus를 다음 행의 확인 버튼(없으면 되돌리기)으로 옮긴다.
    const rows = pendingRows;
    const index = rows.findIndex((row) => row.id === assignment.id);
    const nextId = rows[index + 1]?.id ?? rows[index - 1]?.id;
    setAcknowledged(assignment.id, true);
    showToast({ key: `ack:${assignment.id}:${++toastSeq.current}`, assignmentId: assignment.id, message: `'${title}'를 확인함으로 표시했습니다`, undoLabel: "되돌리기" });
    requestAnimationFrame(() => {
      const target = (nextId ? ackButtons.current.get(nextId) : null) ?? undoButtonRef.current;
      target?.focus();
    });
    const { request, isLatest } = runReview(assignment.id, true);
    const fail = (message: string) => {
      if (!isLatest()) return;
      setAcknowledged(assignment.id, false);
      showError("ack-error", assignment.id, message);
    };
    void request.then(
      (result) => {
        if (!result.success) fail(result.error);
      },
      () => fail("확인함으로 표시하지 못했습니다. 다시 시도해 주세요."),
    );
  };
  /**
   * 되돌리기는 안내에 남아 있는 마지막 확인 한 건만 취소한다. 안내가 보이는 사이 다른 행을 확인하면 안내가 새 행으로 바뀌고,
   * 앞 행은 확인함으로 남는다(서버에도 저장되어 사라지지 않으며, 과제 화면의 "확인 취소"로 되돌린다).
   * 앞 행의 저장이 그 사이 실패하면 앞 행은 바로 목록에 돌아오고, 오류 안내는 지금 안내가 닫힌 뒤 보인다.
   * 취소 저장이 실패하면 서버는 여전히 확인함이므로 행을 다시 빼고 이유를 알린다.
   */
  const undoAcknowledge = () => {
    const assignmentId = ackToast?.assignmentId;
    if (!assignmentId) return;
    dismissToast();
    setAcknowledged(assignmentId, false);
    requestAnimationFrame(() => ackButtons.current.get(assignmentId)?.focus());
    const { request, isLatest } = runReview(assignmentId, false);
    const fail = (message: string) => {
      if (!isLatest()) return;
      setAcknowledged(assignmentId, true);
      showError("undo-error", assignmentId, message);
    };
    void request.then(
      (result) => {
        if (!result.success) fail(result.error);
      },
      () => fail("확인 취소를 저장하지 못했습니다. 과제 화면에서 다시 시도해 주세요."),
    );
  };
  const [openedMentions, setOpenedMentions] = useState<ReadonlySet<string>>(() => new Set());
  const [kind, setKind] = useState<KindFilter>("all");
  const [showAll, setShowAll] = useState(false);

  const today = kstDayRange(referenceTime);
  const lessonRows = useMemo(() => {
    // 학생 목록의 다음 레슨(연결된 바깥 일정 포함)이 오늘이면 오늘 레슨에 더한다. 같은 학생·같은 시각은 한 번만 센다.
    const fromRoster = students
      .filter((student) => student.nextLessonDate
        && student.nextLessonDate.getTime() >= today.from.getTime()
        && student.nextLessonDate.getTime() < today.to.getTime())
      .map((student) => ({ id: `next:${student.id}`, studentId: student.id, at: student.nextLessonDate! }));
    return buildTodayLessons([...todayLessons, ...fromRoster], students, lessonGroups);
  }, [students, todayLessons, lessonGroups, today.from, today.to]);
  // 지금 할 수업: 90분 안에 시작했거나 시작할 첫 줄. 없으면 주 버튼을 두지 않는다.
  const currentLessonId = lessonRows.find((row) => Math.abs(row.at.getTime() - referenceTime.getTime()) <= CURRENT_LESSON_WINDOW_MS
    || (row.at.getTime() > referenceTime.getTime()))?.id;

  const studentById = useMemo(() => new Map(students.map((student) => [student.id, student])), [students]);
  const visibleMentions = mentions.filter((mention) => !openedMentions.has(mention.id));
  const items = buildWorkItems({ pendingAssignments: pendingRows, threads, diggingDays, mentions: visibleMentions });
  const counts = countWorkItems(items, {
    digging: diggingTotal,
    mention: Math.max(0, mentionTotal - openedMentions.size),
  });
  const filtered = kind === "all" ? items : items.filter((item) => item.kind === kind);
  const shown = showAll ? filtered : filtered.slice(0, WORK_PREVIEW_COUNT);
  const hiddenCount = filtered.length - shown.length;

  // 이번 주 레슨: 오늘이 지난 뒤 7일 안의 학생별 다음 레슨(그룹은 한 줄).
  const week = getAdminWorkQueue(students, [], [], referenceTime, lessonGroups).upcomingLessons
    .filter((row) => row.at.getTime() >= today.to.getTime());

  const openMention = (mention: MentionInboxItem) => {
    setOpenedMentions((current) => new Set(current).add(mention.id));
    void markMyMentionRead(mention.id).catch(() => undefined);
  };

  const renderItem = (item: WorkItem) => {
    switch (item.kind) {
      case "feedback": {
        const { assignment } = item;
        const title = describeAssignmentSubmission(assignment);
        const name = displayStudent(assignment);
        const submitted = formatKstDot(assignment.submittedAt, { referenceTime });
        return (
          <li key={item.id} className={WORK_ROW_CLASS}>
            <WorkTag>피드백</WorkTag>
            <span className="shrink-0 font-medium">{name}</span>
            <span className="min-w-0 basis-full truncate text-ui text-muted-foreground max-md:order-last md:flex-1 md:basis-auto">
              {title}{submitted ? ` · ${submitted} 제출` : ""}
            </span>
            <span className="ml-auto flex shrink-0 items-center gap-2">
              <button
                ref={(node) => {
                  if (node) ackButtons.current.set(assignment.id, node);
                  else ackButtons.current.delete(assignment.id);
                }}
                type="button"
                aria-label={`${name} ${title} 확인함으로 표시`}
                onClick={() => acknowledge(assignment, title)}
                className={WORK_ACTION_CLASS}
              >
                <Check className="size-[13px]" strokeWidth={1.8} aria-hidden="true" />
                확인
              </button>
              <Link href={buildAssignmentQueueHref(assignment.id, WORK_QUEUE_PATH)} aria-label={`${name} ${title} 피드백 쓰기`} className={WORK_ACTION_CLASS}>
                피드백 쓰기
              </Link>
            </span>
          </li>
        );
      }
      case "question": {
        const { thread } = item;
        const name = displayStudent(thread);
        // 정렬 기준(마지막 활동 시각)과 같은 값으로 기다린 시간을 센다.
        const waiting = formatWaiting(thread.updatedAt ?? thread.createdAt, referenceTime);
        return (
          <li key={item.id} className={WORK_ROW_CLASS}>
            <WorkTag>질문</WorkTag>
            <span className="shrink-0 font-medium">{name}</span>
            <span className="min-w-0 basis-full truncate text-ui text-muted-foreground max-md:order-last md:flex-1 md:basis-auto">
              “{thread.title}”{waiting ? <span className="text-warning"> · {waiting} 대기</span> : null}
            </span>
            <Link href={buildQnaQueueHref(thread.id, WORK_QUEUE_PATH)} aria-label={`${name} 질문 “${thread.title}” 답하기`} className={cn(WORK_ACTION_CLASS, "ml-auto")}>
              답하기
            </Link>
          </li>
        );
      }
      case "digging": {
        const { day } = item;
        const student = studentById.get(day.studentId);
        const name = student ? studentLabel(student) : "학생";
        const parts = [
          day.trackCount > 0 ? `트랙 ${day.trackCount}개` : null,
          day.playlistCount > 0 ? `플레이리스트 ${day.playlistCount}개` : null,
        ].filter(Boolean).join(" · ");
        const dayLabel = formatDugOn(day.dugOn, referenceTime);
        return (
          <li key={item.id} className={WORK_ROW_CLASS}>
            <WorkTag>디깅</WorkTag>
            <span className="shrink-0 font-medium">{name}</span>
            <span className="min-w-0 basis-full truncate text-ui text-muted-foreground max-md:order-last md:flex-1 md:basis-auto">{dayLabel} {parts}</span>
            <Link
              href={`${buildAdminStudentDetailHref(day.studentId, "digging")}#${diggingFeedbackAnchorId(day.dugOn)}`}
              aria-label={`${name} ${dayLabel} 디깅 보기`}
              className={cn(WORK_ACTION_CLASS, "ml-auto")}
            >
              보기
            </Link>
          </li>
        );
      }
      case "mention": {
        const { mention } = item;
        return (
          <li key={item.id} className={WORK_ROW_CLASS}>
            <WorkTag>멘션</WorkTag>
            <span className="shrink-0 font-medium">{mention.authorName}</span>
            <span className="min-w-0 basis-full truncate text-ui text-muted-foreground max-md:order-last md:flex-1 md:basis-auto">
              ‘{mention.postTitle}’ {mention.commentId ? "댓글" : "글"}에서 불렀어요 · {formatRecent(mention.createdAt, referenceTime)}
            </span>
            <Link
              href={mentionHref(mention)}
              onClick={() => openMention(mention)}
              aria-label={`${mention.authorName} ‘${mention.postTitle}’ 멘션 열기`}
              className={cn(WORK_ACTION_CLASS, "ml-auto")}
            >
              열기
            </Link>
          </li>
        );
      }
    }
  };

  return (
    <WorkQueueLayout
      referenceTime={referenceTime}
      data={{
        banner: <PushPromptBanner ownerId={pushOwnerId} isAdmin />,
        lessonCount: lessonRows.length,
        lessons: lessonRows.length === 0 ? (
          <LedgerEmptyRow>오늘 레슨이 없습니다.</LedgerEmptyRow>
        ) : (
          <ul>
            {lessonRows.map((row) => (
              <TodayLessonItem
                key={row.id}
                row={row}
                primary={row.id === currentLessonId}
                choices={lessonNoteChoices(row, dayNotes, lessonGroups)}
              />
            ))}
          </ul>
        ),
        workCount: counts.all,
        chips: (
          <div role="group" aria-label="처리할 일 종류" className="-mx-5 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
            {[{ kind: "all" as const, label: "전체" }, ...WORK_ITEM_KINDS].map((chip) => {
              const pressed = kind === chip.kind;
              return (
                <button
                  key={chip.kind}
                  type="button"
                  aria-pressed={pressed}
                  onClick={() => {
                    setKind(chip.kind);
                    setShowAll(false);
                  }}
                  className={cn(
                    "inline-flex h-11 shrink-0 items-center gap-1.5 px-3 text-ui transition-colors duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none md:fine-hover:h-8",
                    pressed ? "bg-foreground text-background" : "bg-plate-key text-secondary-foreground hover:bg-plate-key-hi hover:text-foreground",
                  )}
                >
                  {chip.label}
                  <span className="font-mono tabular-nums">{counts[chip.kind]}</span>
                </button>
              );
            })}
          </div>
        ),
        items: (
          <>
            {filtered.length === 0 ? (
              <LedgerEmptyRow>
                {kind === "all" ? "처리할 일이 없습니다. 모두 처리했습니다." : `${WORK_ITEM_KINDS.find((chip) => chip.kind === kind)?.label} 처리할 일이 없습니다.`}
              </LedgerEmptyRow>
            ) : (
              <ul>{shown.map(renderItem)}</ul>
            )}
            {filtered.length > WORK_PREVIEW_COUNT ? (
              <button type="button" className={LEDGER_ADD_ROW_CLASS} aria-expanded={showAll} onClick={() => setShowAll((value) => !value)}>
                {showAll ? `처음 ${WORK_PREVIEW_COUNT}건만 보기` : `나머지 ${hiddenCount}건 더 보기`}
              </button>
            ) : null}
          </>
        ),
        week: (
          // 이번 주 남은 레슨: 날짜 칸을 2px 틈으로 늘어놓는다(캔버스 FamilyLook1217 ②). 칸 이름은 한글 라벨(자간 0.04em).
          <div className="flex flex-col gap-2.5 pt-2.5">
            {week.length === 0 ? (
              <p className="px-3.5 text-ui text-secondary-foreground">이번 주 남은 레슨이 없습니다.</p>
            ) : (
              <ul className="flex flex-wrap gap-0.5">
                {week.map((row) => (
                  <li key={row.id} className="flex min-w-[120px] flex-1 flex-col gap-1 bg-row px-3 py-2.5 text-ui">
                    <span className="label-ko text-muted-foreground">{formatKstDot(row.at, { weekday: true, referenceTime })}</span>
                    <span className="truncate">
                      {row.kind === "group" ? row.group.name : studentLabel(row.student)}{" "}
                      <span className="font-mono">{formatClock(row.at)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" onClick={onOpenSchedule} className="inline-flex min-h-11 items-center self-start px-3.5 text-ui font-medium text-foreground hover:bg-plate-key focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:fine-hover:min-h-8">
              일정에서 보기 →
            </button>
          </div>
        ),
        toast: (
          <UndoToast
            ref={undoButtonRef}
            toast={ackToast}
            onUndo={ackToast?.assignmentId ? undoAcknowledge : undefined}
            onDismiss={dismissToast}
          />
        ),
      }}
    />
  );
}

/**
 * 오늘 레슨 한 줄(캔버스 Simplify1216 ②): 시각 · 학생(그룹) · 설명 · 메모 · 수업 열기.
 * 수업 열기는 그날 노트가 없으면 날짜를 채운 작성 화면, 하나면 그 노트, 여럿이면 개인·그룹과 제목을 보여 주고 고르게 한다.
 * 메모는 노트가 없는 날에도 쓰는 메모 보드를 그 학생·날짜로 연다(그룹은 날짜만).
 */
function TodayLessonItem({ row, primary, choices }: { row: TodayLessonRow; primary: boolean; choices: LessonNoteChoice[] }) {
  const name = row.kind === "group" ? row.group.name : studentLabel(row.student);
  const clock = formatClock(row.at);
  const label = `${name} ${clock}`;
  const back = encodeURIComponent(WORK_QUEUE_PATH);
  const createHref = row.kind === "group"
    ? buildGroupLessonNoteLink({ groupId: row.group.id, memberId: row.members[0]!.id, lessonAt: row.at, noteIds: {}, returnTo: WORK_QUEUE_PATH }).href
    : buildLessonNoteLink({ studentId: row.student.id, lessonAt: row.at, noteIds: {}, returnTo: WORK_QUEUE_PATH }).href;
  const openClass = primary ? WORK_PRIMARY_ACTION_CLASS : WORK_ACTION_CLASS;
  return (
    <li className={WORK_ROW_CLASS}>
      <span className="w-12 shrink-0 font-mono text-ui tabular-nums">{clock}</span>
      {/* 지금 할 레슨은 빨간 램프, 나머지는 빈 램프(빨강은 지금·오늘·현재 위치에만). */}
      <span
        aria-hidden="true"
        className={cn("size-2 shrink-0", primary ? "bg-highlight" : "shadow-[inset_0_0_0_1.5px_var(--color-muted-foreground)]")}
      />
      {row.kind === "group" ? <GroupLessonBadge className="hidden shrink-0 md:inline-flex" /> : null}
      <span className="shrink-0 font-medium">{name}</span>
      <span className="min-w-0 flex-1 truncate text-ui text-muted-foreground">
        {row.kind === "group" ? row.members.map(studentLabel).join(" · ") : "개인 레슨"}
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <Link
          href={buildAdminMemoHref({ date: kstTodayKey(row.at), studentId: row.kind === "group" ? null : row.student.id })}
          aria-label={`${label} 메모`}
          className={WORK_ACTION_CLASS}
        >
          <NotebookPen className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
          <span className="max-md:sr-only">메모</span>
        </Link>
        {choices.length <= 1 ? (
          <Link
            href={choices[0] ? `/dashboard/notes/${encodeURIComponent(choices[0].id)}?returnTo=${back}` : createHref}
            aria-label={`${label} 수업 열기`}
            className={openClass}
          >
            수업 열기 <span aria-hidden="true">→</span>
          </Link>
        ) : (
          <DropdownMenu.Root>
            <DropdownMenu.Trigger aria-label={`${label} 수업 열기, 노트 ${choices.length}개 중 고르기`} className={openClass}>
              수업 열기
              <ChevronDown className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                sideOffset={6}
                collisionPadding={12}
                style={{ zIndex: "var(--z-dropdown)" }}
                className="portal-menu max-h-[var(--radix-dropdown-menu-content-available-height)] w-64 overflow-y-auto overscroll-contain bg-surface-elevated p-1 shadow-floating"
              >
                <DropdownMenu.Label className="label-ko px-2.5 pb-1 pt-1.5 text-muted-foreground">오늘 노트 <span className="tabular-nums">{choices.length}</span>개</DropdownMenu.Label>
                {choices.map((choice) => (
                  <DropdownMenu.Item key={choice.id} asChild>
                    <Link
                      href={`/dashboard/notes/${encodeURIComponent(choice.id)}?returnTo=${back}`}
                      className="flex h-11 w-full cursor-default select-none items-center gap-2.5 px-2.5 text-ui text-foreground outline-none data-[highlighted]:bg-plate-hi md:fine-hover:h-9"
                    >
                      <WorkTag>{choice.space}</WorkTag>
                      <span className="min-w-0 truncate">{choice.title || "제목 없음"}</span>
                    </Link>
                  </DropdownMenu.Item>
                ))}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        )}
      </span>
    </li>
  );
}
