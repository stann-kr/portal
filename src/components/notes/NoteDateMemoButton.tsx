"use client";

import { useId, useLayoutEffect, useMemo, useState } from "react";
import { usePaneControls } from "@/components/app-shell/panes/pane-controls";
import { REFERENCE_PANE_ID } from "@/components/app-shell/panes/PaneHeader";
import type { NoteMemoConfig } from "@/components/lesson/DatedMemoSlot";
import { Button } from "@/components/ui/button";
import { validNoteMemoDate } from "@/lib/note-memo-date";
import { useTabLocation } from "@/components/app-shell/tabs/tab-location";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { workDayMemoHref } from "@/lib/work-note-links";

export function NoteDateMemoButton({ config, studentId, noteId }: {
  config: NoteMemoConfig;
  studentId: string;
  noteId: string | null;
}) {
  const controls = usePaneControls();
  const tab = useTabLocation();
  if (tab && controls?.workMemos && controls.openWorkBeside) {
    return <WorkDateMemoButton config={config} studentId={studentId} noteId={noteId} visible={tab.visible ?? tab.active}
      open={(href) => controls.openWorkBeside?.(href, tab.tabId)} />;
  }
  return <LegacyDateMemoButton config={config} studentId={studentId} noteId={noteId} />;
}

function WorkDateMemoButton({ config, studentId, noteId, visible, open }: {
  config: NoteMemoConfig;
  studentId: string;
  noteId: string | null;
  visible: boolean;
  open: (href: string) => void;
}) {
  const [choosing, setChoosing] = useState(false);
  if (!visible && choosing) setChoosing(false);
  const date = config.dateState?.candidate || config.initialHead?.date || config.defaultDate || "";
  if (!config.members.length || !validNoteMemoDate(date)) return null;
  const context = noteId ? { noteId, groupId: config.groupId } : { newNoteStudentId: studentId, groupId: config.groupId };
  const choose = (id: string) => { setChoosing(false); open(workDayMemoHref(id, date, context)); };
  if (!config.groupId) return (
    <Button type="button" size="sm" variant="outline" className="min-h-11 md:fine-hover:min-h-8"
      onClick={() => choose(config.members[0]!.studentId)}>날짜 메모 옆에 열기</Button>
  );
  return (
    <Dialog open={visible && choosing} onOpenChange={setChoosing}>
      <DialogTrigger asChild>
        <Button type="button" size="sm" variant="outline" className="min-h-11 md:fine-hover:min-h-8">날짜 메모 옆에 열기</Button>
      </DialogTrigger>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader><DialogTitle>날짜 메모 학생 선택</DialogTitle></DialogHeader>
        <ul className="rows-alt">
          {config.members.map((member) => <li key={member.studentId}>
            <Button type="button" variant="ghost" className="min-h-11 w-full justify-start" onClick={() => choose(member.studentId)}>{member.name}</Button>
          </li>)}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

function LegacyDateMemoButton({ config, studentId, noteId }: { config: NoteMemoConfig; studentId: string; noteId: string | null }) {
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
  const openMemo = controls?.openMemo;
  if (!controls || !openMemo || !members.length || !validNoteMemoDate(date)) return null;
  const attached = controls.memoOwner === owner;
  const recovery = controls.recovery;
  const canRestore = recovery?.anchor === binding.anchor && members.some((member) => member.studentId === recovery.studentId);
  return (
    <>
      <Button type="button" size="sm" variant="outline" className="min-h-11 md:fine-hover:min-h-8"
        aria-controls={attached ? REFERENCE_PANE_ID : undefined} aria-expanded={attached && controls.referenceVisible}
        onClick={(event) => openMemo(binding, event.currentTarget)}>
        {attached ? "옆 메모 보기" : "날짜 메모 옆에 열기"}
      </Button>
      {canRestore && !attached ? (
        <div className="flex flex-wrap gap-2 bg-panel p-2">
          <Button type="button" size="sm" variant="outline" onClick={(event) => openMemo(binding, event.currentTarget, recovery)}>
            옆 화면 다시 열기
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={controls.dismissRecovery}>제안 닫기</Button>
        </div>
      ) : null}
    </>
  );
}
