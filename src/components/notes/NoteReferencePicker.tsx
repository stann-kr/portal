"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { Columns2 } from "lucide-react";
import { usePaneControls } from "@/components/app-shell/panes/pane-controls";
import { REFERENCE_PANE_ID } from "@/components/app-shell/panes/PaneHeader";
import { Button } from "@/components/ui/button";
import { PRESS_ROW_CLASS } from "@/components/ui/plate";
import { listNoteReferences, type NoteReferencePage, type NoteReferenceSource } from "@/lib/actions/noteReferences";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useTabLocation } from "@/components/app-shell/tabs/tab-location";
import { workSnapshotHref } from "@/lib/work-note-links";
import { formatKstDot } from "@/lib/kst-format";
import { cn } from "@/lib/utils";

export function NoteReferenceButton({ source, scopeKey }: { source: NoteReferenceSource; scopeKey: string }) {
  const controls = usePaneControls();
  const tab = useTabLocation();
  if (tab && controls?.workReferences && controls.openWorkBeside) {
    return <WorkReferenceButton key={scopeKey} source={source} visible={tab.visible ?? tab.active}
      choose={(id) => controls.openWorkBeside?.(workSnapshotHref(id, source), tab.tabId)} />;
  }
  return <LegacyReferenceButton source={source} scopeKey={scopeKey} />;
}

function WorkReferenceButton({ source, visible, choose }: {
  source: NoteReferenceSource;
  visible: boolean;
  choose: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<NoteReferencePage | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const sequence = useRef(0);
  if (open && !visible) setOpen(false);
  const load = async (cursor: NoteReferencePage["next"] = null) => {
    const request = ++sequence.current;
    setPending(true);
    setFailed(false);
    try {
      const result = await listNoteReferences(source, cursor);
      if (request !== sequence.current) return;
      if (result.status !== "ok") { setFailed(true); return; }
      const data = result.data;
      setPage((previous) => cursor && previous ? { rows: [...previous.rows, ...data.rows], next: data.next } : data);
    } catch {
      if (request === sequence.current) setFailed(true);
    } finally {
      if (request === sequence.current) setPending(false);
    }
  };
  return (
    <Dialog open={visible && open} onOpenChange={(next) => {
      setOpen(next);
      if (next) { setPage(null); void load(); }
      else { ++sequence.current; setPending(false); }
    }}>
      <DialogTrigger asChild>
        <Button type="button" size="sm" variant="outline" className="min-h-11 md:fine-hover:min-h-8">
          <Columns2 className="size-4" aria-hidden="true" />옆에 열기
        </Button>
      </DialogTrigger>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader><DialogTitle>지난 노트</DialogTitle></DialogHeader>
        {failed ? <Button type="button" variant="outline" onClick={() => void load()}>지난 노트 다시 확인</Button> : null}
        {pending && !page ? <p role="status">지난 노트를 불러오는 중…</p> : null}
        <NoteReferencePicker page={page} pending={pending} onChoose={(id) => {
          ++sequence.current;
          setOpen(false);
          choose(id);
        }} onMore={() => { if (page?.next) void load(page.next); }} />
      </DialogContent>
    </Dialog>
  );
}

function LegacyReferenceButton({ source, scopeKey }: { source: NoteReferenceSource; scopeKey: string }) {
  const owner = useId();
  const controls = usePaneControls();
  const open = controls?.open;
  const update = controls?.update;
  const unmount = controls?.unmount;
  const currentId = source.kind === "note" ? source.noteId : null;
  const studentId = source.kind === "new" ? source.studentId : null;
  const groupId = source.kind === "new" ? source.groupId : null;
  useLayoutEffect(() => {
    const next = currentId
      ? { kind: "note" as const, noteId: currentId }
      : studentId ? { kind: "new" as const, studentId, groupId } : null;
    if (next) update?.({ owner, scopeKey, source: next });
  }, [currentId, studentId, groupId, update, owner, scopeKey]);
  useLayoutEffect(() => () => unmount?.(owner), [unmount, owner]);

  if (!open) return null;
  const attached = controls.activeOwner === owner;
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="min-h-11 scroll-mt-[calc(var(--app-topbar-height)+0.75rem)] md:fine-hover:min-h-8"
      aria-expanded={attached && controls.referenceVisible}
      aria-controls={attached ? REFERENCE_PANE_ID : undefined}
      onClick={(event) => open({ owner, scopeKey, source }, event.currentTarget)}
    >
      <Columns2 className="size-4" aria-hidden="true" />
      {attached ? "옆 노트 보기" : "옆에 열기"}
    </Button>
  );
}

export function NoteReferencePicker({ page, pending, onChoose, onMore }: {
  page: NoteReferencePage | null;
  pending: boolean;
  onChoose: (noteId: string) => void;
  onMore: () => void;
}) {
  const [requestedMore, setRequestedMore] = useState(false);
  if (!page) return null;
  if (!page.rows.length) return <p className="text-ui text-muted-foreground" role="status">열 수 있는 지난 개인 노트가 없습니다.</p>;
  return (
    <>
      <ul className="rows-alt">
        {page.rows.map((row) => (
          <li key={row.id}>
            <button
              type="button"
              className={cn(PRESS_ROW_CLASS, "grid min-h-11 w-full min-w-0 gap-1 px-3 py-2.5 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring")}
              onClick={() => onChoose(row.id)}
            >
              <span className="break-words text-ui font-medium">{row.title || "제목 없음"}</span>
              <span className="text-xs text-muted-foreground">
                {row.studentName ? `${row.studentName} · ` : ""}{formatKstDot(row.noteDate ?? row.createdAt)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {page.next || requestedMore ? (
        <Button type="button" variant="outline" size="sm" aria-disabled={pending || !page.next} onClick={() => {
          if (pending || !page.next) return;
          setRequestedMore(true);
          onMore();
        }} className="mt-3 min-h-11 aria-disabled:opacity-50 md:fine-hover:min-h-8">
          {page.next ? "더 보기" : "마지막 노트까지 표시됨"}
        </Button>
      ) : null}
    </>
  );
}
