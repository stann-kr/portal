/**
 * 학생 상세 머리(캔버스 AdminUx1123 ②·Simplify1216 ③): 위치(학생 / 이름 ▾) · 이름·이메일 · 탭.
 * 개요·과제·디깅·Q&A와 노트 탭(학생 스페이스 노트 화면)이 같은 머리를 써서, 노트 탭에서도 학생을 바꾸거나 다른 탭으로 바로 간다.
 * "새 노트"·"과제 내기"는 머리에 두지 않고 그 탭 안의 주 버튼 하나(노트 탭 "새 노트", 과제 탭 "과제 내기")로 연다.
 * 학생이 이미 정해져 있어 대상 고르기를 거치지 않는다. 넓은 화면(xl)은 왼쪽 학생 목록이 학생 바꾸기를 맡아 위치 줄을 숨긴다.
 */
import { BackLink, PageHeader } from "@/components/ui/page-frame";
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
  nickname?: string | null;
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
      <div className="flex flex-col gap-2">
        <div className="hidden items-center gap-1 md:flex xl:hidden">
          <BackLink href={data ? "/dashboard/admin?section=students" : undefined}>학생</BackLink>
          {data && data.switcherStudents.length > 1 ? (
            <StudentSwitcherMenu studentId={data.studentId} name={data.name} tab={activeTab} students={data.switcherStudents} groups={data.switcherGroups} />
          ) : null}
        </div>
        {/* 좁은 화면은 위쪽 막대가 이름을 보이므로 이메일만 남긴다. */}
        <div className="flex items-center gap-4">
          <span
            aria-hidden="true"
            className="hidden size-12 shrink-0 items-center justify-center rounded-full bg-selected text-lg font-semibold text-secondary-foreground md:flex"
          >
            {initial}
          </span>
          <PageHeader
            className="min-w-0 flex-1"
            title={name}
            description={(
              <span className="flex flex-col gap-1 text-ui text-muted-foreground">
                <span className="break-all">{data?.email ?? <SkeletonText className="w-44" />}</span>
                {data?.nickname ? <span className="break-words text-secondary-foreground sm:hidden">활동명 · {data.nickname}</span> : null}
              </span>
            )}
          />
        </div>
      </div>

      <StudentDetailTabs studentId={data?.studentId} activeTab={activeTab} counts={data?.counts} className="-mx-5 px-5 md:mx-0 md:px-0" />
    </>
  );
}
