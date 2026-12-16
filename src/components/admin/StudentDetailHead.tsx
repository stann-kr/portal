/**
 * 학생 상세 머리(캔버스 AdminUx1123 ②·Simplify1216 ③): 위치(학생 / 이름 ▾) · 이름·이메일 · 탭.
 * 개요·과제·디깅·Q&A와 노트 탭(학생 스페이스 노트 화면)이 같은 머리를 써서, 노트 탭에서도 학생을 바꾸거나 다른 탭으로 바로 간다.
 * "새 노트"·"과제 내기"는 머리에 두지 않고 그 탭 안의 주 버튼 하나(노트 탭 "새 노트", 과제 탭 "과제 내기")로 연다.
 * 학생이 이미 정해져 있어 대상 고르기를 거치지 않는다. 넓은 화면(xl)은 왼쪽 학생 목록이 학생 바꾸기를 맡아 위치 줄을 숨긴다.
 */
import { LayoutLink } from "@/components/ui/layout-link";
import { SkeletonText } from "@/components/ui/skeleton";
import { StudentDetailTabs } from "@/components/admin/StudentDetailTabs";
import { StudentSwitcherMenu } from "@/components/admin/StudentSwitcher";
import type { StudentOption } from "@/lib/actions/students";
import type { LessonGroupSummary } from "@/lib/lesson-group-rules";
import type { StudentDetailTab } from "@/lib/student-space-routes";

type StudentHeadData = {
  studentId: string;
  name: string;
  email: string;
  counts: Partial<Record<StudentDetailTab, number>>;
  switcherStudents: StudentOption[];
  switcherGroups: LessonGroupSummary[];
};

export function StudentDetailHead(props: { activeTab: StudentDetailTab } & (StudentHeadData | { pending: true })) {
  const data = "pending" in props ? null : props;
  const { activeTab } = props;
  const initial = data ? Array.from(data.name)[0]?.toUpperCase() ?? "학" : <SkeletonText className="w-5" />;
  const name = data?.name ?? <SkeletonText className="w-32" />;
  return (
    <>
      <nav aria-label="위치" className="hidden items-center gap-1.5 text-ui md:flex xl:hidden">
        <LayoutLink
          href={data ? "/dashboard/admin?section=students" : undefined}
          className="rounded-sm inline-flex items-center touch:min-h-11 touch:min-w-11 text-secondary-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          학생
        </LayoutLink>
        <span aria-hidden="true" className="text-faint">/</span>
        {data && data.switcherStudents.length > 1 ? (
          <StudentSwitcherMenu studentId={data.studentId} name={data.name} tab={activeTab} students={data.switcherStudents} groups={data.switcherGroups} />
        ) : (
          <span aria-current="page" className="min-w-0 truncate text-foreground">{data ? name : <span className="inline-flex h-8 items-center touch:min-h-11">{name}</span>}</span>
        )}
      </nav>

      <header className="flex items-center gap-3.5 pb-4 pt-5 md:gap-4 md:p-0">
        <span
          aria-hidden="true"
          className="flex size-12 shrink-0 items-center justify-center rounded-full bg-selected text-lg font-semibold text-secondary-foreground"
        >
          {initial}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h1 className="break-words text-xl font-semibold tracking-title text-foreground md:text-2xl md:tracking-display">{name}</h1>
          <p className="break-all text-ui text-muted-foreground">{data?.email ?? <SkeletonText className="w-44" />}</p>
        </div>
      </header>

      <StudentDetailTabs studentId={data?.studentId} activeTab={activeTab} counts={data?.counts} className="-mx-5 px-5 md:mx-0 md:px-0" />
    </>
  );
}
