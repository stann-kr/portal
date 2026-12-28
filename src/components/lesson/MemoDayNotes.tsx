"use client";

import Link from "@/components/ui/app-link";
import { useEffect, useId, useState } from "react";
import { Button, buttonClassName } from "@/components/ui/button";
import { PRESS_ROW_CLASS } from "@/components/ui/plate";
import { getMemoDayNotes } from "@/lib/actions/lesson-notes";
import { formatKst } from "@/lib/kst-format";
import { safeReturnPath } from "@/lib/safe-return-path";
import { cn } from "@/lib/utils";

export function MemoDayNotes({ studentId, date, returnTo }: {
  studentId: string;
  date: string;
  returnTo: string;
}) {
  return <MemoDayNotesForDate key={JSON.stringify([studentId, date])} studentId={studentId} date={date} returnTo={returnTo} />;
}

function MemoDayNotesForDate({ studentId, date, returnTo }: Parameters<typeof MemoDayNotes>[0]) {
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState(false);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<Awaited<ReturnType<typeof getMemoDayNotes>>>();
  const listId = useId();
  useEffect(() => {
    let current = true;
    void getMemoDayNotes(studentId, date, page).then(
      (value) => { if (current) setResult(value); },
      () => { if (current) setResult(null); },
    );
    return () => { current = false; };
  }, [date, page, retry, studentId]);

  const back = encodeURIComponent(safeReturnPath(returnTo, "/dashboard/admin/memos"));
  const noteHref = (noteId: string) => `/dashboard/notes/${encodeURIComponent(noteId)}?returnTo=${back}`;
  if (result && page === 0 && !result.hasMore && result.notes.length <= 1) {
    const href = result.notes[0]
      ? noteHref(result.notes[0].id)
      : `/dashboard/admin/students/${encodeURIComponent(studentId)}/notes/new?date=${date}&returnTo=${back}`;
    return <Link href={href} className={buttonClassName({ variant: "outline", className: "self-start" })}>이 날 노트</Link>;
  }
  const go = (next: number) => { setResult(undefined); setPage(next); };
  return (
    <div className="flex min-w-0 flex-col items-start gap-1.5">
      <Button type="button" variant="outline" aria-controls={listId} aria-expanded={open} pending={page === 0 && result === undefined && !open}
        onClick={() => setOpen((value) => !value)}>이 날 노트</Button>
      <div id={listId} hidden={!open} className="w-full bg-row">
        {result === undefined ? <p role="status" className="p-3 text-ui">노트를 불러오는 중…</p> : result === null ? (
          <Button type="button" variant="ghost" onClick={() => { setResult(undefined); setRetry((value) => value + 1); }}>노트 다시 불러오기</Button>
        ) : (
          <>
            <ul aria-label="이 날 노트 목록">
              {result.notes.map((note) => (
                <li key={note.id}>
                  <Link href={noteHref(note.id)} className={cn(PRESS_ROW_CLASS, "flex min-h-11 flex-wrap items-baseline gap-x-2 gap-y-0.5 px-3 py-2 text-ui focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring")}>
                    <span className="shrink-0 text-muted-foreground">{note.groupId ? "그룹" : "개인"}</span>
                    <span className="min-w-0 flex-1 break-words">{note.title}</span>
                    {note.updatedAt ? <span className="text-muted-foreground">{formatKst(note.updatedAt, { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" })} 수정</span> : null}
                  </Link>
                </li>
              ))}
            </ul>
            {page > 0 || result.hasMore ? (
              <div className="flex gap-2 p-2">
                <Button type="button" variant="ghost" disabled={page === 0} onClick={() => go(page - 1)}>이전 10건</Button>
                <Button type="button" variant="ghost" disabled={!result.hasMore} onClick={() => go(page + 1)}>다음 10건</Button>
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
