/**
 * Stann "학생" 허브 layout(캔버스 Simplify1216 ③). 학생 상세·학생 노트와 "전체 학생"(전체 노트·과제·디깅) 옆에
 * 넓은 화면 왼쪽 목록을 붙인다. layout은 학생을 바꾸거나 탭을 옮겨도 다시 그리지 않으므로 목록의 찾기 입력과
 * 스크롤이 남는다. 숫자는 화면을 다시 받을 때(router.refresh) 새로 센다.
 * 관리자 확인은 상위 admin layout이 하고, 목록 조회(getStudentHubRoster·getLessonGroups·getArchivedStudentCount)도 각자 다시 확인한다.
 */
import type { ReactNode } from "react";
import type { LessonGroupSummary } from "@/lib/lesson-group-rules";
import { getArchivedStudentCount, getStudentHubRoster } from "@/lib/actions/students";
import { getLessonGroups } from "@/lib/actions/lessonGroups";
import { StudentHubFrame, StudentHubRail } from "@/components/admin/hub/StudentHubRail";

export async function renderStudentHubContent(children: ReactNode, knownGroups?: LessonGroupSummary[]) {
  // 목록을 읽지 못해도 본문은 연다(목록만 비어 보인다).
  const [students, groups, archivedCount, memberCount] = await Promise.all([
    getStudentHubRoster().catch(() => []),
    knownGroups ?? getLessonGroups().catch(() => []),
    getArchivedStudentCount().catch(() => 0),
    getArchivedStudentCount(true).catch(() => 0),
  ]);
  return (
    <StudentHubFrame rail={<StudentHubRail students={students} groups={groups} archivedCount={archivedCount} memberCount={memberCount} />}>
      {children}
    </StudentHubFrame>
  );
}
