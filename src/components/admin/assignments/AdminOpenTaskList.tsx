/**
 * @file src/components/admin/assignments/AdminOpenTaskList.tsx
 * @description 관리자 전체 과제의 "아직 안 낸 과제" 목록(캔버스 FlowGaps1123 ①).
 * 줄을 누르면 학생 상세 과제 탭의 그 과제로 가고, 줄 끝에서 바로 제출 없이 닫거나 삭제한다.
 * 닫기는 학생 과제 탭에서 다시 열 수 있어 확인 없이 하고, 삭제는 되돌릴 수 없어 확인 영역을 연다.
 */
"use client";

import { useRef, useState, useTransition } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Ellipsis } from "lucide-react";
import Link from "next/link";
import { useTabRefresh } from "@/components/app-shell/tabs/tab-location";
import { ConfirmPanel, useConfirmAction } from "@/components/ui/confirm-action";
import {
  closeAssignmentTask,
  deleteAssignmentTask,
  type AssignmentTaskMutationResult,
} from "@/lib/actions/assignmentTasks";
import { STATUS_TONE_DOT_CLASS_NAMES, type PortalStatusTone } from "@/lib/portal-status";
import { cn } from "@/lib/utils";
import { ErrorText } from "@/components/ui/error-text";

export type AdminOpenTaskRow = {
  id: string;
  studentId: string;
  studentLabel: string;
  title: string;
  dueLabel: string | null;
  status: { tone: PortalStatusTone; label: string };
  /** 정기 과제 회차면 삭제 확인 문구가 달라진다. */
  recurring: boolean;
  href: string;
};

const ACTION_CLASS =
  "inline-flex h-11 items-center bg-plate-key px-3 text-ui font-medium text-foreground hover:bg-plate-key-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 md:fine-hover:h-8 touch:min-w-11";

function TaskMenu({ task, pending, onCloseTask, onDelete }: {
  task: AdminOpenTaskRow;
  pending: boolean;
  onCloseTask: () => void;
  onDelete: (trigger: HTMLButtonElement) => void;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const confirmOnClose = useRef(false);
  const itemClass = "flex min-h-11 cursor-pointer items-center px-3 text-ui outline-none data-[highlighted]:bg-plate-hi";
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          ref={triggerRef}
          type="button"
          disabled={pending}
          aria-label={`${task.studentLabel} ${task.title} 더 보기`}
          className="flex size-11 shrink-0 items-center justify-center text-secondary-foreground hover:bg-plate-key focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring @min-[680px]:hidden"
        >
          <Ellipsis className="size-4" aria-hidden="true" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          className="portal-menu z-50 w-40 bg-surface-elevated p-1 shadow-floating"
          onCloseAutoFocus={(event) => {
            // 메뉴의 초점 복귀가 끝날 때 확인을 연다. 취소·Esc는 더 보기로 돌아간다.
            if (confirmOnClose.current && triggerRef.current) {
              event.preventDefault();
              confirmOnClose.current = false;
              onDelete(triggerRef.current);
            }
          }}
        >
          <DropdownMenu.Item className={itemClass} disabled={pending} onSelect={onCloseTask}>
            제출 없이 닫기<span className="sr-only"> — {task.studentLabel} · {task.title}</span>
          </DropdownMenu.Item>
          <DropdownMenu.Item
            className={cn(itemClass, "text-destructive")}
            disabled={pending}
            onSelect={() => { confirmOnClose.current = true; }}
          >
            삭제<span className="sr-only"> — {task.studentLabel} · {task.title}</span>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function AdminOpenTaskList({ rows }: { rows: AdminOpenTaskRow[] }) {
  const refresh = useTabRefresh();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const deleteConfirm = useConfirmAction<string>();

  const run = (work: () => Promise<AssignmentTaskMutationResult>) => {
    setError(null);
    startTransition(async () => {
      try {
        const result = await work();
        if (!result.success) setError(result.error);
        refresh();
      } catch {
        setError("변경 결과를 확인하지 못했습니다. 새로고침한 뒤 다시 시도해 주세요.");
      }
    });
  };

  return (
    <>
      {error ? <ErrorText role="alert" className="mt-2 bg-destructive-muted px-3 py-2">{error}</ErrorText> : null}
      <ul className="@container">
        {rows.map((task) => (
          <li key={task.id} className="even:bg-row press-row">
            <div className="flex items-center gap-2">
              <Link
                href={task.href}
                className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5 px-3.5 py-3 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring @min-[680px]:h-13 @min-[680px]:flex-nowrap @min-[680px]:py-0"
              >
                <span className="min-w-0 basis-full truncate text-md font-medium @min-[680px]:flex-1 @min-[680px]:basis-auto @min-[680px]:text-body">{task.title}</span>
                <span className="truncate text-ui text-secondary-foreground @min-[680px]:order-first @min-[680px]:w-20 @min-[680px]:shrink-0">{task.studentLabel}</span>
                {task.dueLabel ? <span className="label-ko shrink-0 text-muted-foreground">{task.dueLabel}</span> : null}
                <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-ui text-secondary-foreground @min-[680px]:w-24">
                  <span aria-hidden="true" className={cn("size-1.5 shrink-0", STATUS_TONE_DOT_CLASS_NAMES[task.status.tone])} />
                  {task.status.label}
                </span>
              </Link>
              <TaskMenu
                task={task}
                pending={isPending}
                onCloseTask={() => run(() => closeAssignmentTask(task.studentId, task.id))}
                onDelete={(trigger) => deleteConfirm.request(trigger, task.id)}
              />
              <span className="hidden shrink-0 items-center gap-1 pr-2 touch:gap-2 @min-[680px]:flex">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => run(() => closeAssignmentTask(task.studentId, task.id))}
                  className={ACTION_CLASS}
                >
                  제출 없이 닫기<span className="sr-only"> — {task.studentLabel} · {task.title}</span>
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  aria-expanded={deleteConfirm.value === task.id}
                  onClick={(event) => deleteConfirm.request(event.currentTarget, task.id)}
                  className={cn(ACTION_CLASS, "bg-transparent text-destructive hover:bg-destructive-muted hover:text-destructive")}
                >
                  삭제<span className="sr-only"> — {task.studentLabel} · {task.title}</span>
                </button>
              </span>
            </div>
            {deleteConfirm.value === task.id ? (
              <ConfirmPanel
                className="mx-3.5 mb-3"
                confirm={deleteConfirm}
                message={task.recurring
                  ? `${task.studentLabel}의 ‘${task.title}’ 회차를 삭제할까요? 이 날짜의 회차는 다시 만들어지지 않고, 정기 과제의 다른 회차는 그대로입니다.`
                  : `${task.studentLabel}의 ‘${task.title}’ 과제를 삭제할까요? 학생 과제 목록에서도 사라지며 되돌릴 수 없습니다.`}
                confirmLabel={task.recurring ? "회차 삭제" : "과제 삭제"}
                pendingLabel="삭제 중..."
                pending={isPending}
                onConfirm={() => run(() => deleteAssignmentTask(task.studentId, task.id))}
              />
            ) : null}
          </li>
        ))}
      </ul>
    </>
  );
}
