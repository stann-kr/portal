import type { ReactNode } from "react";
import { SkeletonText } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export const BRIEF_CONTENT = "-mt-1 px-3.5 pb-3 text-body leading-[22px] text-secondary-foreground";

export function AssignmentBriefFrame({ open, className, children }: {
  open: boolean;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <details open={open} className={cn("group rounded-lg border border-border", className)}>
      <summary className="min-h-11 cursor-pointer rounded-lg px-3.5 py-3 text-ui font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        Stann의 과제 설명
      </summary>
      {children ?? <div className={BRIEF_CONTENT}><SkeletonText className="w-2/3" /></div>}
    </details>
  );
}
