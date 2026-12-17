import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { SkeletonText } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export const BRIEF_CONTENT = "-mt-1 px-3.5 pb-3 text-body leading-[22px] text-secondary-foreground";

export function AssignmentBriefFrame({ open, className, children }: {
  open: boolean;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <details open={open} className={cn("group bg-row", className)}>
      {/* 패밀리룩: 브라우저 삼각 표시 대신 오른쪽 꺾쇠(공개 레슨 캘린더 접기와 같은 모양). */}
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-3 text-ui font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        Stann의 과제 설명
        <ChevronDown className="size-3.5 shrink-0 text-muted-foreground transition-transform duration-[var(--duration-fast)] group-open:rotate-180 motion-reduce:transition-none" strokeWidth={1.6} aria-hidden="true" />
      </summary>
      {children ?? <div className={BRIEF_CONTENT}><SkeletonText className="w-2/3" /></div>}
    </details>
  );
}
