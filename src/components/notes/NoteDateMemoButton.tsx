"use client";

import { useId, useLayoutEffect, useMemo, useState } from "react";
import { usePaneControls } from "@/components/app-shell/panes/pane-controls";
import { REFERENCE_PANE_ID } from "@/components/app-shell/panes/PaneHeader";
import type { NoteMemoConfig } from "@/components/lesson/DatedMemoSlot";
import { Button } from "@/components/ui/button";
import { validNoteMemoDate } from "@/lib/note-memo-date";

export function NoteDateMemoButton({ config, studentId, noteId }: {
  config: NoteMemoConfig;
  studentId: string;
  noteId: string | null;
}) {
  const owner = useId();
  const [instance] = useState(() => ({}));
  const controls = usePaneControls();
  const bind = controls?.bindMemo;
  const date = config.dateState?.candidate || config.initialHead?.date || config.defaultDate || "";
  const { groupId, members } = config;
  const context = useMemo(() => noteId ? { noteId, groupId } : { newNoteStudentId: studentId, groupId }, [noteId, groupId, studentId]);
  const binding = useMemo(() => ({
    owner, instance,
    anchor: noteId ? `/dashboard/notes/${encodeURIComponent(noteId)}` : `/dashboard/admin/students/${encodeURIComponent(studentId)}/notes/new`,
    context,
    members,
    date,
  }), [owner, instance, noteId, studentId, context, members, date]);
  useLayoutEffect(() => bind?.(binding), [bind, binding]);
  if (!controls || !members.length || !validNoteMemoDate(date)) return null;
  const attached = controls.memoOwner === owner;
  const recovery = controls.recovery;
  const canRestore = recovery?.anchor === binding.anchor && members.some((member) => member.studentId === recovery.studentId);
  return (
    <>
      <Button type="button" size="sm" variant="outline" className="min-h-11 md:fine-hover:min-h-8"
        aria-controls={attached ? REFERENCE_PANE_ID : undefined} aria-expanded={attached && controls.referenceVisible}
        onClick={(event) => controls.openMemo(binding, event.currentTarget)}>
        {attached ? "옆 메모 보기" : "날짜 메모 옆에 열기"}
      </Button>
      {canRestore && !attached ? (
        <div className="flex flex-wrap gap-2 bg-panel p-2">
          <Button type="button" size="sm" variant="outline" onClick={(event) => controls.openMemo(binding, event.currentTarget, recovery)}>
            옆 화면 다시 열기
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={controls.dismissRecovery}>제안 닫기</Button>
        </div>
      ) : null}
    </>
  );
}
