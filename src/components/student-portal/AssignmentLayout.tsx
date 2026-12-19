import { useId } from "react";
import type { ReactNode } from "react";
import { SkeletonText } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { AssignmentBriefFrame } from "./AssignmentBriefFrame";

export function TaskItem({ id, highlighted, head, children }: {
  id?: string;
  highlighted?: boolean;
  head: ReactNode;
  children: ReactNode;
}) {
  return (
    <li
      id={id}
      className={cn(
        "flex scroll-mt-24 flex-col gap-3 bg-panel px-3.5 py-3 outline-2 outline-offset-[6px] outline-transparent outline-solid transition-[outline-color] duration-[var(--duration-fast)] motion-reduce:transition-none",
        highlighted && "outline-foreground",
      )}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {head}
      </div>
      {children}
    </li>
  );
}

export function ReceivedTasks({ children }: { children: ReactNode }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col">
      <div className="flex min-h-11 items-center justify-between gap-4 bg-muted px-3.5 md:min-h-9">
        <h2 id={headingId} className="text-ui font-semibold text-foreground">받은 과제</h2>
        <span className="text-xs text-muted-foreground">마감이 가까운 순</span>
      </div>
      <ul className="mt-0.5 flex flex-col gap-0.5">
        {children}
      </ul>
    </section>
  );
}

/** 최근 제출·작성 상태와 관계없이 배치가 정해지는 부분. 폼과 초안 훅은 실제 과제 조회 후에만 붙인다. */
export function AssignmentLayout({ pageHeader, summary, children }: {
  pageHeader: boolean;
  summary: ReactNode;
  children: ReactNode;
}) {
  const body = (
    <div className={cn("flex flex-col gap-7 md:gap-8", pageHeader && "max-w-[880px] md:mx-auto")}>
      {pageHeader ? (
        <header className="flex flex-col gap-1">
          <h1 className="text-mobile-title font-semibold tracking-display md:text-display">과제</h1>
          {summary ? <p className="text-body text-secondary-foreground">{summary}</p> : null}
        </header>
      ) : summary ? (
        <p className="text-body text-secondary-foreground">{summary}</p>
      ) : null}

      {children}
    </div>
  );

  return pageHeader ? (
    <div className="px-5 pb-8 pt-6 md:px-[clamp(20px,4.5vw,64px)] md:pb-20 md:pt-14">{body}</div>
  ) : body;
}

export function AssignmentLoading() {
  return (
    <AssignmentLayout pageHeader summary={<SkeletonText className="w-52" />}>
      <ReceivedTasks>
        {[0, 1, 2, 3].map((index) => (
          <TaskItem
            key={index}
            head={
              <>
                <span className="flex min-w-0 flex-1 basis-60 flex-col gap-0.5">
                  <span className="text-md md:text-body"><SkeletonText className="w-48" /></span>
                  <span className="font-mono text-xs"><SkeletonText /></span>
                </span>
                <SkeletonText className="w-16" />
                <span className="flex h-11 items-center md:h-8"><SkeletonText className="w-20" /></span>
              </>
            }
          >
            <AssignmentBriefFrame open={false} />
          </TaskItem>
        ))}
      </ReceivedTasks>
    </AssignmentLayout>
  );
}
