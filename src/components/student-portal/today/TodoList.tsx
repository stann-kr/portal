import Link from "next/link";
import { formatKstDot, formatKstShortDate } from "@/lib/kst-format";
import { assignmentTaskHref } from "@/lib/student-space-routes";
import { getAssignmentTaskDueAt, type StudentTodoEntry, type StudentTodoStatus } from "@/lib/student-today";
import { UnifiedItemDot } from "@/components/ui/unified-item-type";
import { cn } from "@/lib/utils";
import { LEDGER_ROW_CLASS } from "./HomeSection";

/** 항목 제목 아래에 놓는 상태 안내. */
const TODO_TITLES: Record<StudentTodoStatus, string> = {
  taskOverdue: "마감이 지난 과제",
  taskDue: "제출할 과제",
  feedbackReady: "피드백이 도착했어요",
  qnaAnswered: "질문에 답변이 달렸어요",
  feedbackWaiting: "피드백을 기다리는 과제",
  qnaOpen: "답변을 기다리는 질문",
};

function describeTodo({ item, status }: StudentTodoEntry, referenceTime: Date): string {
  const label = TODO_TITLES[status];
  if (item.type !== "ASSIGNMENT") return label;
  if (status === "taskDue" || status === "taskOverdue") {
    const dueAt = getAssignmentTaskDueAt(item);
    return dueAt ? `${label} · ${formatKstDot(dueAt, { weekday: true, time: true, referenceTime })} 마감` : `${label} · 마감 없음`;
  }
  const date = formatKstShortDate(item.date, "", referenceTime);
  if (!date) return label;
  return status === "feedbackWaiting" ? `${label} · ${date} 제출` : `${label} · ${date}`;
}

/** 할 일: 유형 점 · 항목 제목 · 상태와 날짜. 낼 과제는 과제 화면, 제출은 과제 상세, 질문은 Q&A 스레드로 연결한다. */
export function TodoList({
  entries,
  referenceTime,
  returnTo,
}: {
  entries: StudentTodoEntry[];
  referenceTime: Date;
  returnTo: string;
}) {
  const encodedReturnTo = encodeURIComponent(returnTo);
  return (
    <ul>
      {entries.map((entry) => {
        const { item, status } = entry;
        // 낼 과제는 그 과제가 펼쳐진 과제 화면(분석 과제는 분석 쓰기 화면)으로, 제출한 과제는 제출 상세로 보낸다.
        const href = status === "taskDue" || status === "taskOverdue"
          ? assignmentTaskHref(item.id, { analysis: item.metadata.submissionFormat === "ANALYSIS", returnTo })
          : item.type === "ASSIGNMENT"
          ? `/dashboard/student/assignments/${encodeURIComponent(item.id)}?returnTo=${encodedReturnTo}`
          : `/dashboard/qna/${encodeURIComponent(item.id)}?returnTo=${encodedReturnTo}`;
        return (
          <li key={`${item.type}-${item.id}`}>
            <Link href={href} className={cn(LEDGER_ROW_CLASS, "flex items-start gap-3 py-[13px] md:gap-2.5 md:px-1 md:py-3")}>
              <UnifiedItemDot item={item} className="mt-2" />
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="break-words text-md md:text-body">{item.title}</span>
                <span className="text-ui leading-[18px] text-muted-foreground md:text-xs">
                  {describeTodo(entry, referenceTime)}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
