/**
 * @file src/components/admin/StudentDetailTabs.tsx
 * @description 학생 상세 탭(AdminStudentDetail 보드): 개요 · 과제 · 디깅 · 노트 · Q&A.
 * 개요·과제·디깅·Q&A는 `?tab=`, 노트는 학생 스페이스 노트 화면(검색·표/목록)이 canonical이다.
 */
import { LayoutLink } from "@/components/ui/layout-link";
import { SkeletonText } from "@/components/ui/skeleton";
import { TabPendingMark } from "@/components/ui/tab-pending-mark";
import { ActiveTabRow } from "@/components/ui/active-tab-row";
import { cn } from "@/lib/utils";
import {
  buildAdminStudentDetailHref,
  type StudentDetailTab,
} from "@/lib/student-space-routes";

const TABS: { key: StudentDetailTab; label: string }[] = [
  { key: "overview", label: "개요" },
  { key: "assignments", label: "과제" },
  { key: "digging", label: "디깅" },
  { key: "notes", label: "노트" },
  { key: "qna", label: "Q&A" },
];

export function buildAdminStudentNotesHref(studentId: string): string {
  return `/dashboard/admin/students/${encodeURIComponent(studentId)}/notes`;
}

interface StudentDetailTabsProps {
  studentId?: string;
  activeTab: StudentDetailTab;
  /** 탭 옆 처리할 일 수(과제: 피드백 대기, Q&A: 미답변 질문). 0이면 숫자를 두지 않는다. */
  counts?: Partial<Record<StudentDetailTab, number>>;
  className?: string;
}

const COUNT_LABELS: Partial<Record<StudentDetailTab, string>> = {
  assignments: "피드백 대기",
  qna: "미답변 질문",
};

export function StudentDetailTabs({ studentId, activeTab, counts, className }: StudentDetailTabsProps) {
  return (
    <ActiveTabRow
      active={activeTab}
      label="학생 상세"
      className={cn("scroll-row flex gap-5 overflow-x-auto border-b border-border text-body touch:gap-3 md:fine-hover:gap-6", className)}
    >
      {TABS.map(({ key, label }) => {
        const isActive = activeTab === key;
        const count = counts?.[key] ?? 0;
        return (
          <LayoutLink
            key={key}
            href={!studentId ? undefined : key === "notes" ? buildAdminStudentNotesHref(studentId) : buildAdminStudentDetailHref(studentId, key)}
            aria-current={isActive ? "page" : undefined}
            // 밑줄은 막대(after)로 긋는다. 둥근 모서리에 안쪽 그림자로 그으면 탭이 소수점 위치에 놓일 때 양옆에 이음선이 보인다.
            className={cn(
              "relative flex h-11 shrink-0 items-center whitespace-nowrap rounded-sm transition-colors duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none touch:min-w-11 touch:justify-center md:fine-hover:h-auto md:py-2",
              isActive
                ? "font-medium text-foreground after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-foreground"
                : "text-secondary-foreground hover:text-foreground",
            )}
          >
            {label}
            {!studentId || isActive ? null : <TabPendingMark />}
            {count > 0 || (!studentId && COUNT_LABELS[key]) ? (
              <span className="ml-1.5 font-mono text-ui font-normal tabular-nums text-muted-foreground">
                {studentId ? (
                  <>
                    <span className="sr-only">, {COUNT_LABELS[key] ?? ""} </span>
                    {count}
                    <span className="sr-only">건</span>
                  </>
                ) : <SkeletonText className="w-[1ch]" />}
              </span>
            ) : null}
          </LayoutLink>
        );
      })}
    </ActiveTabRow>
  );
}
