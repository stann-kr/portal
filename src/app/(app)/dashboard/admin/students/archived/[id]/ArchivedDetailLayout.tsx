import type { ReactNode } from "react";
import { ActiveTabRow } from "@/components/ui/active-tab-row";
import { LayoutLink } from "@/components/ui/layout-link";
import { BackLink, PageFrame, PageHeader } from "@/components/ui/page-frame";
import { SkeletonText } from "@/components/ui/skeleton";
import { TabPendingMark } from "@/components/ui/tab-pending-mark";
import { buildArchivedStudentHref, type ArchivedRecordTab } from "@/lib/archived-student-routes";
import { cn } from "@/lib/utils";
import { ArchivedRecordRow } from "./ArchivedRecordRow";
import { ArchivedNotice } from "./ArchivedStudentBanner";

export const TABS: { key: ArchivedRecordTab; label: string; empty: string }[] = [
  { key: "notes", label: "노트", empty: "노트가 없습니다." },
  { key: "assignments", label: "과제", empty: "제출한 과제가 없습니다." },
  { key: "digging", label: "디깅", empty: "디깅 기록이 없습니다." },
  { key: "qna", label: "1:1 질문", empty: "질문이 없습니다." },
];

export function ArchivedDetailLayout({ activeTab, student, counts, banner, children, mode = "archived" }: {
  mode?: "archived" | "member" | "self";
  activeTab: ArchivedRecordTab;
  student?: { id: string; name: string };
  counts?: Record<ArchivedRecordTab, number>;
  banner?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <PageFrame width="list" back={mode !== "self"}>
        <PageHeader
          back={mode === "self" ? undefined : mode === "member"
            ? <BackLink href="/dashboard/admin/students/members">커뮤니티 멤버</BackLink>
            : <BackLink href={student ? "/dashboard/admin/students/archived" : undefined}>수강 종료한 학생</BackLink>}
          title={mode === "self" ? "지난 기록" : student?.name ?? <SkeletonText className="w-28" />}
        />
        {mode !== "self" ? <div className="flex flex-col gap-2.5">
          {banner ?? <ArchivedNotice archivedLabel={<SkeletonText className="w-10" />} />}
        </div> : null}

        <div className="flex flex-col">
          <ActiveTabRow active={activeTab} label="기록" className="sm:scroll-row max-sm:flex-wrap flex gap-5 touch:gap-3 sm:overflow-x-auto text-body">
            {TABS.map(({ key, label }) => {
              const isActive = key === activeTab;
              return (
                <LayoutLink
                  key={key}
                  href={mode === "self" ? `/dashboard/records?tab=${key}` : mode === "member" && student
                    ? `/dashboard/admin/students/members/${encodeURIComponent(student.id)}?tab=${key}`
                    : student ? buildArchivedStudentHref(student.id, key) : undefined}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "relative flex h-11 shrink-0 items-center whitespace-nowrap transition-colors duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none touch:min-w-11 touch:justify-center md:fine-hover:h-9",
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
    </PageFrame>
  );
}
