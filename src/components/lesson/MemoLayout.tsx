import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { LayoutLink } from "@/components/ui/layout-link";
import { PageFrame, PageHeader } from "@/components/ui/page-frame";
import { LIST_FILTER_BAR_CLASS } from "@/components/notes/list-filter-bar";
import { buttonClassName } from "@/components/ui/button";
import { SkeletonText } from "@/components/ui/skeleton";
import { LEDGER_ROW_CLASS, LedgerSection, LedgerSectionHeader } from "@/components/student-portal/today/HomeSection";
import { dayNumberFromKey } from "@/lib/assignment-recurrence";
import { cn } from "@/lib/utils";
import { formatMemoDate, shiftMemoDateKey } from "./memo-date";
import { FIELD_SURFACE_CLASS } from "@/components/ui/input";

export const CHIP_CLASS = cn(
  "inline-flex h-9 items-center touch:min-h-11 touch:min-w-11 gap-1.5 bg-plate-key px-3 text-ui text-secondary-foreground transition-colors duration-[var(--duration-fast)]",
  "hover:bg-plate-key-hi hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
  // 지금 고른 학생은 뒤집어 보인다(패밀리룩 칩).
  "aria-[current=true]:bg-foreground aria-[current=true]:font-medium aria-[current=true]:text-background",
);

export function MemoPage({ children }: { children: ReactNode }) {
  return (
    <PageFrame>
        <PageHeader title="메모" description="나만 보기 · 학생에게 보이지 않음" />
        {children}
    </PageFrame>
  );
}

export function MemoEntry({ href, current, date, label, children }: {
  href?: string;
  current?: boolean;
  date?: ReactNode;
  label?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li>
      <LayoutLink
        href={href}
        aria-current={current ? "true" : undefined}
        className={cn(LEDGER_ROW_CLASS, "flex min-w-0 items-center gap-3 py-3 aria-[current=true]:bg-selected")}
      >
        {date ? (
          <span className="label-ko w-18 shrink-0 text-muted-foreground">{date}</span>
        ) : null}
        {label ? <span className="max-w-[38%] shrink-0 truncate text-ui font-medium">{label}</span> : null}
        <span className="line-clamp-2 min-w-0 break-words text-ui @min-[600px]:line-clamp-1 text-muted-foreground">{children}</span>
      </LayoutLink>
    </li>
  );
}

function EntriesLoading({ recent = false }: { recent?: boolean }) {
  return (
    <ul>
      {Array.from({ length: recent ? 3 : 1 }, (_, index) => (
        <MemoEntry
          key={index}
          date={recent ? <SkeletonText className="w-14" /> : undefined}
          label={<SkeletonText className="w-14" />}
        >
          <SkeletonText className="w-36" />
        </MemoEntry>
      ))}
    </ul>
  );
}

export function MemoLayout({ date, today, data }: {
  date: string;
  today: string;
  data?: {
    lessonCount: number;
    dayCount: number;
    onDate: (date: string) => void;
    href: (next: { date: string }) => string;
    students: ReactNode;
    editor: ReactNode;
    day: ReactNode;
    recent: ReactNode;
    recentTitle: string;
    recentCount: number;
    recentAside: ReactNode;
  };
}) {
  const count = <SkeletonText className="w-[1ch]" />;
  return (
    <div className="@container flex flex-col gap-5 md:gap-7">
      <div className={cn(LIST_FILTER_BAR_CLASS, "max-md:flex-nowrap max-md:gap-1")}>
        <p className="inline-flex min-w-0 flex-wrap items-center text-ui text-secondary-foreground max-md:text-xs">
          {/* 오늘이면 빨간 램프(빨강은 오늘·지금·현재 위치에만). */}
          {date === today ? <span aria-hidden="true" className="mr-2 size-2 shrink-0 bg-highlight" /> : null}
          <span className="font-medium text-foreground">{formatMemoDate(date)}</span>
          {/* 구분점은 앞말에 붙여, 좁은 화면에서 줄이 나뉘어도 다음 줄이 점으로 시작하지 않는다. */}
          <span>{date === today ? "\u00a0· 오늘" : null}<span className="text-muted-foreground">&nbsp;·&nbsp;</span></span>
          <span className="tabular-nums text-muted-foreground">레슨 {data?.lessonCount ?? count}명<span className="max-md:hidden"> · 메모 {data?.dayCount ?? count}</span></span>
        </p>
        <div className="ml-auto flex shrink-0 items-center md:gap-1 md:touch:gap-2">
          <LayoutLink href={data?.href({ date: shiftMemoDateKey(date, -1) })} aria-label="전날" className={buttonClassName({ variant: "ghost", size: "icon" })}>
            <ChevronLeft className="size-4" strokeWidth={1.8} aria-hidden="true" />
          </LayoutLink>
          <label className="inline-flex items-center">
            <span className="sr-only">메모 날짜</span>
            <input
              id="admin-memo-date"
              type="date"
              value={date}
              onChange={(event) => {
                if (dayNumberFromKey(event.target.value) !== null) data?.onDate(event.target.value);
              }}
              className={cn(FIELD_SURFACE_CLASS, "h-9 px-2 text-ui tabular-nums touch:h-11 touch:text-base max-md:w-[132px] max-md:px-1.5")}
            />
          </label>
          <LayoutLink href={data?.href({ date: shiftMemoDateKey(date, 1) })} aria-label="다음 날" className={buttonClassName({ variant: "ghost", size: "icon" })}>
            <ChevronRight className="size-4" strokeWidth={1.8} aria-hidden="true" />
          </LayoutLink>
          {date !== today ? (
            <LayoutLink href={data?.href({ date: today })} className={buttonClassName({ variant: "ghost", size: "sm" })}>오늘</LayoutLink>
          ) : null}
        </div>
      </div>

      <nav aria-label="학생 고르기" className="flex flex-col gap-2">
        {data ? data.students : (
          <div className="flex flex-wrap items-center gap-1.5 touch:gap-2">
            {[0, 1, 2].map((i) => <span key={i} className={CHIP_CLASS}><SkeletonText className="w-14" /></span>)}
          </div>
        )}
      </nav>
      {data ? data.editor : <p className="text-body"><SkeletonText className="w-64" /></p>}
      <div className="grid gap-5 md:gap-7 @min-[600px]:grid-cols-2">
        <LedgerSection labelledBy="admin-memo-day-heading">
          <LedgerSectionHeader id="admin-memo-day-heading" title="이 날 남긴 메모" count={data?.dayCount ?? count} />
          {data ? data.day : <EntriesLoading />}
        </LedgerSection>
        <LedgerSection labelledBy="admin-memo-recent-heading">
          <LedgerSectionHeader id="admin-memo-recent-heading" title={data?.recentTitle ?? "최근 메모"} count={data?.recentCount ?? count} aside={data?.recentAside} />
          {data ? data.recent : <EntriesLoading recent />}
        </LedgerSection>
      </div>
    </div>
  );
}

export function MemoLoading({ today, date }: { today: string; date: string }) {
  return <MemoPage><MemoLayout today={today} date={date} /></MemoPage>;
}
