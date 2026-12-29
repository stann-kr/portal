/**
 * Stann 업무함(캔버스 Simplify1216 ②)의 순수 규칙: 오늘 레슨 묶기, 처리할 일 한 목록과 종류별 개수, "수업 열기" 노트 고르기.
 * 조회는 서버(page·action)가 하고, 이 파일은 클라이언트에서도 쓰는 계산만 둔다.
 */
import type { StudentRosterStat } from "@/lib/actions/students";
import type { AdminQueueThread, PendingFeedbackAssignment } from "@/lib/admin-work-queue";
import { sortOpenThreads, sortPendingAssignments } from "@/lib/admin-work-queue";
import { LESSON_GROUP_MIN_MEMBERS, type LessonGroupSummary } from "@/lib/lesson-group-rules";
import type { MentionInboxItem } from "@/lib/mention-records";

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** 기준 시각이 속한 KST 하루 [00:00, 다음 날 00:00). 이미 시작한 수업도 그날 레슨에 넣으려고 하루 전체를 본다. */
export function kstDayRange(reference: Date): { from: Date; to: Date } {
  const dayStart = Math.floor((reference.getTime() + KST_OFFSET_MS) / DAY_MS) * DAY_MS - KST_OFFSET_MS;
  return { from: new Date(dayStart), to: new Date(dayStart + DAY_MS) };
}

/** 업무함은 오늘 자정부터 기존 ‘앞으로 7일 이내’의 마지막 초까지 같은 목록을 나눠 쓴다. */
export function workLessonRange(reference: Date) {
  const { from } = kstDayRange(reference);
  return { from, to: new Date(Math.floor(reference.getTime() / 1000) * 1000 + 7 * DAY_MS + 1000) };
}

/** 오늘 레슨 한 건(포탈 레슨 또는 연결된 바깥 일정). 같은 학생의 같은 시각은 한 번만 센다. */
export type TodayLessonEntry = { id: string; studentId: string; at: Date };

export type TodayLessonRow =
  | { kind: "student"; id: string; at: Date; student: StudentRosterStat }
  | { kind: "group"; id: string; at: Date; group: { id: string; name: string }; members: StudentRosterStat[] };

/** 오늘 개인 레슨 줄의 수업 준비 요약. 메모는 짧게 자른 평문만 담는다(관리자 화면 전용). */
export type TodayLessonBrief = {
  /** 오늘보다 앞선 가장 최근 날짜 메모. text는 그림만 있는 메모면 비어 있다. */
  memo: { date: string; text: string } | null;
  /** 마감이 지났는데 아직 안 낸 과제 수. */
  overdueCount: number;
};

/**
 * 오늘 레슨 줄. 그룹 멤버 모두에게 같은 시각 레슨이 있으면 그룹 한 줄로 합친다(일정의 그룹레슨 블록과 같은 규칙).
 * 수강 중인 학생 목록에 없는 학생의 레슨은 뺀다. 시각 순서다.
 */
export function buildTodayLessons(
  entries: readonly TodayLessonEntry[],
  students: readonly StudentRosterStat[],
  groups: readonly LessonGroupSummary[] = [],
): TodayLessonRow[] {
  const byId = new Map(students.map((student) => [student.id, student]));
  const slots = new Map<string, TodayLessonEntry>();
  for (const entry of entries) {
    if (!byId.has(entry.studentId)) continue;
    const key = `${entry.studentId}@${entry.at.getTime()}`;
    if (!slots.has(key)) slots.set(key, entry);
  }
  const rows: TodayLessonRow[] = [];
  for (const group of groups) {
    if (group.memberIds.length < LESSON_GROUP_MIN_MEMBERS) continue;
    const members = group.memberIds.map((id) => byId.get(id));
    if (members.some((member) => !member)) continue;
    const times = [...slots.values()].filter((entry) => entry.studentId === group.memberIds[0]).map((entry) => entry.at.getTime());
    for (const time of times) {
      const keys = group.memberIds.map((id) => `${id}@${time}`);
      if (!keys.every((key) => slots.has(key))) continue;
      keys.forEach((key) => slots.delete(key));
      rows.push({
        kind: "group",
        id: `group:${group.id}:${time}`,
        at: new Date(time),
        group: { id: group.id, name: group.name },
        members: members as StudentRosterStat[],
      });
    }
  }
  for (const entry of slots.values()) {
    rows.push({ kind: "student", id: entry.id, at: entry.at, student: byId.get(entry.studentId)! });
  }
  return rows.sort((a, b) => a.at.getTime() - b.at.getTime() || a.id.localeCompare(b.id));
}

/** 그날 노트 한 편("수업 열기"가 고르는 후보). 개인 노트는 studentId, 그룹 노트는 groupId가 있다. */
export type DayLessonNote = { id: string; title: string; studentId: string | null; groupId: string | null };

export type LessonNoteChoice = { id: string; title: string; space: "개인" | "그룹" };

/**
 * 레슨 줄이 열 수 있는 그날 노트. 학생 줄은 그 학생의 개인 노트와 그 학생이 속한 그룹의 노트,
 * 그룹 줄은 그 그룹의 노트다. 없으면 빈 배열(날짜를 채운 작성 화면을 연다).
 */
export function lessonNoteChoices(
  row: TodayLessonRow,
  notes: readonly DayLessonNote[],
  groups: readonly LessonGroupSummary[] = [],
): LessonNoteChoice[] {
  const toChoice = (note: DayLessonNote): LessonNoteChoice => ({ id: note.id, title: note.title, space: note.groupId ? "그룹" : "개인" });
  if (row.kind === "group") return notes.filter((note) => note.groupId === row.group.id).map(toChoice);
  const studentGroups = new Set(groups.filter((group) => group.memberIds.includes(row.student.id)).map((group) => group.id));
  return notes
    .filter((note) => (note.groupId ? studentGroups.has(note.groupId) : note.studentId === row.student.id))
    .map(toChoice);
}

export type WorkItemKind = "feedback" | "question" | "digging" | "mention";

/** 처리할 일 종류 칩(종류 순서이자 목록 순서). */
export const WORK_ITEM_KINDS: ReadonlyArray<{ kind: WorkItemKind; label: string }> = [
  { kind: "feedback", label: "피드백" },
  { kind: "question", label: "질문" },
  { kind: "digging", label: "디깅" },
  { kind: "mention", label: "멘션" },
];

/** 피드백을 기다리는 디깅한 날(트랙이나 플레이리스트가 있고 그날 피드백이 아직 없다). */
export type DiggingWaitingDay = { studentId: string; dugOn: string; trackCount: number; playlistCount: number; nameCount: number };

export type WorkItem =
  | { kind: "feedback"; id: string; assignment: PendingFeedbackAssignment }
  | { kind: "question"; id: string; thread: AdminQueueThread }
  | { kind: "digging"; id: string; day: DiggingWaitingDay }
  | { kind: "mention"; id: string; mention: MentionInboxItem };

/**
 * 처리할 일 한 목록. 종류 순서(피드백 → 질문 → 디깅 → 멘션)로 두고, 종류 안에서는 오래 기다린 것이 먼저다
 * (멘션은 최신 위). 질문은 답을 기다리는(OPEN) 것만 넣는다.
 */
export function buildWorkItems(input: {
  pendingAssignments: readonly PendingFeedbackAssignment[];
  threads: readonly AdminQueueThread[];
  diggingDays: readonly DiggingWaitingDay[];
  mentions: readonly MentionInboxItem[];
}): WorkItem[] {
  return [
    ...sortPendingAssignments(input.pendingAssignments).map((assignment): WorkItem => ({ kind: "feedback", id: `feedback:${assignment.id}`, assignment })),
    ...sortOpenThreads(input.threads.filter((thread) => thread.status === "OPEN")).map((thread): WorkItem => ({ kind: "question", id: `question:${thread.id}`, thread })),
    ...[...input.diggingDays]
      .sort((a, b) => a.dugOn.localeCompare(b.dugOn) || a.studentId.localeCompare(b.studentId))
      .map((day): WorkItem => ({ kind: "digging", id: `digging:${day.studentId}:${day.dugOn}`, day })),
    ...input.mentions.map((mention): WorkItem => ({ kind: "mention", id: `mention:${mention.id}`, mention })),
  ];
}

/**
 * 종류별 전체 개수. 목록에 다 싣지 않는 종류(멘션은 최근 20건만 읽는다)는 서버가 센 전체 수를 넘긴다.
 * 넘긴 수가 목록보다 작으면 목록 수를 쓴다(읽은 뒤 사이에 바뀐 경우).
 */
export function countWorkItems(
  items: readonly WorkItem[],
  totals: Partial<Record<WorkItemKind, number>> = {},
): Record<WorkItemKind | "all", number> {
  const counts = { feedback: 0, question: 0, digging: 0, mention: 0 };
  for (const item of items) counts[item.kind] += 1;
  for (const { kind } of WORK_ITEM_KINDS) counts[kind] = Math.max(counts[kind], totals[kind] ?? 0);
  return { ...counts, all: counts.feedback + counts.question + counts.digging + counts.mention };
}
