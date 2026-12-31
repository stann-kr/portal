"use client";

/**
 * Stann "학생" 허브 왼쪽 목록(캔버스 Simplify1216 ③). 넓은 화면에서 학생 상세(개요·노트·과제·디깅·Q&A) 옆에 붙어,
 * 목록과 상세를 오가지 않고 학생을 바꾼다. 학생을 바꿔도 보고 있던 탭(예: 디깅)에 머문다.
 * 모든 학생의 노트·과제·디깅은 사이드바 항목이 맡아 여기 두지 않는다.
 * 이동은 모두 Link(화면 안 이동)이고, 고른 줄은 aria-current="page"다. 좁은 화면은 학생 목록 화면과 학생 전환 시트가 맡는다.
 */
import { createContext, useContext, useDeferredValue, useId, useState, type ReactNode } from "react";
import { useLinkStatus } from "next/link";
import Link from "@/components/ui/app-link";
import { Archive, Search, UserPlus } from "lucide-react";
import { useTabHref } from "@/components/app-shell/tabs/tab-location";
import { useLayoutLocation } from "@/components/app-shell/LoadingRole";
import { ButtonSpinner } from "@/components/ui/button";
import { SkeletonText } from "@/components/ui/skeleton";
import {
  ADMIN_ARCHIVED_STUDENTS_HREF,
  ADMIN_NEW_STUDENT_HREF,
  buildAdminStudentTabHref,
  buildStudentHubSections,
  filterStudentHubEntries,
  resolveStudentHubLocation,
  studentHubCounts,
  type StudentHubEntry,
} from "@/lib/student-hub";
import type { LessonGroupSummary } from "@/lib/lesson-group-rules";
import { cn } from "@/lib/utils";
import { FIELD_BOX_CLASS, FIELD_SURFACE_CLASS } from "@/components/ui/input";

/** 허브 layout 안이면 true. 그 안의 로딩 화면은 목록을 다시 그리지 않는다(목록은 이미 옆에 있다). */
const StudentHubRailContext = createContext(false);

export function useInsideStudentHub(): boolean {
  return useContext(StudentHubRailContext);
}

/** 목록과 본문을 나란히 둔다. 목록이 없는 화면(좁은 화면·노트 작성)에서는 본문만 남는다. */
export function StudentHubFrame({ rail, children }: { rail: ReactNode; children?: ReactNode }) {
  return (
    <StudentHubRailContext.Provider value>
      <div className="xl:flex xl:items-start">
        {rail}
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </StudentHubRailContext.Provider>
  );
}

const RAIL_CLASS =
  "sticky top-0 hidden h-[100dvh] w-56 shrink-0 flex-col gap-0.5 self-start overflow-y-auto overscroll-contain bg-panel px-2 py-4 xl:flex";

const ITEM_CLASS =
  "flex h-8 shrink-0 items-center gap-2 rounded-md px-2 text-ui transition-colors duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none touch:min-h-11";

function itemClass(active: boolean) {
  return cn(ITEM_CLASS, active ? "bg-muted font-medium text-foreground" : "text-secondary-foreground hover:bg-plate-hi hover:text-foreground");
}

const SECTION_LABEL_CLASS = "label-ko px-2 pb-1 pt-3 text-muted-foreground";

/** 찾기 칸: 패밀리룩 입력(채운 키 바탕 + 아래 2px 선, 모서리 0). */
const SEARCH_CLASS = cn(FIELD_SURFACE_CLASS, "h-8 w-full min-w-0 pl-8 pr-2 text-ui touch:min-h-11");

/** 고른 뒤 다음 화면을 기다리는 동안 줄 끝에 회전 표시를 둔다. */
function PendingMark() {
  const { pending } = useLinkStatus();
  return pending ? <ButtonSpinner className="size-3.5 shrink-0" /> : null;
}

function RailCounts({ student }: { student: StudentHubEntry }) {
  const counts = studentHubCounts(student);
  if (counts.length === 0) return null;
  return (
    <span className="shrink-0 whitespace-nowrap text-xs font-normal text-muted-foreground">
      <span className="sr-only">, </span>
      {counts.map((count, index) => (
        <span key={count.label}>
          {index > 0 ? " · " : null}
          {count.label} <span className="font-mono tabular-nums">{count.value}</span>
        </span>
      ))}
    </span>
  );
}

export function StudentHubRail({ students, groups, archivedCount, memberCount = 0 }: {
  students: readonly StudentHubEntry[];
  groups: readonly LessonGroupSummary[];
  archivedCount: number;
  memberCount?: number;
}) {
  const location = useLayoutLocation("admin");
  const href = useTabHref();
  const [path, search] = href?.split("#", 1)[0]?.split("?") ?? [];
  const hub = path ? resolveStudentHubLocation(path, new URLSearchParams(search)) : resolveStudentHubLocation(location.pathname, location.searchParams);
  const railId = useId();
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  if (!hub) return null;
  const sections = buildStudentHubSections(filterStudentHubEntries(students, deferredQuery), groups);
  return (
    <aside aria-label="학생 고르기" className={RAIL_CLASS} data-student-hub-rail="">
      <label className="flex flex-col gap-1 px-1 pb-2">
        <span className={"label-ko px-1 text-muted-foreground"}>학생 찾기</span>
        <span className="relative flex items-center">
          <Search className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" strokeWidth={1.8} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="이름"
            className={SEARCH_CLASS}
          />
        </span>
      </label>
      <nav aria-label="학생 목록" className="flex flex-col gap-0.5">
        {sections.map((section) => (
          <div key={section.key} role="group" aria-labelledby={`${railId}-${section.key}`} className="flex flex-col gap-0.5">
            <p id={`${railId}-${section.key}`} className={SECTION_LABEL_CLASS}>{section.label}</p>
            {section.students.map((student) => {
              const active = student.id === hub.studentId;
              return (
                <Link
                  key={student.id}
                  prefetch={false}
                  href={buildAdminStudentTabHref(student.id, hub.tab)}
                  aria-current={active ? "page" : undefined}
                  className={itemClass(active)}
                >
                  <span className="min-w-0 flex-1 truncate">{student.name}</span>
                  <RailCounts student={student} />
                  <PendingMark />
                </Link>
              );
            })}
          </div>
        ))}
        {sections.length === 0 ? (
          <p role="status" className="px-2 py-3 text-ui text-muted-foreground">
            {students.length === 0 ? "수강 중인 학생이 없습니다." : `“${deferredQuery.trim()}”와 맞는 학생이 없습니다.`}
          </p>
        ) : null}
      </nav>
      <div className="mt-auto flex flex-col gap-0.5 pt-4">
        <Link href={ADMIN_NEW_STUDENT_HREF} className={itemClass(false)}>
          <UserPlus className="size-3.5 shrink-0" strokeWidth={1.6} aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">수강생 추가</span>
        </Link>
        {memberCount > 0 ? (
          <Link href="/dashboard/admin/students/members" className={itemClass(false)}>
            <span className="min-w-0 flex-1 truncate">커뮤니티 멤버</span>
            <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{memberCount}명</span>
          </Link>
        ) : null}
        <Link href={ADMIN_ARCHIVED_STUDENTS_HREF} className={itemClass(false)}>
          <Archive className="size-3.5 shrink-0" strokeWidth={1.6} aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">수강 종료한 학생</span>
          {archivedCount > 0 ? <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{archivedCount}</span> : null}
        </Link>
      </div>
    </aside>
  );
}

/** 허브 밖(첫 진입·다른 메뉴에서 들어오는 중)의 로딩 화면이 그리는 같은 자리·폭의 목록. */
export function StudentHubRailSkeleton() {
  return (
    <aside aria-hidden="true" className={RAIL_CLASS} data-student-hub-rail="">
      <span className="flex flex-col gap-1 px-1 pb-2">
        <span className={"label-ko px-1 text-muted-foreground"}>학생 찾기</span>
        <span className={cn(FIELD_BOX_CLASS, "h-8 touch:min-h-11")} />
      </span>
      <span className={SECTION_LABEL_CLASS}><SkeletonText className="w-12" /></span>
      {[0, 1, 2, 3].map((index) => (
        <span key={index} className={itemClass(false)}><SkeletonText className="w-20" /></span>
      ))}
    </aside>
  );
}

/** 허브 화면의 로딩: 허브 layout 안이면 본문만, 밖이면 목록 자리까지 함께 그린다. */
export function StudentHubLoadingFrame({ children }: { children: ReactNode }) {
  const inside = useInsideStudentHub();
  if (inside) return <>{children}</>;
  return <StudentHubFrame rail={<StudentHubRailSkeleton />}>{children}</StudentHubFrame>;
}
