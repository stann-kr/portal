/**
 * @file src/lib/actions/unifiedItems.ts
 * @description 기간·타입·결과 budget을 강제하는 통합 일정 server action.
 */
"use server";

import { createDb, createDbContext } from "@/db/client";
import { listActiveStudentProfiles } from "@/lib/active-profile";
import { requireAdmin, requireAuth, requireStudentTarget } from "@/lib/auth-guard";
import { fetchExternalItemsForUser } from "@/lib/external-items";
import { tagMemberGroupLessons } from "@/lib/group-lesson-items";
import { readStudentHomeLessonGroup } from "@/lib/lesson-groups";
import {
  resolveAllStudentsItemsQuery,
  resolveUnifiedItemsQuery,
  type UnifiedItemsQueryInput,
} from "@/lib/unified-items-query";
import { queryInternalUnifiedItems, queryInternalUnifiedItemsForStudents, queryStudentCalendarPage, queryUpcomingLessons } from "@/lib/unified-items-store";
import { toKstDateInputValue } from "@/lib/date-input";
import { parseCalendarDateParam } from "@/lib/portal-location";
import { upsertUnifiedItems, type UnifiedItem } from "@/lib/utils/unifiedItemUtils";

async function fetchInternalItemsForUser(
  userId: string,
  input?: UnifiedItemsQueryInput,
): Promise<UnifiedItem[]> {
  return queryInternalUnifiedItems(
    createDb(),
    userId,
    resolveUnifiedItemsQuery(input),
  );
}

/** 학생 본인의 bounded 내부 일정을 반환한다. */
export async function getUnifiedItems(
  input?: UnifiedItemsQueryInput,
): Promise<UnifiedItem[]> {
  const session = await requireAuth();
  return fetchInternalItemsForUser(session.user.id!, input);
}

/**
 * 관리자 학생 한 명 화면: 그룹 멤버 모두 같은 시각인 레슨에 그룹 표시를 붙인다(캔버스 UxReview1120Lessons ⑤).
 * 함께하는 학생은 이름만 읽고, 그 학생의 레슨은 시각만 본다.
 */
async function tagStudentGroupLessonsForAdmin(studentId: string, items: UnifiedItem[], from: Date, to: Date): Promise<UnifiedItem[]> {
  if (!items.some((item) => item.source.entity === "LESSON")) return items;
  return tagMemberGroupLessons(items, await readStudentHomeLessonGroup(createDbContext(), studentId, from, to));
}

/** 특정 학생의 bounded 내부 일정을 반환한다 (관리자 전용). */
export async function getUnifiedItemsForStudent(
  studentId: string,
  input?: UnifiedItemsQueryInput,
): Promise<UnifiedItem[]> {
  await requireStudentTarget(studentId);
  const query = resolveUnifiedItemsQuery(input);
  const items = await queryInternalUnifiedItems(createDb(), studentId, query);
  return tagStudentGroupLessonsForAdmin(studentId, items, query.start, query.end);
}

/**
 * 특정 학생의 bounded 내부 일정과 실제로 읽은 기간·잘림 여부(관리자 전용). 뒤로/앞으로 복귀 때 다시 읽은 기간 안에서
 * 응답에 없는 포탈 항목(다른 탭·기기에서 지운 것)을 지울 수 있게 한다. 잘렸으면 호출자는 병합만 한다.
 */
export async function getUnifiedItemsWindowForStudent(studentId: string): Promise<UnifiedItemsWindow> {
  await requireStudentTarget(studentId);
  const query = resolveUnifiedItemsQuery(undefined);
  const { items, truncated } = await queryInternalUnifiedItemsForStudents(createDb(), [studentId], query);
  return {
    items: await tagStudentGroupLessonsForAdmin(studentId, items, query.start, query.end),
    start: query.start.toISOString(),
    end: query.end.toISOString(),
    truncated,
  };
}

/** 관리자 작업용 내부 일정. 확인한 학생과 요청 기간만 읽고 그룹·외부 서비스는 조회하지 않는다. */
export async function getWorkScheduleForStudent(studentId: string, input?: UnifiedItemsQueryInput): Promise<UnifiedItemsWindow> {
  await requireStudentTarget(studentId);
  const query = resolveUnifiedItemsQuery(input);
  const { items, truncated } = await queryInternalUnifiedItemsForStudents(createDb(), [studentId], query);
  return { items, truncated, start: query.start.toISOString(), end: query.end.toISOString() };
}

/** 내부 일정과 분리해 학생 본인의 외부 공개 feed를 fail-soft로 반환한다. */
export async function getExternalUnifiedItems(
  input?: UnifiedItemsQueryInput,
): Promise<UnifiedItem[]> {
  const session = await requireAuth();
  return fetchExternalItemsForUser(session.user.id!, input);
}

/** 내부 일정과 분리해 관리자가 명시적으로 다시 읽은 구독의 실패는 기존 표시를 유지하도록 호출자에게 알린다. */
export async function getExternalUnifiedItemsForStudent(
  studentId: string,
  input?: UnifiedItemsQueryInput,
): Promise<UnifiedItem[]> {
  await requireStudentTarget(studentId);
  return fetchExternalItemsForUser(studentId, input, { refresh: true });
}

export type UnifiedItemsWindow = {
  items: UnifiedItem[];
  /** 실제로 읽은 기간(ISO). 클라이언트는 이 범위를 읽은 범위로 기억한다. */
  start: string;
  end: string;
  /** 상한에 닿아 기간 안 항목 일부가 빠졌을 수 있다. */
  truncated: boolean;
};

export type AllStudentsUnifiedItems = UnifiedItemsWindow;

/**
 * 관리자 일정 "전체 학생": 모든 활성 학생의 포탈 내부 항목(외부 캘린더 제외)을 보이는 기간만큼 반환한다.
 * 대상 학생은 클라이언트가 보내지 않고 여기서 학생 role profile로 직접 확정한다(학생 대상 action과 같은 활성 학생 규칙).
 */
export async function getUnifiedItemsForAllStudents(
  input?: { start?: string; end?: string },
): Promise<AllStudentsUnifiedItems> {
  await requireAdmin();
  const query = resolveAllStudentsItemsQuery(input);
  const db = createDb();
  const students = await listActiveStudentProfiles(db);
  const { items, truncated } = students.length === 0
    ? { items: [], truncated: false }
    : await queryInternalUnifiedItemsForStudents(db, students.map((student) => student.id), query);
  return { items, start: query.start.toISOString(), end: query.end.toISOString(), truncated };
}

/** 첫 화면은 기존 기간을 유지하고 잘렸을 때 오늘과 다음 레슨, 딥링크로 연 날을 별도로 읽는다. */
export async function getMyInitialCalendar(date: string | null): Promise<UnifiedItemsWindow> {
  const userId = (await requireAuth()).user.id!;
  const db = createDb();
  const query = resolveUnifiedItemsQuery(undefined);
  const initial = await queryInternalUnifiedItemsForStudents(db, [userId], query);
  let items = initial.items;
  const day = (key: string) => ({
    ...query, start: new Date(`${key}T00:00:00+09:00`), end: new Date(`${key}T23:59:59.999+09:00`),
  });
  const today = day(toKstDateInputValue());
  if (initial.truncated) {
    const [agenda, next] = await Promise.all([
      queryInternalUnifiedItems(db, userId, today),
      queryUpcomingLessons(db, userId, { ...query, start: new Date(+today.end + 1) }),
    ]);
    items = upsertUnifiedItems(upsertUnifiedItems(items, agenda), next);
  }
  if (date && parseCalendarDateParam(date)) {
    const target = day(date);
    if ((initial.truncated && +target.start !== +today.start) || target.start < query.start || target.end > query.end) {
      items = upsertUnifiedItems(items, await queryInternalUnifiedItems(db, userId, target));
    }
  }
  return { items, truncated: initial.truncated, start: query.start.toISOString(), end: query.end.toISOString() };
}

/** 학생 본인의 보이는 달·주에 한정한다. 페이지마다 별도로 소유자를 확인한다. */
export async function getMyCalendarPage(start: string, end: string, page: number) {
  const userId = (await requireAuth()).user.id!;
  const query = resolveUnifiedItemsQuery({ start, end });
  if (+query.end - +query.start > 62 * 86_400_000 || !Number.isSafeInteger(page) || page < 0 || page > 100) {
    throw new RangeError("일정 조회 범위를 확인해 주세요.");
  }
  return queryStudentCalendarPage(createDb(), userId, query, page);
}
