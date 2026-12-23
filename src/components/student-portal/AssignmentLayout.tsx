import { useId } from "react";
import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { SkeletonText } from "@/components/ui/skeleton";
import { PageFrame, PageHeader } from "@/components/ui/page-frame";
import { KEY_GHOST_CLASS } from "@/components/ui/plate";
import { SectionHeader } from "@/components/ui/section-header";
import { cn } from "@/lib/utils";


/** 과제 설명을 펼치는 면 없는 키. 줄 안에 색 상자를 또 두지 않는다. */
export function TaskBriefToggle({ open, controls, title, onToggle }: {
  open: boolean;
  controls?: string;
  title?: string;
  onToggle?: () => void;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={open ? controls : undefined}
      onClick={onToggle}
      className={cn("inline-flex h-11 items-center gap-1.5 px-2 text-ui text-secondary-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:fine-hover:h-8", KEY_GHOST_CLASS)}
    >
      과제 설명
      {title ? <span className="sr-only">: {title}</span> : null}
      <ChevronDown className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform duration-[var(--duration-fast)] motion-reduce:transition-none", open && "rotate-180")} strokeWidth={1.6} aria-hidden="true" />
    </button>
  );
}

/**
 * 과제 한 줄. 주 행동(제출하기·제출 수정·피드백 보기)은 폭과 내용에 관계없이 늘 제목 오른쪽 같은 자리에 온다.
 * 보조 조작(과제 설명·제출 보기)은 좁으면 제목 아래 줄, 넓으면 주 행동 왼쪽이다.
 */
export function TaskItem({ id, highlighted, title, primary, secondary, children }: {
  id?: string;
  highlighted?: boolean;
  title: ReactNode;
  primary?: ReactNode;
  secondary?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li
      id={id}
      className={cn(
        "@container flex scroll-mt-24 flex-col gap-3 px-3.5 py-3 outline-2 outline-offset-[6px] outline-transparent outline-solid transition-[outline-color] duration-[var(--duration-fast)] motion-reduce:transition-none",
        highlighted && "outline-foreground",
      )}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 @min-[600px]:flex @min-[600px]:gap-2">
        <span className="col-start-1 row-start-1 flex min-w-0 flex-1 flex-col gap-0.5">{title}</span>
        {secondary ? (
          <span className="col-span-2 row-start-2 -ml-2 flex items-center gap-1 -mb-2 @min-[600px]:mb-0 @min-[600px]:ml-0 @min-[600px]:shrink-0">{secondary}</span>
        ) : null}
        {primary ? <span className="col-start-2 row-start-1 flex shrink-0 justify-end">{primary}</span> : null}
      </div>
      {children}
    </li>
  );
}

export function ReceivedTasks({ empty, children }: { empty?: ReactNode; children?: ReactNode }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col">
      <SectionHeader title="받은 과제" titleId={headingId} action={empty ? null : <span className="text-muted-foreground">마감이 가까운 순</span>} />
      {empty ? <p className="px-3.5 py-3 text-body text-muted-foreground">{empty}</p> : <ul className="rows-alt flex flex-col">{children}</ul>}
    </section>
  );
}

/** 최근 제출·작성 상태와 관계없이 배치가 정해지는 부분. 폼과 초안 훅은 실제 과제 조회 후에만 붙인다. */
export function AssignmentLayout({ pageHeader, summary, children }: {
  pageHeader: boolean;
  summary: ReactNode;
  children: ReactNode;
}) {
  if (!pageHeader) {
    return (
      <div className="flex flex-col gap-5 md:gap-7">
        {summary ? <p className="text-body text-secondary-foreground">{summary}</p> : null}
        {children}
      </div>
    );
  }
  return (
    <PageFrame width="list">
      <PageHeader title="과제" description={summary} />
      {children}
    </PageFrame>
  );
}

export function AssignmentLoading() {
  return (
    <AssignmentLayout pageHeader summary={<SkeletonText className="w-52" />}>
      <ReceivedTasks>
        {[0, 1, 2, 3].map((index) => (
          <TaskItem
            key={index}
            title={(
              <>
                <span className="text-md md:text-body"><SkeletonText className="w-48" /></span>
                <span className="font-mono text-xs"><SkeletonText /></span>
              </>
            )}
            secondary={index % 2 ? <TaskBriefToggle open={false} /> : undefined}
            primary={<span className="flex h-11 items-center md:fine-hover:h-8"><SkeletonText className="w-16" /></span>}
          />
        ))}
      </ReceivedTasks>
    </AssignmentLayout>
  );
}
