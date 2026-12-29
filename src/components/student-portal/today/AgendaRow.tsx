import type { ReactNode } from "react";
import Link from "@/components/ui/app-link";
import { SkeletonText } from "@/components/ui/skeleton";
import { describeAgendaKind, type AgendaEntry } from "@/lib/student-today";
import { getUnifiedItemColor } from "@/lib/utils/unifiedItemUtils";
import { cn } from "@/lib/utils";
import { LEDGER_ROW_CLASS } from "./HomeSection";
import { WithinPageLink } from "./WithinPageLink";

const ROW_VARIANT_CLASS = {
  // 오늘: 44px(좁은 화면 48px) 행과 아래 선
  today: cn(LEDGER_ROW_CLASS, "min-h-12 py-2.5 md:h-11 md:min-h-0 md:py-0"),
  // 다가오는 일정: 선 없는 40px 행(좁은 화면은 터치 높이 48px)
  upcoming: "px-3.5 min-h-12 py-2.5 md:h-10 md:min-h-0 md:py-0 touch:min-h-11 text-foreground transition-colors duration-[var(--duration-fast)] press-row focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none",
} as const;

function agendaRowClass(variant: keyof typeof ROW_VARIANT_CLASS) {
  return cn("flex min-w-0 items-center gap-2.5 md:gap-3", ROW_VARIANT_CLASS[variant]);
}

export function UpcomingGroup({ headingId, title, children }: {
  headingId?: string;
  title: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col pt-3">
      <h3 id={headingId} className="mb-0.5 text-xs font-normal text-muted-foreground px-3.5">
        {title}
      </h3>
      <ol aria-labelledby={headingId}>{children}</ol>
    </div>
  );
}

export function AgendaPlaceholder({ variant }: { variant: keyof typeof ROW_VARIANT_CLASS }) {
  const row = (
    <li className={agendaRowClass(variant)}>
      <span className="w-11 shrink-0 text-xs leading-4"><SkeletonText className="w-9" /></span>
      <SkeletonText className="w-1/2" />
    </li>
  );
  if (variant === "today") return <ol>{row}</ol>;
  return [0, 1, 2].map((index) => (
    <UpcomingGroup key={index} title={<SkeletonText />}>{row}</UpcomingGroup>
  ));
}

/** 일정 한 줄: 시각 · 유형 색 점 · 제목 · 유형 이름. 노트는 문서로, 일정은 캘린더로 연결한다. */
export function AgendaRow({
  entry,
  when,
  calendarHref,
  returnTo,
  variant = "today",
}: {
  entry: AgendaEntry;
  when: string;
  calendarHref: string;
  returnTo: string;
  variant?: keyof typeof ROW_VARIANT_CLASS;
}) {
  const { item } = entry;
  const kind = describeAgendaKind(item);
  const title = item.title || "제목 없음";
  // 좁은 화면과 넓은 화면 모두 시각 · 점 · 제목 · 종류를 한 줄에 두고, 긴 제목은 말줄임한다.
  const className = agendaRowClass(variant);
  const content = (
    <>
      <span className="w-11 shrink-0 font-mono text-xs leading-4 tabular-nums text-muted-foreground">{when}</span>
      <span
        className="size-1.5 shrink-0"
        style={{ backgroundColor: getUnifiedItemColor(item) }}
        aria-hidden="true"
      />
      <span className={cn("min-w-0 flex-1 truncate", variant === "today" ? "text-md md:text-body" : "text-body")}>{title}</span>
      <span className="max-w-[6.5rem] shrink-0 truncate text-xs text-muted-foreground md:max-w-[9rem]">{kind}</span>
    </>
  );

  if (item.type === "NOTE") {
    return (
      <Link
        href={`/dashboard/notes/${encodeURIComponent(item.id)}?returnTo=${encodeURIComponent(returnTo)}`}
        className={className}
      >
        {content}
      </Link>
    );
  }
  return (
    <WithinPageLink href={calendarHref} className={className} aria-label={`${title}, ${kind}, ${when} — 캘린더에서 보기`}>
      {content}
    </WithinPageLink>
  );
}
