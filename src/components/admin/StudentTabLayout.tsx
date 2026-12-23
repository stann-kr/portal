import type { ReactNode } from "react";
import { FileText, Plus } from "lucide-react";
import { LESSON_NOTE_LINK_CLASS } from "@/lib/lesson-note-links";
import { STATUS_TONE_DOT_CLASS_NAMES, type PortalStatusTone } from "@/lib/portal-status";
import { ACCOUNT_BODY_CLASS, StudentAccountSection } from "./StudentAccountLayout";
import { StudentCalendarSection } from "./calendar-sync/StudentCalendarSection";
import { Button } from "@/components/ui/button";
import { ROW_ACTIONS_CLASS, ROW_ICON_PLACEHOLDER_CLASS } from "./RowActions";
import { LayoutLink } from "@/components/ui/layout-link";
import { SectionHeader } from "@/components/ui/section-header";
import { SkeletonCircle, SkeletonRows, SkeletonText } from "@/components/ui/skeleton";
import { LEDGER_ADD_ROW_CLASS, LEDGER_HEADER_LINK_CLASS, LEDGER_HEADER_NOTE_CLASS, LedgerSection, LedgerSectionHeader } from "@/components/student-portal/today/HomeSection";
import { cn } from "@/lib/utils";

export function OverviewColumns({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-5 md:flex-row md:flex-wrap md:items-start md:gap-x-14 md:gap-y-7">
      {children}
    </div>
  );
}

export function LessonColumn({ children }: { children: ReactNode }) {
  return <div className="flex min-w-0 flex-col gap-5 md:flex-[2_1_480px] md:gap-7">{children}</div>;
}

export function AccountColumn({ children }: { children: ReactNode }) {
  return <div className="flex min-w-0 flex-col gap-5 md:flex-[1_1_280px] md:gap-7">{children}</div>;
}

/** 띠 오른쪽 링크: 띠(36px) 안에서 누르는 높이 28px을 갖고, 글자는 띠 안 여백 선에 맞는다. */
export const HEADER_LINK_TARGET_CLASS = "hidden md:-mr-2 md:flex md:px-2 md:hover:bg-plate-key-hi md:fine-hover:h-7";

export function LessonsHeader({ scheduleHref, id = "lessons-heading" }: { scheduleHref?: string; id?: string }) {
  return (
    <LedgerSectionHeader
      id={id}
      title="레슨 일정"
      aside={<LayoutLink href={scheduleHref} className={cn(LEDGER_HEADER_LINK_CLASS, HEADER_LINK_TARGET_CLASS)}>캘린더에서 보기</LayoutLink>}
    />
  );
}

export const LESSON_LINE = "flex h-12 items-center gap-3 md:h-11 md:gap-3.5";

export const LESSON_DATE = "min-w-35 shrink-0 font-mono text-ui md:min-w-40";

export function AddLessonButton({ onAdd, id }: { onAdd?: () => void; id?: string }) {
  return (
    <button id={id} type="button" className={LEDGER_ADD_ROW_CLASS} onClick={onAdd}>
      <Plus className="size-4 md:size-3.5" strokeWidth={1.8} aria-hidden="true" />
      레슨 예약
    </button>
  );
}

export function LessonNoteLink({ href, label, existing }: { href?: string; label?: string; existing?: boolean }) {
  return (
    <LayoutLink href={href} aria-label={label} className={LESSON_NOTE_LINK_CLASS}>
      <FileText className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
      {existing === undefined ? <SkeletonText className="w-12" /> : existing ? "노트 열기" : "수업 노트"}
    </LayoutLink>
  );
}

export function OverviewLoading() {
  return (
    <OverviewColumns>
      <LessonColumn>
        <LedgerSection labelledBy="lessons-heading">
          <LessonsHeader />
          <ul>
            <SkeletonRows count={4} className="group px-3.5 even:bg-row">
              <div className={LESSON_LINE}>
                <span className={LESSON_DATE}><SkeletonText /></span>
                <span className="min-w-0 flex-1 truncate text-xs"><SkeletonText className="w-14" /></span>
                <LessonNoteLink />
                <span className={cn(ROW_ICON_PLACEHOLDER_CLASS, "max-md:hidden")} />
              </div>
            </SkeletonRows>
          </ul>
          <AddLessonButton />
        </LedgerSection>
      </LessonColumn>
      <AccountColumn>
        <StudentAccountSection />
        <StudentCalendarSection headingId="calendar-heading" studentId="" pending />
        <LedgerSection labelledBy="guide-access-heading">
          <LedgerSectionHeader id="guide-access-heading" title="가이드 열람" />
          <div className={ACCOUNT_BODY_CLASS}><SkeletonText /></div>
        </LedgerSection>
      </AccountColumn>
    </OverviewColumns>
  );
}

export const ASSIGNMENT_ROW = "flex flex-col gap-3 px-3.5 py-3 even:bg-row";
export const TASK_CONTENT = "flex flex-wrap items-center gap-x-3 gap-y-2";
export const TASK_DESCRIPTION = "flex min-w-0 flex-1 basis-60 flex-col gap-0.5";

export function TaskStatus({ tone, label }: { tone?: PortalStatusTone; label?: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-ui text-secondary-foreground">
      {tone ? <span aria-hidden="true" className={cn("size-1.5 shrink-0", STATUS_TONE_DOT_CLASS_NAMES[tone])} /> : <SkeletonCircle className="size-1.5" />}
      {label ?? <SkeletonText className="w-16" />}
    </span>
  );
}

/** 과제와 연결되지 않은 자유 제출 목록의 머리. 과제에 연결된 제출은 "낸 과제" 줄에서만 보인다. */
export function SubmittedTasksHeader({ count, id = "assignments-heading" }: { count?: number; id?: string }) {
  return (
    <LedgerSectionHeader
      id={id}
      title="제출 기록"
      count={count ?? <SkeletonText className="w-[1ch]" />}
      aside={<span className={LEDGER_HEADER_NOTE_CLASS}>과제 없이 낸 제출 · 최신순</span>}
    />
  );
}

export function TaskActions({ active, onChoose }: {
  active?: string;
  onChoose?: (kind: "new-task" | "new-recurrence") => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" onClick={() => onChoose?.("new-task")} aria-expanded={active === "new-task"} className="max-md:h-11">
        과제 내기
      </Button>
      <Button type="button" variant="outline" onClick={() => onChoose?.("new-recurrence")} aria-expanded={active === "new-recurrence"} className="max-md:h-11">
        정기 과제 만들기
      </Button>
    </div>
  );
}

export function TasksHeader({ count, id = "tasks-heading" }: { count?: number; id?: string }) {
  return (
    <LedgerSectionHeader
      id={id}
      title="낸 과제"
      count={count ?? <SkeletonText className="w-[1ch]" />}
      aside={<span className={LEDGER_HEADER_NOTE_CLASS}>마감이 가까운 순</span>}
    />
  );
}

export function AssignmentTabLoading() {
  return (
    <div className="flex max-w-[880px] flex-col gap-8">
      <TaskActions />
      <LedgerSection labelledBy="tasks-heading">
        <TasksHeader />
        <ul>
          <SkeletonRows count={4} className={ASSIGNMENT_ROW}>
            <div className={TASK_CONTENT}>
              <span className={TASK_DESCRIPTION}>
                <span className="text-body"><SkeletonText className="w-44" /></span>
                <span className="text-xs"><span className="font-mono"><SkeletonText /></span></span>
              </span>
              <TaskStatus />
              <span className={ROW_ACTIONS_CLASS}>
                <span className="inline-flex h-11 items-center text-ui md:fine-hover:h-8"><SkeletonText className="w-24" /></span>
                {[0, 1].map((action) => (
                  <span key={action} className={ROW_ICON_PLACEHOLDER_CLASS}>
                    <SkeletonCircle className="size-3.5" />
                  </span>
                ))}
              </span>
            </div>
          </SkeletonRows>
        </ul>
      </LedgerSection>
      {/* "제출 기록"(과제 없이 낸 제출)은 있을 때만 보이므로 기다리는 화면에는 두지 않는다(C-06). */}
    </div>
  );
}

export function DiggingDays({ headingId, count, children }: { headingId: string; count?: number; children: ReactNode }) {
  return (
    <section aria-labelledby={headingId} className="flex flex-col">
      <SectionHeader title="디깅한 날 · 피드백" titleId={headingId} count={count ?? <SkeletonText className="w-[1ch]" />} />
      {children}
    </section>
  );
}

export const DIGGING_TAB_BODY = "flex flex-col gap-5 md:gap-7";
export const DIGGING_DAY_ROW = "flex scroll-mt-24 flex-col gap-3 px-3.5 py-3 even:bg-row";
export const DIGGING_DAY_HEAD = "flex flex-wrap items-center gap-x-3 gap-y-1";
export const DIGGING_DAY_ACTION =
  "inline-flex h-11 items-center px-2 text-ui text-secondary-foreground hover:bg-plate-key hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 md:h-8";

export function PendingDiggingDay() {
  return (
    <DiggingDays headingId="digging-days">
      <ul className="flex flex-col">
        <li className={DIGGING_DAY_ROW}>
          <div className={DIGGING_DAY_HEAD}>
            <h3 className="text-body"><SkeletonText className="w-32" /></h3>
            <span className="font-mono text-xs"><SkeletonText className="w-36" /></span>
            <span className="flex-1" />
            <span className="flex items-center max-md:w-full max-md:justify-end">
              <span className={DIGGING_DAY_ACTION}><SkeletonText className="w-20" /></span>
            </span>
          </div>
        </li>
      </ul>
    </DiggingDays>
  );
}
