"use client";

import { useRef, useState, type ReactNode } from "react";
import { getPrivateNoteRevisionContent } from "@/lib/actions/privateNotes";
import { RecordDetails } from "./DocumentRecordFrame";

/** 한 버전은 불변이다. 접었다 다시 열어도 이 행이 살아 있는 동안에는 같은 미리보기를 쓴다. */
export function NoteRevisionDetails({ noteId, revisionNumber, title }: {
  noteId: string;
  revisionNumber: number;
  title: string;
}) {
  const requested = useRef(false);
  const [preview, setPreview] = useState<ReactNode>();
  const [failed, setFailed] = useState(false);

  const load = async () => {
    if (requested.current) return;
    requested.current = true;
    setFailed(false);
    try {
      const [html, { RichTextContent }] = await Promise.all([
        getPrivateNoteRevisionContent(noteId, revisionNumber),
        import("@/components/editor/RichTextContent"),
      ]);
      if (html === null) {
        setPreview(<p role="status">이 버전을 찾을 수 없습니다. 이력을 새로고침해 주세요.</p>);
        return;
      }
      setPreview(<RichTextContent html={html} className="text-body text-secondary-foreground" />);
    } catch {
      setFailed(true);
    }
  };

  return (
    <RecordDetails summary={`저장된 내용 보기 — ${title}`} onOpen={load}>
      {failed ? (
        <div role="alert">
          저장된 내용을 불러오지 못했습니다.{" "}
          <button type="button" className="px-2 font-medium bg-plate-key text-foreground hover:bg-plate-key-hi" onClick={() => { requested.current = false; void load(); }}>
            다시 시도
          </button>
        </div>
      ) : preview ?? <p role="status">저장된 내용을 불러오는 중…</p>}
    </RecordDetails>
  );
}
