/**
 * @file src/components/admin/assignments/AdminAssignmentsPanel.tsx
 * @description 관리자 학생 상세 과제 탭: 과제 내기, 정기 과제 관리(멈춤·다시 시작·고치기·삭제), 낸 과제와 상태,
 * 제출 없는 과제의 제출 없이 닫기·다시 열기, 과제·정기 회차 삭제(캔버스 FlowGaps1123 ①).
 * 서버가 렌더한 목록을 받고, 바꾼 뒤에는 router.refresh로 서버 목록을 다시 받는다.
 */
"use client";

import {
  ASSIGNMENT_ROW,
  TASK_BUTTONS,
  TASK_CONTENT,
  TASK_DESCRIPTION,
  TASK_ICON_BUTTON,
  TaskActions,
  TaskStatus,
  TasksHeader,
} from "../StudentTabLayout";

import { useEffect, useId, useState, useTransition } from "react";
import Link from "next/link";
import { useProgressRouter } from "@/components/app-shell/NavigationProgress";
import { useTabLocation } from "@/components/app-shell/tabs/tab-location";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PrepareOccurrencesButton } from "./PrepareOccurrencesButton";
import { ConfirmPanel, useConfirmAction } from "@/components/ui/confirm-action";
import {
  LedgerSection,
  LedgerSectionHeader,
} from "@/components/student-portal/today/HomeSection";
import {
  closeAssignmentTask,
  deleteAssignmentRecurrence,
  deleteAssignmentTask,
  reopenAssignmentTask,
  setAssignmentRecurrencePaused,
  type AssignmentRecurrenceItem,
  type AssignmentTaskItem,
  type AssignmentTaskMutationResult,
} from "@/lib/actions/assignmentTasks";
import { ASSIGNMENT_FORMAT_LABELS, describeRecurrenceSchedule } from "@/lib/assignment-recurrence";
import {
  ASSIGNMENT_TASK_STATUS_LABELS,
  getAssignmentTaskStatus,
  isLateSubmission,
  type AssignmentTaskStatus,
} from "@/lib/assignment-submission";
import { formatAssignmentDue } from "@/lib/kst-format";
import { assignmentTaskAnchorId } from "@/lib/student-space-routes";
import type { PortalStatusTone } from "@/lib/portal-status";
import { cn } from "@/lib/utils";
import type { AssignmentComposeKind } from "@/lib/admin-create-links";
import { AssignmentRecurrenceForm, AssignmentTaskForm, type AssignmentLessonGroup } from "./AssignmentTaskForms";
import type { StudentOption } from "@/lib/actions/students";

const TASK_STATUS_TONE: Record<AssignmentTaskStatus, PortalStatusTone> = {
  open: "neutral",
  overdue: "destructive",
  closed: "neutral",
  submitted: "warning",
  acknowledged: "success",
  reviewed: "success",
};

/** 줄 안의 글자 버튼(제출 없이 닫기·다시 열기). 휴대폰에서는 44px 높이. */
const TEXT_ACTION_CLASS =
  "inline-flex h-11 items-center bg-plate-key px-3 text-ui font-medium text-foreground hover:bg-plate-key-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 md:fine-hover:h-8 touch:min-w-11";

type Editor =
  | { kind: "new-task"; group?: boolean }
  | { kind: "new-recurrence" }
  | { kind: "task"; id: string }
  | { kind: "recurrence"; id: string }
  | null;

export function AdminAssignmentsPanel({
  actorId,
  studentId,
  tasks,
  recurrences,
  referenceTime,
  returnTo,
  studentOptions = [],
  lessonGroup = null,
  initialCompose = null,
  composeReturnTo = null,
  composeForGroup = false,
  prepareOccurrences = false,
}: {
  /** 과제 폼 보관본(local draft)의 주인(관리자). */
  actorId: string;
  studentId: string;
  tasks: AssignmentTaskItem[];
  recurrences: AssignmentRecurrenceItem[];
  referenceTime: Date;
  returnTo: string;
  /** "다른 학생에게도 내기"에 보일 학생(지금 학생 포함). */
  studentOptions?: StudentOption[];
  /** 이 학생의 그룹레슨 그룹. 있으면 과제 만들기에 "받는 학생"이 나온다(캔버스 GroupLesson ③). */
  lessonGroup?: AssignmentLessonGroup | null;
  /** 다른 화면의 "과제 내기"로 왔을 때(`?compose=`) 처음부터 펼칠 폼(캔버스 AdminUx1123 ①). */
  initialCompose?: AssignmentComposeKind | null;
  /** 그 폼을 저장하거나 닫으면 돌아갈 화면. 다른 폼을 열면 이 화면에 머문다. */
  composeReturnTo?: string | null;
  /** 처음 펼친 과제 폼에서 받는 학생을 그룹 전체로 골라 둔다(`?recipients=group`). */
  composeForGroup?: boolean;
  /** 작업 탭(조회 중 회차를 만들지 않음)이면 정기 과제 머리 아래에 "이번 회차 만들기"를 둔다. */
  prepareOccurrences?: boolean;
}) {
  const router = useProgressRouter();
  const tab = useTabLocation();
  const scopeId = useId();
  const [editor, setEditorState] = useState<Editor>(
    initialCompose === "task" ? { kind: "new-task", group: composeForGroup } : initialCompose === "recurrence" ? { kind: "new-recurrence" } : null,
  );
  const [returnAfterCompose, setReturnAfterCompose] = useState(initialCompose ? composeReturnTo : null);
  const composeRequest = initialCompose ? JSON.stringify([initialCompose, composeReturnTo, composeForGroup]) : null;
  const [seenCompose, setSeenCompose] = useState(composeRequest);
  if (seenCompose !== composeRequest) {
    setSeenCompose(composeRequest);
    if (initialCompose) {
      setEditorState(initialCompose === "task" ? { kind: "new-task", group: composeForGroup } : { kind: "new-recurrence" });
      setReturnAfterCompose(composeReturnTo);
    }
  }
  // 주소의 `compose`·`returnTo`는 한 번만 쓴다. 새로고침·뒤로 오기에서 폼이 다시 펼쳐지지 않게 주소에서 뺀다(문서 이동 없음).
  useEffect(() => {
    if (!initialCompose || (tab && !tab.isCurrent())) return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has("compose")) return;
    url.searchParams.delete("compose");
    url.searchParams.delete("returnTo");
    url.searchParams.delete("recipients");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }, [initialCompose, tab]);
  const setEditor = (next: Editor) => {
    setReturnAfterCompose(null);
    setEditorState(next);
  };
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const taskConfirm = useConfirmAction<string>();
  const recurrenceConfirm = useConfirmAction<string>();
  const closeEditor = () => {
    if (returnAfterCompose && (!tab || tab.isCurrent())) router.push(returnAfterCompose);
    setEditor(null);
  };
  const afterSave = () => {
    if (returnAfterCompose && (!tab || tab.isCurrent())) router.push(returnAfterCompose);
    else router.refresh();
    setEditor(null);
  };

  const run = (work: () => Promise<AssignmentTaskMutationResult>) => {
    setError(null);
    startTransition(async () => {
      try {
        const result = await work();
        if (!result.success) setError(result.error);
        router.refresh();
      } catch {
        setError("변경 결과를 확인하지 못했습니다. 새로고침한 뒤 다시 시도해 주세요.");
      }
    });
  };

  const recurrenceTitles = new Map(recurrences.map((rule) => [rule.id, rule.title]));

  return (
    <div className="flex max-w-[880px] flex-col gap-8">
      {/* 다른 화면(전체 과제의 "과제 내기")에서 폼을 열고 왔으면 그 출발점으로 돌아가는 길을 둔다(C-11). 내거나 취소해도 그쪽으로 간다. */}
      {editor && returnAfterCompose ? (
        <Link
          href={returnAfterCompose}
          className="-mb-5 inline-flex h-11 items-center gap-1 self-start px-1 text-ui text-secondary-foreground hover:bg-plate-key hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-8"
        >
          <span aria-hidden="true">←</span>
          {returnAfterCompose.startsWith("/dashboard/admin/assignments") ? "과제 화면으로" : "이전 화면으로"}
        </Link>
      ) : null}
      <TaskActions active={editor?.kind} onChoose={(kind) => setEditor({ kind })} />
      {editor?.kind === "new-task" ? (
        <AssignmentTaskForm actorId={actorId} studentId={studentId} studentOptions={studentOptions} lessonGroup={lessonGroup} initialGroupAll={editor.group} onDone={afterSave} onCancel={closeEditor} />
      ) : null}
      {editor?.kind === "new-recurrence" ? (
        <AssignmentRecurrenceForm actorId={actorId} studentId={studentId} studentOptions={studentOptions} lessonGroup={lessonGroup} referenceTime={referenceTime} onDone={afterSave} onCancel={closeEditor} />
      ) : null}
      {error ? <p role="alert" className="text-ui text-destructive">{error}</p> : null}

      {recurrences.length > 0 ? (
        <LedgerSection labelledBy={`${scopeId}-recurrences`}>
          <LedgerSectionHeader id={`${scopeId}-recurrences`} title="정기 과제" count={recurrences.length} />
          {prepareOccurrences && recurrences.some((rule) => rule.pausedAt === null) ? <PrepareOccurrencesButton studentId={studentId} /> : null}
          <ul>
            {recurrences.map((rule) => {
              const paused = rule.pausedAt !== null;
              // 고치는 동안 멈춤·삭제는 규칙 version을 올려, 고치던 폼이 "다른 곳에서 바뀜"으로 저장을 막는다.
              const editingThis = editor?.kind === "recurrence" && editor.id === rule.id;
              return (
                <li key={rule.id} className={ASSIGNMENT_ROW}>
                  <div className={TASK_CONTENT}>
                    <span className={TASK_DESCRIPTION}>
                      <span className="break-words text-body font-medium">{rule.title}</span>
                      <span className="text-xs text-muted-foreground">
                        {describeRecurrenceSchedule(rule)} · {ASSIGNMENT_FORMAT_LABELS[rule.submissionFormat]}
                      </span>
                    </span>
                    <TaskStatus tone={paused ? "neutral" : "info"} label={paused ? "멈춤" : "진행 중"} />
                    <span className={TASK_BUTTONS}>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={isPending || editingThis}
                        title={editingThis ? "고치기를 저장하거나 닫은 뒤 바꿀 수 있습니다." : undefined}
                        onClick={() => run(() => setAssignmentRecurrencePaused(studentId, rule.id, !paused, rule.version))}
                        className="max-md:h-11"
                      >
                        {paused ? "다시 시작" : "멈추기"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`${rule.title} 정기 과제 고치기`}
                        aria-expanded={editingThis}
                        onClick={() => setEditor({ kind: "recurrence", id: rule.id })}
                        className={TASK_ICON_BUTTON}
                      >
                        <Pencil className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`${rule.title} 정기 과제 삭제`}
                        aria-expanded={recurrenceConfirm.value === rule.id}
                        disabled={isPending || editingThis}
                        onClick={(event) => recurrenceConfirm.request(event.currentTarget, rule.id)}
                        className={cn(TASK_ICON_BUTTON, "text-destructive hover:bg-destructive-muted hover:text-destructive")}
                      >
                        <Trash2 className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
                      </Button>
                    </span>
                  </div>
                  {paused ? (
                    <p className="text-xs text-muted-foreground">멈춘 동안에는 새 회차를 만들지 않습니다. 다시 시작하면 그때부터 회차를 만듭니다.</p>
                  ) : null}
                  {editingThis ? (
                    <AssignmentRecurrenceForm
                      key={`${rule.id}:${rule.version}`}
                      actorId={actorId}
                      studentId={studentId}
                      recurrence={rule}
                      referenceTime={referenceTime}
                      onDone={afterSave}
                      onCancel={closeEditor}
                    />
                  ) : null}
                  {recurrenceConfirm.value === rule.id ? (
                    <ConfirmPanel
                      confirm={recurrenceConfirm}
                      message="이 정기 과제를 삭제할까요? 아직 마감 전이고 제출이 없는 회차는 함께 지워지고, 지난 회차와 제출된 회차는 일반 과제로 남습니다."
                      confirmLabel="정기 과제 삭제"
                      pendingLabel="삭제 중..."
                      pending={isPending}
                      onConfirm={() => run(() => deleteAssignmentRecurrence(studentId, rule.id))}
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
        </LedgerSection>
      ) : null}

      <LedgerSection labelledBy={`${scopeId}-tasks`}>
        <TasksHeader id={`${scopeId}-tasks`} count={tasks.length} />
        {tasks.length === 0 ? (
          <p className="py-6 text-body text-muted-foreground">아직 낸 과제가 없습니다. 과제 내기나 정기 과제로 학생에게 과제를 보낼 수 있습니다.</p>
        ) : (
          <ul>
            {tasks.map((task) => {
              const status = getAssignmentTaskStatus(task, task.submission, referenceTime);
              const late = task.submission ? isLateSubmission(task.dueAt, task.submission.submittedAt) : false;
              const ruleTitle = task.recurrenceId ? recurrenceTitles.get(task.recurrenceId) : undefined;
              const meta = [
                formatAssignmentDue(task, referenceTime),
                ASSIGNMENT_FORMAT_LABELS[task.submissionFormat],
                task.recurrenceId ? "정기 회차" : task.occurrenceDate ? "지난 정기 회차" : null,
                late ? "늦은 제출" : null,
              ].filter(Boolean).join(" · ");
              return (
                <li key={task.id} id={assignmentTaskAnchorId(task.id)} className={cn(ASSIGNMENT_ROW, "scroll-mt-20")}>
                  <div className={TASK_CONTENT}>
                    <span className={TASK_DESCRIPTION}>
                      <span className="break-words text-body font-medium">{task.title}</span>
                      <span className="text-xs text-muted-foreground">
                        <span className="font-mono">{meta}</span>
                        {ruleTitle && ruleTitle !== task.title ? ` · ${ruleTitle}` : ""}
                      </span>
                    </span>
                    <TaskStatus tone={TASK_STATUS_TONE[status]} label={ASSIGNMENT_TASK_STATUS_LABELS[status]} />
                    <span className={TASK_BUTTONS}>
                      {task.submission ? (
                        <Link
                          href={`/dashboard/student/assignments/${encodeURIComponent(task.submission.id)}?returnTo=${encodeURIComponent(returnTo)}`}
                          className="inline-flex h-11 items-center gap-1 bg-plate-key px-3 text-ui font-medium text-foreground hover:bg-plate-key-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:fine-hover:h-8"
                        >
                          {task.submission.feedbackCount > 0 ? "제출·피드백 보기" : "제출 보고 피드백"} <span aria-hidden="true">→</span>
                        </Link>
                      ) : (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => run(() => (task.closedAt
                            ? reopenAssignmentTask(studentId, task.id)
                            : closeAssignmentTask(studentId, task.id)))}
                          className={TEXT_ACTION_CLASS}
                        >
                          {task.closedAt ? "다시 열기" : "제출 없이 닫기"}
                          <span className="sr-only"> — {task.title}</span>
                        </button>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`${task.title} 과제 고치기`}
                        aria-expanded={editor?.kind === "task" && editor.id === task.id}
                        onClick={() => setEditor({ kind: "task", id: task.id })}
                        className={TASK_ICON_BUTTON}
                      >
                        <Pencil className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`${task.title} 과제 삭제`}
                        aria-expanded={taskConfirm.value === task.id}
                        disabled={isPending}
                        onClick={(event) => taskConfirm.request(event.currentTarget, task.id)}
                        className={cn(TASK_ICON_BUTTON, "text-destructive hover:bg-destructive-muted hover:text-destructive")}
                      >
                        <Trash2 className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
                      </Button>
                    </span>
                  </div>
                  {editor?.kind === "task" && editor.id === task.id ? (
                    <AssignmentTaskForm key={`${task.id}:${task.version}`} actorId={actorId} studentId={studentId} task={task} onDone={afterSave} onCancel={closeEditor} />
                  ) : null}
                  {taskConfirm.value === task.id ? (
                    <ConfirmPanel
                      confirm={taskConfirm}
                      message={[
                        task.recurrenceId
                          ? "이 회차를 삭제할까요? 이 날짜의 회차는 다시 만들어지지 않고, 정기 과제의 다른 회차는 그대로입니다."
                          : "이 과제를 삭제할까요? 학생 과제 목록에서도 사라지며 되돌릴 수 없습니다.",
                        task.submission ? "학생의 제출과 피드백은 지워지지 않고 자유 제출로 남습니다." : null,
                      ].filter(Boolean).join(" ")}
                      confirmLabel={task.recurrenceId ? "회차 삭제" : "과제 삭제"}
                      pendingLabel="삭제 중..."
                      pending={isPending}
                      onConfirm={() => run(() => deleteAssignmentTask(studentId, task.id))}
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </LedgerSection>
    </div>
  );
}
