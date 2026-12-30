"use client";

import { useRef, useState, type ReactNode } from "react";
import Link from "@/components/ui/app-link";
import { useProgressRouter } from "@/components/app-shell/NavigationProgress";
import { markMyHomeArrivalSeen, unmarkMyHomeArrivalSeen } from "@/lib/actions/studentHome";
import { UndoToast, type UndoToastMessage } from "@/components/ui/undo-toast";
import { KEY_CLASS, PRESS_ROW_CLASS } from "@/components/ui/plate";
import { formatKstDot, formatKstShortDate } from "@/lib/kst-format";
import { assignmentTaskHref, buildHomeArrivalHref, homeArrivalKey } from "@/lib/student-space-routes";
import { getAssignmentTaskDueAt, type StudentTodoEntry, type StudentTodoStatus } from "@/lib/student-today";
import type { StudentHomeArrival, StudentHomeArrivalKind } from "@/lib/student-home-arrivals";
import { UnifiedItemDot, UNIFIED_ITEM_TYPE_DOT_CLASS } from "@/components/ui/unified-item-type";
import { COMMUNITY_SURVEYS_HREF } from "@/lib/community-location";
import { cn } from "@/lib/utils";
import { TODO_ROW_CLASS } from "./HomeSection";

const TASK_TITLES: Record<StudentTodoStatus, string> = {
  taskOverdue: "마감이 지난 과제",
  taskDue: "제출할 과제",
};

const ARRIVAL_TITLES: Record<StudentHomeArrivalKind, string> = {
  assignmentFeedback: "과제 피드백이 도착했어요",
  diggingFeedback: "디깅에 피드백이 도착했어요",
  qnaAnswer: "질문에 답변이 달렸어요",
};

const ARRIVAL_DOT_CLASS: Record<StudentHomeArrivalKind, string> = {
  assignmentFeedback: UNIFIED_ITEM_TYPE_DOT_CLASS.ASSIGNMENT,
  diggingFeedback: UNIFIED_ITEM_TYPE_DOT_CLASS.DIGGING,
  qnaAnswer: UNIFIED_ITEM_TYPE_DOT_CLASS.QNA,
};

function describeTaskDue(entry: Extract<StudentTodoEntry, { kind: "task" }>, referenceTime: Date): string {
  const dueAt = getAssignmentTaskDueAt(entry.item);
  return dueAt ? `${formatKstDot(dueAt, { weekday: true, time: true, referenceTime })} 마감` : "마감 없음";
}

function describeArrival(arrival: StudentHomeArrival, referenceTime: Date): string {
  const date = formatKstShortDate(arrival.arrivedAt, "", referenceTime);
  return date ? `${ARRIVAL_TITLES[arrival.kind]} · ${date}` : ARRIVAL_TITLES[arrival.kind];
}

/** 도착한 줄: li가 줄무늬(짝수 줄 row 판)와 누름 톤을 지고, 링크는 자기 바탕 없이 그 위에 놓인다. */
const ARRIVAL_ITEM_CLASS = cn(PRESS_ROW_CLASS, "relative even:bg-row");
const ARRIVAL_LINK_CLASS = cn(TODO_ROW_CLASS, "[li:nth-child(even)>&]:bg-transparent pr-24 md:pr-20");

/** 도착한 줄 오른쪽 "확인" 키. 줄 높이 안 세로 가운데, 좁은 화면은 44px 터치 높이. */
const ARRIVAL_SEEN_KEY_CLASS = cn(
  KEY_CLASS,
  "absolute right-3.5 top-1/2 inline-flex h-11 -translate-y-1/2 items-center px-3.5 text-ui font-medium transition-colors duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none md:fine-hover:h-8 md:px-3",
);

/**
 * 오늘 할 것: 유형 점 · 제목 · 상태와 날짜. 낼 과제는 과제 화면, 도착한 것은 그 피드백·답변 자리로 연결한다.
 * 도착한 것은 열거나 "확인"을 누르면 확인으로 남기고(student_home_arrival_reads) 목록에서 바로 걷는다. 저장은 기다리지 않아
 * 열기 이동을 막지 않고, 실패하면 해당 줄을 복구하고 다시 읽는다. 확인 뒤 새 피드백·답변이 오면 다시 올라온다.
 * "확인" 키로 걷으면 디깅 트랙 삭제처럼 6초 "되돌리기" 안내를 띄우고 초점을 그 버튼에 둔다. 되돌리면 줄과 그 줄의 "확인" 키로 돌아온다.
 * 마지막 줄을 걷어도 안내가 남도록 빈 목록 문구(empty)도 이 컴포넌트가 그린다.
 */
export function TodoList({
  entries,
  referenceTime,
  returnTo,
  empty,
  onArrivalSeen,
  onArrivalRestored,
}: {
  entries: StudentTodoEntry[];
  referenceTime: Date;
  returnTo: string;
  empty?: ReactNode;
  onArrivalSeen?: (arrival: StudentHomeArrival) => void;
  onArrivalRestored?: (arrival: StudentHomeArrival) => void;
}) {
  const router = useProgressRouter();
  const [toast, setToast] = useState<UndoToastMessage | null>(null);
  const undoRef = useRef<HTMLButtonElement>(null);
  const acknowledged = useRef<{ key: string; arrival: StudentHomeArrival; saved: Promise<boolean> } | null>(null);
  const markSeen = async (arrival: StudentHomeArrival, toastKey?: string) => {
    onArrivalSeen?.(arrival);
    const saved = await markMyHomeArrivalSeen(arrival.kind, arrival.id, arrival.arrivedAt).catch(() => false);
    if (!saved) {
      onArrivalRestored?.(arrival);
      setToast((current) => current && current.key !== toastKey ? current : {
        key: `error-${homeArrivalKey(arrival)}`, message: "확인을 저장하지 못했습니다. 다시 확인해 주세요.", tone: "error",
      });
      router.refresh();
    }
    return saved;
  };
  const acknowledge = (arrival: StudentHomeArrival) => {
    const key = `${homeArrivalKey(arrival)}-${Date.now()}`;
    const saved = markSeen(arrival, key);
    acknowledged.current = { key, arrival, saved };
    setToast({ key, message: `확인했습니다 · ${arrival.title}`, undoLabel: "되돌리기" });
    // 걷은 줄의 키가 사라져 초점이 body로 떨어지지 않게 되돌리기 버튼으로 옮긴다(디깅 삭제와 같다).
    requestAnimationFrame(() => undoRef.current?.focus());
  };
  const undo = () => {
    const current = toast;
    const entry = acknowledged.current;
    setToast(null);
    if (!current || !entry || entry.key !== current.key) return;
    acknowledged.current = null;
    const { arrival } = entry;
    onArrivalRestored?.(arrival);
    requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`[data-arrival-seen="${CSS.escape(homeArrivalKey(arrival))}"]`)?.focus();
    });
    // 확인 저장이 끝난 뒤 지워야 늦게 도착한 저장이 되돌리기를 덮지 않는다.
    void entry.saved
      .then(async (saved) => {
        if (!saved) return;
        const cleared = await unmarkMyHomeArrivalSeen(arrival.kind, arrival.id, arrival.arrivedAt);
        if (!cleared) throw new Error("unmark");
        router.refresh();
      })
      .catch(() => {
        onArrivalSeen?.(arrival);
        router.refresh();
        setToast({ key: `${current.key}-error`, message: "확인을 되돌리지 못했습니다. 과제·디깅·질문 화면에서 다시 열 수 있습니다.", tone: "error" });
      });
  };
  return (
    <>
      {entries.length === 0 ? empty : (
        <ul>
          {entries.map((entry) => {
            if (entry.kind === "survey") {
              const { id, title, closesAt } = entry.survey;
              return (
                <li key={`survey-${id}`}>
                  <Link href={`${COMMUNITY_SURVEYS_HREF}/${encodeURIComponent(id)}`} className={TODO_ROW_CLASS} data-todo-kind="survey">
                    <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 bg-secondary-foreground" />
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="line-clamp-2 break-words text-md md:text-body">{title}</span>
                      <span className="text-xs text-muted-foreground">
                        답할 설문{closesAt ? ` · ${formatKstDot(closesAt, { weekday: true, time: true, referenceTime })} 마감` : ""}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            }
            if (entry.kind === "task") {
              const { item } = entry;
              // 낼 과제는 그 과제가 펼쳐진 과제 화면(분석 과제는 분석 쓰기 화면)으로 보낸다.
              const href = assignmentTaskHref(item.id, { analysis: item.metadata.submissionFormat === "ANALYSIS", returnTo });
              return (
                <li key={`task-${item.id}`}>
                  <Link href={href} className={TODO_ROW_CLASS} data-todo-kind="task">
                    <UnifiedItemDot item={item} className="mt-2" />
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="line-clamp-2 break-words text-md md:text-body">{item.title}</span>
                      <span className="text-xs text-muted-foreground">
                        <span className={cn(entry.status === "taskOverdue" && "text-warning")}>{TASK_TITLES[entry.status]}</span>
                        {" · "}
                        {describeTaskDue(entry, referenceTime)}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            }
            const { arrival } = entry;
            return (
              // 줄 톤·누름 톤은 li가 진다(판): 그래야 링크 옆 "확인" 키가 줄무늬·hover 줄 위에서 그 판의 키 톤으로 구별된다.
              <li key={homeArrivalKey(arrival)} className={ARRIVAL_ITEM_CLASS}>
                <Link
                  href={buildHomeArrivalHref(arrival, returnTo)}
                  className={ARRIVAL_LINK_CLASS}
                  data-todo-kind={arrival.kind}
                  onClick={() => void markSeen(arrival)}
                >
                  <span aria-hidden="true" className={cn("mt-2 size-1.5 shrink-0", ARRIVAL_DOT_CLASS[arrival.kind])} />
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="line-clamp-2 break-words text-md md:text-body">{arrival.title}</span>
                    <span className="text-xs text-muted-foreground">{describeArrival(arrival, referenceTime)}</span>
                  </span>
                </Link>
                <button
                  type="button"
                  className={ARRIVAL_SEEN_KEY_CLASS}
                  data-arrival-seen={homeArrivalKey(arrival)}
                  onClick={() => acknowledge(arrival)}
                >
                  확인<span className="sr-only">: {arrival.title}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <UndoToast ref={undoRef} toast={toast} onUndo={undo} onDismiss={() => setToast(null)} />
    </>
  );
}
