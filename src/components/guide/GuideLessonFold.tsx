"use client";

import { useLayoutEffect, useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { RichTextContent } from "@/components/editor/RichTextContent";
import { GUIDE_REVEAL_EVENT } from "@/components/guide/GuideFigureViewer";
import type { GuideFold } from "@/lib/guide-lesson";
import { cn } from "@/lib/utils";

/** 레슨 보기에서 접히는 소제목 하나. 안의 문단으로 이동하면 저절로 펼친다. */
export function GuideLessonFold({ fold, defaultOpen }: { fold: GuideFold; defaultOpen: boolean }) {
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(defaultOpen);
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const reveal = () => setOpen(true);
    root.addEventListener(GUIDE_REVEAL_EVENT, reveal);
    return () => root.removeEventListener(GUIDE_REVEAL_EVENT, reveal);
  }, []);
  return (
    <div ref={rootRef} data-guide-fold="">
      <h3 data-block-id={fold.blockId ?? undefined} className="bg-row">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className="press-row flex min-h-11 w-full items-center justify-between gap-3 px-3.5 text-left text-body font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          {fold.title}
          <ChevronDown className={cn("size-4 shrink-0", open && "rotate-180")} strokeWidth={1.6} aria-hidden="true" />
        </button>
      </h3>
      <div id={id} hidden={!open} className="px-3.5 pb-5 pt-3">
        <RichTextContent html={fold.bodyHtml} />
      </div>
    </div>
  );
}
