import Link from "next/link";
import { formatKstDot, formatKstShortDate } from "@/lib/kst-format";
import { assignmentTaskHref, buildHomeArrivalHref } from "@/lib/student-space-routes";
import { getAssignmentTaskDueAt, type StudentTodoEntry, type StudentTodoStatus } from "@/lib/student-today";
import type { StudentHomeArrival, StudentHomeArrivalKind } from "@/lib/student-home-arrivals";
import { UnifiedItemDot, UNIFIED_ITEM_TYPE_DOT_CLASS } from "@/components/ui/unified-item-type";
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

function describeTask(entry: Extract<StudentTodoEntry, { kind: "task" }>, referenceTime: Date): string {
  const label = TASK_TITLES[entry.status];
  const dueAt = getAssignmentTaskDueAt(entry.item);
  return dueAt ? `${label} · ${formatKstDot(dueAt, { weekday: true, time: true, referenceTime })} 마감` : `${label} · 마감 없음`;
}

function describeArrival(arrival: StudentHomeArrival, referenceTime: Date): string {
  const date = formatKstShortDate(arrival.arrivedAt, "", referenceTime);
  return date ? `${ARRIVAL_TITLES[arrival.kind]} · ${date}` : ARRIVAL_TITLES[arrival.kind];
}

/** 오늘 할 것: 유형 점 · 제목 · 상태와 날짜. 낼 과제는 과제 화면, 도착한 것은 그 피드백·답변 자리로 연결한다. */
export function TodoList({
  entries,
  referenceTime,
  returnTo,
}: {
  entries: StudentTodoEntry[];
  referenceTime: Date;
  returnTo: string;
}) {
  return (
    <ul>
      {entries.map((entry) => {
        if (entry.kind === "task") {
          const { item } = entry;
          // 낼 과제는 그 과제가 펼쳐진 과제 화면(분석 과제는 분석 쓰기 화면)으로 보낸다.
          const href = assignmentTaskHref(item.id, { analysis: item.metadata.submissionFormat === "ANALYSIS", returnTo });
          return (
            <li key={`task-${item.id}`}>
              <Link href={href} className={TODO_ROW_CLASS} data-todo-kind="task">
                <UnifiedItemDot item={item} className="mt-2" />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="break-words text-md md:text-body">{item.title}</span>
                  <span className="text-ui leading-[18px] text-muted-foreground md:text-xs">{describeTask(entry, referenceTime)}</span>
                </span>
              </Link>
            </li>
          );
        }
        const { arrival } = entry;
        return (
          <li key={`${arrival.kind}-${arrival.id}`}>
            <Link href={buildHomeArrivalHref(arrival, returnTo)} className={TODO_ROW_CLASS} data-todo-kind={arrival.kind}>
              <span aria-hidden="true" className={cn("mt-2 size-1.5 shrink-0 rounded-full", ARRIVAL_DOT_CLASS[arrival.kind])} />
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="break-words text-md md:text-body">{arrival.title}</span>
                <span className="text-ui leading-[18px] text-muted-foreground md:text-xs">{describeArrival(arrival, referenceTime)}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
