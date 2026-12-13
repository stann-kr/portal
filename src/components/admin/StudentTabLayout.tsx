import type { ReactNode } from "react";
import { FileText, Plus } from "lucide-react";
import { LESSON_NOTE_LINK_CLASS } from "@/lib/lesson-note-links";
import { STATUS_TONE_DOT_CLASS_NAMES, type PortalStatusTone } from "@/lib/portal-status";
import { StudentAccountSection } from "./StudentAccountLayout";
import { Button, buttonClassName } from "@/components/ui/button";
import { LayoutLink } from "@/components/ui/layout-link";
import { SectionHeader } from "@/components/ui/section-header";
import { SkeletonCircle, SkeletonRows, SkeletonText } from "@/components/ui/skeleton";
import { LEDGER_ADD_ROW_CLASS, LEDGER_HEADER_LINK_CLASS, LEDGER_HEADER_NOTE_CLASS, LedgerSection, LedgerSectionHeader } from "@/components/student-portal/today/HomeSection";
import { cn } from "@/lib/utils";

export function OverviewColumns({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-6 md:flex-row md:flex-wrap md:items-start md:gap-x-14 md:gap-y-10">
      {children}
    </div>
  );
}

export function LessonColumn({ children }: { children: ReactNode }) {
  return <div className="flex min-w-0 flex-col gap-6 md:flex-[2_1_480px] md:gap-10">{children}</div>;
}

export function AccountColumn({ children }: { children: ReactNode }) {
  return <div className="flex min-w-0 flex-col gap-6 md:flex-[1_1_280px] md:gap-10">{children}</div>;
}

export function LessonsHeader({ scheduleHref }: { scheduleHref?: string }) {
  return (
    <LedgerSectionHeader
      id="lessons-heading"
      title="레슨 일정"
      aside={<LayoutLink href={scheduleHref} className={cn(LEDGER_HEADER_LINK_CLASS, "hidden md:flex")}>캘린더에서 보기</LayoutLink>}
    />
  );
}

export const LESSON_LINE = "flex h-12 items-center gap-3 md:h-11 md:gap-3.5 md:px-1";

/**
 * 목록 행 끝의 수정·삭제 아이콘 버튼: 마우스가 있는 넓은 화면만 32px·행 hover/focus 때 보임. 터치는 44px, 모바일은 위쪽 막대
 * 더 보기의 "레슨·커리큘럼 편집"(`?edit=1`)일 때만 보임(MobileAdminStudentDetail 보드는 행에 아이콘이 없다).
 */
export const ROW_ICON_BUTTON_CLASS =
  "size-11 shrink-0 rounded-touch opacity-100 transition-opacity md:rounded-md md:fine-hover:size-8 md:fine-hover:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 aria-expanded:opacity-100";

export const LESSON_DATE = "min-w-35 shrink-0 font-mono text-ui md:min-w-40";

export function AddLessonButton({ onAdd }: { onAdd?: () => void }) {
  return (
    <button id="lesson-add-trigger" type="button" className={LEDGER_ADD_ROW_CLASS} onClick={onAdd}>
      <Plus className="size-4 md:size-3.5" strokeWidth={1.8} aria-hidden="true" />
      레슨 추가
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
            <SkeletonRows count={4} className="group border-b border-muted">
              <div className={LESSON_LINE}>
                <span className={LESSON_DATE}><SkeletonText /></span>
                <span className="min-w-0 flex-1 truncate text-xs"><SkeletonText className="w-14" /></span>
                <LessonNoteLink />
                <span className={cn(ROW_ICON_BUTTON_CLASS, "max-md:hidden")} />
              </div>
            </SkeletonRows>
          </ul>
          <AddLessonButton />
        </LedgerSection>
      </LessonColumn>
      <AccountColumn>
        <StudentAccountSection />
        <LedgerSection labelledBy="guide-access-heading">
          <LedgerSectionHeader id="guide-access-heading" title="가이드" />
          <div className="mt-3"><SkeletonText /></div>
        </LedgerSection>
      </AccountColumn>
    </OverviewColumns>
  );
}

export const ASSIGNMENT_ROW = "flex flex-col gap-3 border-b border-muted py-3 md:px-1";
export const TASK_CONTENT = "flex flex-wrap items-center gap-x-3 gap-y-2";
export const TASK_DESCRIPTION = "flex min-w-0 flex-1 basis-60 flex-col gap-0.5";
export const TASK_BUTTONS = "flex shrink-0 items-center gap-1 touch:gap-2";
export const TASK_ICON_BUTTON = "-my-1 shrink-0 max-md:size-11";

export function TaskStatus({ tone, label }: { tone?: PortalStatusTone; label?: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-ui text-secondary-foreground">
      {tone ? <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", STATUS_TONE_DOT_CLASS_NAMES[tone])} /> : <SkeletonCircle className="size-1.5" />}
      {label ?? <SkeletonText className="w-16" />}
    </span>
  );
}

export function SubmittedTasksHeader({ count }: { count?: number }) {
  return (
    <LedgerSectionHeader
      id="assignments-heading"
      title="제출 기록"
      count={count ?? <SkeletonText className="w-[1ch]" />}
      aside={<span className={LEDGER_HEADER_NOTE_CLASS}>최신순</span>}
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

export function TasksHeader({ count }: { count?: number }) {
  return (
    <LedgerSectionHeader
      id="tasks-heading"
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
              <span className={TASK_BUTTONS}>
                <span className="inline-flex h-11 items-center text-ui md:fine-hover:h-8"><SkeletonText className="w-24" /></span>
                {[0, 1].map((action) => (
                  <span key={action} className={buttonClassName({ variant: "ghost", size: "icon", className: TASK_ICON_BUTTON })}>
                    <SkeletonCircle className="size-3.5" />
                  </span>
                ))}
              </span>
            </div>
          </SkeletonRows>
        </ul>
      </LedgerSection>
      <LedgerSection labelledBy="assignments-heading">
        <SubmittedTasksHeader />
        <ul><SkeletonRows className="flex min-h-15 items-center border-b border-muted py-2 md:px-1" /></ul>
      </LedgerSection>
    </div>
  );
}

export function DiggingDays({ headingId, count, children }: { headingId: string; count?: number; children: ReactNode }) {
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <SectionHeader title="디깅한 날 · 피드백" titleId={headingId} count={count ?? <SkeletonText className="w-[1ch]" />} />
      {children}
    </section>
  );
}

export const DIGGING_TAB_BODY = "flex flex-col gap-8";
export const DIGGING_DAY_ROW = "flex scroll-mt-24 flex-col gap-3 border-b border-muted py-3";
export const DIGGING_DAY_HEAD = "flex flex-wrap items-center gap-x-3 gap-y-1";
export const DIGGING_DAY_ACTION =
  "inline-flex h-11 items-center rounded-sm px-2 text-ui text-secondary-foreground underline-offset-[3px] hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 md:h-8";

export function PendingDiggingDay() {
  return (
    <DiggingDays headingId="digging-days">
      <ul className="flex flex-col">
        <li className={DIGGING_DAY_ROW}>
          <div className={DIGGING_DAY_HEAD}>
            <h3 className="text-body"><SkeletonText className="w-32" /></h3>
            <span className="font-mono text-xs"><SkeletonText className="w-36" /></span>
            <span className="flex-1" />
            <span className="-mr-2 flex items-center">
              <span className={DIGGING_DAY_ACTION}><SkeletonText className="w-20" /></span>
            </span>
          </div>
        </li>
      </ul>
    </DiggingDays>
  );
}
