import type { ReactNode } from "react";
import { Plus } from "lucide-react";
import { ADMIN_ASSIGNMENTS_HREF, ADMIN_DIGGING_HREF } from "@/components/app-shell/navigation";
import { NotesStudentFilter } from "@/components/notes/NotesStudentFilter";
import { LEDGER_HEADER_NOTE_CLASS, LEDGER_ROW_CLASS, LedgerSection, LedgerSectionHeader } from "@/components/student-portal/today/HomeSection";
import { buttonClassName } from "@/components/ui/button";
import { LayoutLink } from "@/components/ui/layout-link";
import { PRESS_ROW_CLASS } from "@/components/ui/plate";
import { SkeletonRows, SkeletonText } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export const SUBMISSION_ROW = cn(
  LEDGER_ROW_CLASS,
  "flex flex-wrap items-center gap-x-3 gap-y-0.5 py-3 @min-[680px]:h-13 @min-[680px]:flex-nowrap @min-[680px]:py-0",
);
/** 디깅 줄: 확인 키가 링크 밖 형제라 줄 색(줄무늬·hover)은 li가 갖는다. 키가 그 줄의 판 톤을 물려받아 줄보다 진하다. */
export const DIGGING_ITEM = cn(PRESS_ROW_CLASS, "relative even:bg-row");
export const DIGGING_ROW = cn(
  "px-3.5 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
  "flex flex-wrap items-center gap-x-3 gap-y-0.5 py-3 md:h-13 md:flex-nowrap md:py-0",
);

const SECTIONS = {
  "admin-pending-heading": ["피드백 대기", "오래된 제출 순"],
  "admin-open-heading": ["아직 안 낸 과제", "마감이 가까운 순"],
  "admin-reviewed-heading": ["최근 확인한 제출", "최근 30일"],
  "admin-digging-waiting-heading": ["피드백 전", "최근 디깅한 날 순"],
  "admin-digging-done-heading": ["피드백·확인한 날", null],
} as const;

export function ActivitySection({ id, count, children }: {
  id: keyof typeof SECTIONS;
  count?: number;
  children?: ReactNode;
}) {
  const [title, note] = SECTIONS[id];
  const digging = id.startsWith("admin-digging");
  return (
    <LedgerSection labelledBy={id}>
      <LedgerSectionHeader
        id={id}
        title={title}
        count={count ?? <SkeletonText className="w-[1ch]" />}
        aside={note ? <span className={cn(LEDGER_HEADER_NOTE_CLASS, "hidden md:inline")}>{note}</span> : null}
      />
      {count === undefined ? (
        <ul>
          <SkeletonRows className={digging ? cn(DIGGING_ITEM, DIGGING_ROW) : SUBMISSION_ROW}>
            <span className={digging ? "basis-full text-md md:flex-1 md:basis-auto" : "basis-full text-md @min-[680px]:flex-1 @min-[680px]:basis-auto"}>
              <SkeletonText className="w-48" />
            </span>
            <span className="text-ui"><SkeletonText className="w-20" /></span>
          </SkeletonRows>
        </ul>
      ) : children}
    </LedgerSection>
  );
}

type ActivityData = {
  students: readonly { id: string; label: string }[];
  selectedStudentId: string | null;
  compose?: { href: string; label: string };
  totals: [number, number, number];
};

/** 관리자 과제·디깅 목록. 필터 쿠키는 실제 조회가 끝난 화면만 기록한다. */
export function ActivityLayout({ kind, data, children }: {
  kind: "assignments" | "digging";
  data?: ActivityData;
  children?: ReactNode;
}) {
  const assignments = kind === "assignments";
  const metrics = assignments ? ["피드백 대기", "마감 지남", "아직 안 냄"] : ["피드백 전", "최근 7일 트랙", "디깅한 날"];
  const { students = [], selectedStudentId = null, compose } = data ?? {};
  return (
    <div className="px-5 pb-8 pt-6 md:px-[clamp(20px,4.5vw,64px)] md:pb-20 md:pt-14">
      <div className={cn("flex max-w-[1080px] flex-col gap-5 md:mx-auto md:gap-7", assignments && "@container")}>
        <header className="flex flex-wrap items-end justify-between gap-4 max-md:sr-only">
          <h1 className="text-display font-semibold tracking-display text-foreground">{assignments ? "과제" : "디깅"}</h1>
          {assignments ? <LayoutLink href={compose?.href} aria-label={compose?.label} className={buttonClassName({ className: "hidden md:inline-flex" })}>
            <Plus className="size-3.5" strokeWidth={1.8} aria-hidden="true" />과제 내기
          </LayoutLink> : null}
        </header>

        <div className="flex flex-wrap items-center justify-between gap-3 md:bg-panel md:py-1.5 md:pl-1.5 md:pr-3.5">
          <NotesStudentFilter pending={!data} action={assignments ? ADMIN_ASSIGNMENTS_HREF : ADMIN_DIGGING_HREF} students={students} selectedStudentId={selectedStudentId} query="" remember={data ? kind : undefined} />
          <dl className="flex flex-wrap gap-x-6 gap-y-1 text-ui">
            {metrics.map((label, index) => (
              <div key={label} className="flex gap-2">
                <dt className="label-ko self-center text-muted-foreground">{label}</dt>
                <dd className={cn("font-mono font-medium tabular-nums", data && data.totals[index] > 0 && (assignments ? index === 1 && "text-destructive" : index === 0 && "text-warning"))}>{data?.totals[index] ?? <SkeletonText className="w-[1ch]" />}</dd>
              </div>
            ))}
          </dl>
        </div>

        {data ? children : assignments ? (
          <>
            <ActivitySection id="admin-pending-heading" />
            <ActivitySection id="admin-open-heading" />
            <ActivitySection id="admin-reviewed-heading" />
          </>
        ) : (
          <>
            <ActivitySection id="admin-digging-waiting-heading" />
            <ActivitySection id="admin-digging-done-heading" />
          </>
        )}
      </div>
    </div>
  );
}
