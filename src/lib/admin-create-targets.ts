/** 대상 고르기 한 줄. */
export type CreateTarget = { id: string; label: string; meta: string; href: string };
import { formatKstClock, formatKstDot } from "@/lib/kst-format";
import { sharedLessonStarts } from "@/lib/lesson-group-rules";
import type { StudentRosterStat } from "@/lib/student-roster";

/**
 * 대상 고르기의 학생 줄: 다음 레슨이 가까운 학생 먼저, 예정 레슨이 없는 학생은 이름순으로 뒤에 둔다.
 * 수업 직후·직전에 노트를 쓰는 일이 가장 잦아 그 학생이 맨 위에 오게 한다.
 */
export function buildCreateStudentTargets(
  students: readonly StudentRosterStat[],
  now: number,
  hrefOf: (studentId: string) => string,
): CreateTarget[] {
  const label = (student: StudentRosterStat) => student.displayName?.trim() || student.email;
  const upcoming = (student: StudentRosterStat) =>
    student.nextLessonDate && student.nextLessonDate.getTime() >= now ? student.nextLessonDate.getTime() : null;
  return [...students]
    .sort((a, b) => {
      const at = upcoming(a);
      const bt = upcoming(b);
      if (at !== null && bt !== null) return at - bt;
      if (at !== null) return -1;
      if (bt !== null) return 1;
      return label(a).localeCompare(label(b), "ko");
    })
    .map((student) => {
      const next = upcoming(student);
      return {
        id: student.id,
        label: label(student),
        meta: next !== null ? `다음 레슨 ${formatKstDot(new Date(next), { referenceTime: new Date(now) })}` : "예정 레슨 없음",
        href: hrefOf(student.id),
      };
    });
}

/** "+ 만들기" 대상 고르기의 학생 한 명(캔버스 Simplify1216 ⑤). */
export type CreateMenuStudent = { id: string; label: string; meta: string; todayAt: number | null };
/** 대상 고르기의 그룹 하나. 수강 중인 멤버만 담는다. */
export type CreateMenuGroup = { id: string; label: string; memberIds: string[]; meta: string; todayAt: number | null };
export type CreateMenuTargets = { students: CreateMenuStudent[]; groups: CreateMenuGroup[] };

/**
 * "+ 만들기" 대상: 오늘 레슨이 있는 학생·그룹이 맨 위(시각순), 그다음 학생은 다음 레슨이 가까운 순, 나머지는 이름순.
 * 이미 시작한 오늘 수업도 오늘로 본다(수업 직후 노트를 쓰는 일이 가장 잦다).
 */
export function buildCreateMenuTargets({
  students,
  groups,
  todayLessons,
  now,
}: {
  students: readonly StudentRosterStat[];
  groups: readonly { id: string; name: string; memberIds: readonly string[] }[];
  todayLessons: readonly { studentId: string; at: Date }[];
  now: Date;
}): CreateMenuTargets {
  const label = (student: StudentRosterStat) => student.displayName?.trim() || student.email;
  const names = new Map(students.map((student) => [student.id, label(student)]));
  const todayStartsOf = new Map<string, number[]>();
  for (const lesson of todayLessons) {
    if (!names.has(lesson.studentId)) continue;
    todayStartsOf.set(lesson.studentId, [...(todayStartsOf.get(lesson.studentId) ?? []), lesson.at.getTime()]);
  }
  const todayOf = new Map([...todayStartsOf].map(([id, starts]) => [id, Math.min(...starts)]));
  const upcoming = (student: StudentRosterStat) =>
    student.nextLessonDate && student.nextLessonDate.getTime() >= now.getTime() ? student.nextLessonDate.getTime() : null;
  const todayMeta = (at: number) => `오늘 ${formatKstClock(new Date(at))}`;
  const byName = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label, "ko");
  const compare = (a: { todayAt: number | null; next: number | null; label: string }, b: typeof a) => {
    if (a.todayAt !== null || b.todayAt !== null) {
      if (a.todayAt === null) return 1;
      if (b.todayAt === null) return -1;
      return a.todayAt - b.todayAt || byName(a, b);
    }
    if (a.next !== null || b.next !== null) {
      if (a.next === null) return 1;
      if (b.next === null) return -1;
      return a.next - b.next || byName(a, b);
    }
    return byName(a, b);
  };

  const studentRows = students
    .map((student) => ({ student, label: label(student), todayAt: todayOf.get(student.id) ?? null, next: upcoming(student) }))
    .sort(compare)
    .map(({ student, label: name, todayAt, next }): CreateMenuStudent => ({
      id: student.id,
      label: name,
      todayAt,
      meta: todayAt !== null
        ? todayMeta(todayAt)
        : next !== null ? `다음 레슨 ${formatKstDot(new Date(next), { referenceTime: now })}` : "예정 레슨 없음",
    }));

  const groupRows = groups
    .map((group) => {
      const memberIds = group.memberIds.filter((id) => names.has(id));
      // 그룹레슨은 멤버 모두에게 같은 시작 시각이 있는 레슨이다(일정의 그룹레슨 블록과 같은 규칙). 한 멤버의 개인 레슨은 세지 않는다.
      const [shared] = sharedLessonStarts(memberIds.map((id) => todayStartsOf.get(id) ?? []));
      return { group, memberIds, label: group.name, todayAt: shared ?? null, next: null };
    })
    .filter(({ memberIds }) => memberIds.length > 0)
    .sort(compare)
    .map(({ group, memberIds, todayAt }): CreateMenuGroup => {
      const members = memberIds.map((id) => names.get(id)).join(" · ");
      return { id: group.id, label: group.name, memberIds, todayAt, meta: todayAt !== null ? `${todayMeta(todayAt)} · ${members}` : members };
    });

  return { students: studentRows, groups: groupRows };
}
