"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTabLocation, useTabRefresh } from "@/components/app-shell/tabs/tab-location";
import { useWorkDraftBudget } from "@/components/app-shell/tabs/note-mount-budget";
import { RichTextContent } from "@/components/editor/RichTextContent";
import { createFullEditorExtensions, FullEditor } from "@/components/editor/FullEditor";
import { formatCollabDocKey } from "@/lib/collab/doc-key";
import { collabDocHtml } from "@/lib/collab/client/doc-html";
import { COLLAB_META } from "@/lib/collab/client/seed";
import { useCollabDocument } from "@/lib/collab/client/useCollabDocument";

/**
 * 읽기 전용 실시간 노트(학생이 Stann의 노트를 볼 때). 같은 room에 읽기 토큰으로 붙어 입력과 커서를 바로 본다.
 * room이 아직 비어 있거나(작성자가 이 기능 이후 아직 열지 않음) 볼 수 없게 되면 마지막으로 본 내용을 정적으로 보여 준다.
 */
export type LiveNoteSource = {
  id: string;
  title: string;
  contentHtml: string;
  noteDate: Date | null;
  updatedAt: Date | null;
};

export type LiveCollabNote = {
  title: string;
  /** `YYYY-MM-DD` 또는 빈 값. */
  noteDate: string;
  /** 볼 수 없게 됨(휴지통·권한 변경). */
  missing: boolean;
  /** 열린 뒤 다른 사람의 입력이 들어온 마지막 시각(ms). */
  changedAt: number | null;
  body: React.ReactNode;
};

function toDateInputValue(value: Date | null): string {
  return value ? new Date(value).toISOString().slice(0, 10) : "";
}

/** 읽기 전용은 보낼 입력이 없어 언제든 연결을 내려도 된다. */
const releaseReadOnly = async () => true;

export function useLiveCollabNote(
  note: LiveNoteSource,
  onChanged?: (current: { title: string; contentHtml: string; noteDate: string }) => void,
  /** 상세 패널이면 감춰질 때 문서 자리를 먼저 내놓는다. */
  panel = false,
): LiveCollabNote {
  const key = formatCollabDocKey({ kind: "note", id: note.id });
  const extensionsRef = useRef<ReturnType<typeof createFullEditorExtensions> | null>(null);
  const getExtensions = useCallback(() => {
    extensionsRef.current ??= createFullEditorExtensions();
    return extensionsRef.current;
  }, []);
  // 작업 탭에서는 편집기와 같은 실시간 문서 예산을 쓴다. 자리를 내준 탭은 마지막으로 본 내용을 정적으로 보인다.
  const tab = useTabLocation();
  const foreground = tab?.visible ?? tab?.active ?? true;
  const { admission } = useWorkDraftBudget(tab ? key : null, foreground, releaseReadOnly, panel);
  const admitted = admission === "mounted";
  const request = useMemo(() => admitted ? { key } : null, [admitted, key]);
  const collab = useCollabDocument({
    foreground: tab ? foreground : undefined,
    request,
    storageKey: admitted ? key : null,
    user: { name: "", colorIndex: 0 },
    extensions: getExtensions,
    // 읽기 전용은 room에 시드를 넣지 않는다(쓰기 권한이 없어 서버가 거부한다).
    getSeed: () => null,
  });
  const [lastSeen, setLastSeen] = useState({
    title: note.title,
    noteDate: toDateInputValue(note.noteDate),
    contentHtml: note.contentHtml,
  });
  const [changedAt, setChangedAt] = useState<number | null>(null);
  const onChangedRef = useRef(onChanged);
  useEffect(() => {
    onChangedRef.current = onChanged;
  });

  useEffect(() => {
    const doc = collab.doc;
    if (!doc || !collab.ready) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let remoteAt: number | null = null;
    const capture = () => {
      timer = null;
      if (doc.isDestroyed) return;
      // 입력마다 다시 그리지 않도록 "마지막으로 바뀐 시각"도 내용과 함께 300ms에 한 번만 올린다.
      if (remoteAt !== null) setChangedAt(remoteAt);
      remoteAt = null;
      const meta = doc.getMap(COLLAB_META);
      const next = {
        title: typeof meta.get("title") === "string" ? (meta.get("title") as string) : "",
        noteDate: typeof meta.get("noteDate") === "string" ? (meta.get("noteDate") as string) : "",
        contentHtml: collabDocHtml(doc, getExtensions()),
      };
      setLastSeen(next);
      onChangedRef.current?.(next);
    };
    const handleUpdate = (_update: Uint8Array, origin: unknown) => {
      if (origin !== "seed") remoteAt = Date.now();
      if (!timer) timer = setTimeout(capture, 300);
    };
    capture();
    doc.on("update", handleUpdate);
    return () => {
      doc.off("update", handleUpdate);
      if (timer) clearTimeout(timer);
    };
  }, [collab.doc, collab.ready, getExtensions]);

  // 관리자가 학생 편집을 다시 열면 연결이 쓰기 토큰으로 다시 붙는다. 그때 화면을 서버에서 다시 받아 편집 화면으로 바꾼다.
  const refresh = useTabRefresh();
  const previousModeRef = useRef(collab.mode);
  useEffect(() => {
    const previous = previousModeRef.current;
    previousModeRef.current = collab.mode;
    if (previous === "read" && collab.mode === "write") refresh();
  }, [collab.mode, refresh]);
  useEffect(() => { if (tab) collab.provider?.setForeground(foreground); }, [collab.provider, foreground, tab]);

  const missing = collab.status === "denied" || collab.status === "trashed";
  const collaboration = useMemo(
    () => (collab.doc ? { doc: collab.doc, awareness: collab.provider?.awareness ?? null, user: collab.user } : null),
    [collab.doc, collab.provider, collab.user],
  );
  const body = admitted && collab.ready && !missing && collaboration ? (
    <FullEditor
      collaboration={collaboration}
      disabled
      ariaLabel="노트 내용"
      variant="page"
      minHeight="0"
    />
  ) : (
    <RichTextContent html={lastSeen.contentHtml} />
  );
  return {
    title: lastSeen.title || note.title,
    noteDate: lastSeen.noteDate,
    missing,
    changedAt,
    body,
  };
}
