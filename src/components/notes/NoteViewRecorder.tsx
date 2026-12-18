"use client";

import { useEffect, useRef } from "react";
import { useTabLocation } from "@/components/app-shell/tabs/tab-location";
import { recordNoteView } from "@/lib/actions/noteViews";

/**
 * 학생이 노트를 연 때를 남긴다(관리자만 보는 "학생 열람", 0044). 화면에는 아무것도 그리지 않는다.
 * 미리 받기(prefetch)로는 남지 않도록 실제로 그려진 뒤에만 부른다. 실패해도 노트 보기는 그대로다.
 */
export function NoteViewRecorder({ noteId }: { noteId: string }) {
  const tab = useTabLocation();
  const visible = tab ? tab.visible ?? tab.active : true;
  const recorded = useRef<string | null>(null);
  useEffect(() => {
    if (!visible) return;
    const record = () => {
      if (document.hidden || recorded.current === noteId) return;
      recorded.current = noteId;
      void recordNoteView(noteId).catch(() => undefined);
    };
    record();
    document.addEventListener("visibilitychange", record);
    return () => document.removeEventListener("visibilitychange", record);
  }, [noteId, visible]);
  return null;
}
