import type { ReactNode } from "react";
import { SkeletonText } from "@/components/ui/skeleton";

export const PAGE_EDITOR_CLASS = "group/editor relative flex flex-col bg-background";
export const PAGE_EDITOR_FOOTER_CLASS = "mt-6 flex min-h-9 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-muted pt-3 text-xs text-muted-foreground";

export function documentEditorHeight(creating?: boolean) {
  return creating ? "320px" : "50dvh";
}

/** 새 문서·기존 문서의 본문 높이와 서식·저장 상태가 오는 줄을 유지한다. */
export function DocumentEditorPending({ creating, children }: { creating?: boolean; children?: ReactNode }) {
  return (
    <div className={PAGE_EDITOR_CLASS}>
      <div style={{ minHeight: documentEditorHeight(creating) }}>
        {children ?? (
          <div className="flex flex-col py-1 text-base leading-7">
            {["w-3/4", "w-full", "w-4/5", "w-[94%]", "w-2/3"].map((width) => (
              <span key={width}><SkeletonText className={width} /></span>
            ))}
          </div>
        )}
      </div>
      <div className={PAGE_EDITOR_FOOTER_CLASS}>
        <SkeletonText className="w-24" />
        <SkeletonText className="w-16" />
      </div>
    </div>
  );
}
