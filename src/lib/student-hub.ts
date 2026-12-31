/**
 * Stann "학생" 허브(캔버스 Simplify1216 ③): 학생 상세 화면 왼쪽 목록에서 학생을 고르고 오른쪽 탭에서 본다.
 * 학생을 바꿔도 보고 있던 탭에 머문다. 주소는 지금 것을 그대로 쓴다(옛 주소 넘기기는 5단계).
 * - `/dashboard/admin/students/[id]?tab=`(개요·과제·디깅·Q&A), 노트는 `/dashboard/admin/students/[id]/notes`
 * 모든 학생의 노트·과제·디깅은 사이드바 항목(노트·과제·디깅)이 맡아 이 목록에 두지 않는다.
 */
import { buildAdminStudentDetailHref, resolveStudentDetailTab, type StudentDetailTab } from "@/lib/student-space-routes";

export const ADMIN_NEW_STUDENT_HREF = "/dashboard/admin/students/new";
export const ADMIN_ARCHIVED_STUDENTS_HREF = "/dashboard/admin/students/archived";

/** 학생 한 명의 탭 주소. 노트는 학생 스페이스 노트 화면이 canonical이라 `?tab=notes`(서버 redirect)를 거치지 않는다. */
export function buildAdminStudentTabHref(studentId: string, tab: StudentDetailTab): string {
  return tab === "notes"
    ? `/dashboard/admin/students/${encodeURIComponent(studentId)}/notes`
    : buildAdminStudentDetailHref(studentId, tab);
}

export type StudentHubLocation = { studentId: string; tab: StudentDetailTab };

const STUDENT_PATH = /^\/dashboard\/admin\/students\/([^/]+)(\/notes)?\/?$/u;
const RESERVED_STUDENT_SEGMENTS = new Set(["new", "archived", "members"]);

/** 주소에서 지금 학생과 탭을 읽는다. 학생 상세(개요·노트·과제·디깅·Q&A)가 아니면 null. 노트 작성처럼 화면 전체를 쓰는 곳도 null이다. */
export function resolveStudentHubLocation(pathname: string, searchParams: URLSearchParams): StudentHubLocation | null {
  const match = STUDENT_PATH.exec(pathname);
  if (!match || RESERVED_STUDENT_SEGMENTS.has(match[1]!)) return null;
  const studentId = decodeURIComponent(match[1]!);
  return { studentId, tab: match[2] ? "notes" : resolveStudentDetailTab(searchParams.get("tab")) };
}

export type StudentHubEntry = {
  id: string;
  name: string;
  pendingFeedbackCount: number;
  openQnaCount: number;
};

export type StudentHubSection = { key: string; label: string; students: StudentHubEntry[] };

/** 이름(또는 일부)으로 거른다. 대소문자는 가리지 않는다. */
export function filterStudentHubEntries(students: readonly StudentHubEntry[], query: string): StudentHubEntry[] {
  const needle = query.trim().toLocaleLowerCase("ko-KR");
  if (!needle) return [...students];
  return students.filter((student) => student.name.toLocaleLowerCase("ko-KR").includes(needle));
}

/**
 * 목록 묶음: 그룹(이름순)마다 그 멤버, 그룹에 없는 학생은 "개인"이다. 그룹이 하나도 없으면 "학생" 한 묶음이다.
 * 학생 순서는 받은 목록 순서를 따른다.
 */
export function buildStudentHubSections(
  students: readonly StudentHubEntry[],
  groups: readonly { id: string; name: string; memberIds: readonly string[] }[],
): StudentHubSection[] {
  const grouped = new Set<string>();
  const sections: StudentHubSection[] = [];
  for (const group of [...groups].sort((a, b) => a.name.localeCompare(b.name, "ko-KR"))) {
    const members = students.filter((student) => group.memberIds.includes(student.id) && !grouped.has(student.id));
    if (members.length === 0) continue;
    for (const member of members) grouped.add(member.id);
    sections.push({ key: `group:${group.id}`, label: group.name, students: members });
  }
  const rest = students.filter((student) => !grouped.has(student.id));
  if (rest.length > 0) sections.push({ key: "solo", label: groups.length > 0 ? "개인" : "학생", students: rest });
  return sections;
}

/** 목록 줄 오른쪽의 처리할 일 수. 없으면 빈 배열. */
export function studentHubCounts(student: StudentHubEntry): { label: string; value: number }[] {
  return [
    { label: "피드백", value: student.pendingFeedbackCount },
    { label: "질문", value: student.openQnaCount },
  ].filter((count) => count.value > 0);
}
