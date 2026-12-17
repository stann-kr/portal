import Link from "next/link";
import { RichTextContent } from "@/components/editor/RichTextContent";
import { Button } from "@/components/ui/button";
import type { NoteReferenceSnapshot } from "@/lib/actions/noteReferences";
import { formatKstClock, formatKstDot } from "@/lib/kst-format";
import { formatNoteLongDate } from "./note-display";

export function NoteReferencePane({ snapshot }: { snapshot: NoteReferenceSnapshot }) {
  return (
    <article className="min-w-0">
      <div className="grid min-w-0 gap-2 pb-4">
        <h3 className="break-words text-xl font-semibold">{snapshot.title || "제목 없음"}</h3>
        <p className="break-words text-ui text-muted-foreground">
          {snapshot.studentName ? `${snapshot.studentName} · ` : ""}{formatNoteLongDate(snapshot.noteDate ?? snapshot.createdAt)}
        </p>
        <p className="text-xs text-muted-foreground">
          저장된 버전 · <time dateTime={snapshot.updatedAt.toISOString()}>{formatKstDot(snapshot.updatedAt)} {formatKstClock(snapshot.updatedAt)}</time>
        </p>
        <div>
          <Button asChild variant="outline" size="sm" className="min-h-11 md:fine-hover:min-h-8">
            <Link prefetch={false} href={`/dashboard/notes/${encodeURIComponent(snapshot.id)}`}>이 노트로 이동</Link>
          </Button>
        </div>
      </div>
      <RichTextContent html={snapshot.contentHtml} className="pane-reference-body" />
    </article>
  );
}
