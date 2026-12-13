import type { ReactNode } from "react";
import { ActiveTabRow } from "@/components/ui/active-tab-row";
import { LayoutLink } from "@/components/ui/layout-link";
import { SkeletonText } from "@/components/ui/skeleton";
import { TabPendingMark } from "@/components/ui/tab-pending-mark";
import { buildArchivedStudentHref, type ArchivedRecordTab } from "@/lib/archived-student-routes";
import { cn } from "@/lib/utils";
import { ArchivedRecordRow } from "./ArchivedRecordRow";
import { ArchivedNotice } from "./ArchivedStudentBanner";

export const TABS: { key: ArchivedRecordTab; label: string; empty: string }[] = [
  { key: "notes", label: "노트", empty: "노트가 없습니다." },
  { key: "assignments", label: "과제", empty: "제출한 과제가 없습니다." },
  { key: "qna", label: "Q&A", empty: "질문이 없습니다." },
  { key: "digging", label: "디깅", empty: "디깅 기록이 없습니다." },
];

const BREADCRUMB_LINK_CLASS =
  "inline-flex items-center rounded-sm text-muted-foreground touch:min-h-11 touch:min-w-11 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function ArchivedDetailLayout({ activeTab, student, counts, banner, children }: {
  activeTab: ArchivedRecordTab;
  student?: { id: string; name: string };
  counts?: Record<ArchivedRecordTab, number>;
  banner?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="px-5 pb-8 pt-4 md:px-[clamp(20px,4.5vw,64px)] md:pb-20 md:pt-10">
      <div className="flex max-w-[880px] flex-col gap-4 md:mx-auto md:gap-6">
        <nav aria-label="위치" className="hidden items-center gap-1.5 text-xs md:flex">
          <LayoutLink href={student ? "/dashboard/admin?section=students" : undefined} className={BREADCRUMB_LINK_CLASS}>학생</LayoutLink>
          <span aria-hidden="true" className="text-faint">/</span>
          <LayoutLink href={student ? "/dashboard/admin/students/archived" : undefined} className={BREADCRUMB_LINK_CLASS}>수강 종료한 학생</LayoutLink>
        </nav>

        <header className="flex flex-col gap-2.5">
          <h1 className="break-words text-xl font-semibold tracking-title text-foreground md:text-2xl md:tracking-display">{student?.name ?? <SkeletonText className="w-28" />}</h1>
          {banner ?? <ArchivedNotice archivedLabel={<SkeletonText className="w-10" />} />}
        </header>

        <div className="flex flex-col">
          <ActiveTabRow active={activeTab} label="기록" className="scroll-row flex gap-5 touch:gap-3 overflow-x-auto border-b border-border text-body">
            {TABS.map(({ key, label }) => {
              const isActive = key === activeTab;
              return (
                <LayoutLink
                  key={key}
                  href={student ? buildArchivedStudentHref(student.id, key) : undefined}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "relative flex h-11 shrink-0 items-center whitespace-nowrap rounded-sm transition-colors duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none touch:min-w-11 touch:justify-center md:fine-hover:h-9",
                    isActive
                      ? "font-medium text-foreground after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {label}
                  {!student || isActive ? null : <TabPendingMark />}
                  <span className="ml-1.5 font-mono text-xs font-normal tabular-nums text-muted-foreground">
                    <span className="sr-only">, </span>
                    {counts?.[key] ?? <SkeletonText className="w-[1ch]" />}
                    <span className="sr-only">개</span>
                  </span>
                </LayoutLink>
              );
            })}
          </ActiveTabRow>


          {children ?? (
            <ul className="flex flex-col">
              {[0, 1, 2].map((index) => (
                <ArchivedRecordRow key={index} title={<SkeletonText className="w-44" />} meta={<SkeletonText className="w-10" />}>
                  {null}
                </ArchivedRecordRow>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
