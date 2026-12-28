"use server";

/**
 * Google·iCloud 양방향 동기화 action 계약(2026-10-27 주 agent 정의).
 * 엔진 담당이 본문을 채우고 화면·OAuth route 담당은 이 시그니처만 사용한다.
 * 모든 관리자 action은 requireAdmin, 학생 대상은 requireStudentTarget/본인 검증을 한다.
 */

import { revalidatePath } from "next/cache";
import { and, asc, eq, isNull } from "drizzle-orm";
import { createDbContext, type DrizzleDb } from "@/db/client";
import {
  calendarConnections,
  calendarMappings,
  externalCalendarSubscriptions,
  lessonGroups,
  profiles,
  type CalendarConnectionStatus,
  type ExternalCalendarProvider,
} from "@/db/schema";
import { requireAdmin, requireAuth, requireStudentTarget } from "@/lib/auth-guard";
import {
  createCalendarClientForConnection,
  discoverICloudAccount,
  isCalendarEncryptionConfigured,
  requireCalendarEncryptionKey,
} from "@/lib/calendar-sync/client-factory";
import { upsertCalendarConnection } from "@/lib/calendar-sync/connection-store";
import { decryptConnectionCredentials, type ConnectionCredentials } from "@/lib/calendar-sync/credentials";
import {
  CALENDAR_SYNC_MESSAGES,
  CalendarSyncConfigError,
  calendarSyncErrorMessage,
} from "@/lib/calendar-sync/engine";
import { revokeGoogleToken } from "@/lib/calendar-sync/google";
import { getGoogleCalendarOAuthConfig } from "@/lib/calendar-sync/oauth-config";
import { loadRemoteSeriesItems } from "@/lib/calendar-sync/remote-series-items";
import { countUnmapEvents, unmapStatements } from "@/lib/calendar-sync/mapping-cleanup";
import { ensureGoogleWatchChannel, stopGoogleWatchChannelsFor } from "@/lib/calendar-sync/push-channels";
import {
  CALENDAR_SYNC_READ_BUDGET_MS,
  CALENDAR_SYNC_WRITE_HOOK_BUDGET_MS,
  scheduleEnsureStudentGoogleChannels,
  schedulePushStudentsCalendarChanges,
  syncCalendarMapping,
  syncStudentCalendarMappings,
} from "@/lib/calendar-sync/sync-runner";
import { CalendarAuthError } from "@/lib/calendar-sync/types";
import { executeDocumentStatementsAtomically } from "@/lib/document-lifecycle-atomic";
import { fetchExternalItemsForUser } from "@/lib/external-items";
import { listLessonGroups, readLessonGroupMemberIds } from "@/lib/lesson-groups";
import { activeStudentProfileCondition } from "@/lib/student-status";
import { getUnifiedItemSpaceLabel } from "@/lib/unified-item-normalization";
import {
  resolveUnifiedItemsQuery,
  selectUnifiedItemsWithinQuery,
  type UnifiedItemsQueryInput,
} from "@/lib/unified-items-query";
import type { UnifiedItem } from "@/lib/utils/unifiedItemUtils";

export type CalendarSyncAvailability = {
  /** EXTERNAL_CALENDAR_ENCRYPTION_KEY가 있어 자격 증명을 저장할 수 있다. 없으면 두 provider 모두 꺼짐. */
  encryptionConfigured: boolean;
  /** GOOGLE_CALENDAR_CLIENT_ID·GOOGLE_CALENDAR_CLIENT_SECRET이 모두 있다. */
  googleConfigured: boolean;
};

/** 학생 캘린더(STUDENT) 또는 그룹 캘린더(GROUP, 2026-11-16 사용자 결정). */
export type CalendarMappingTargetKind = "STUDENT" | "GROUP";

export type CalendarMappingSummary = {
  id: string;
  targetKind: CalendarMappingTargetKind;
  studentId: string | null;
  groupId: string | null;
  /** 학생 이름 또는 그룹 이름. */
  targetName: string;
  /** 그룹 캘린더면 멤버 이름(이름순), 학생 캘린더면 빈 배열. */
  memberNames: string[];
  remoteCalendarId: string;
  remoteCalendarName: string;
  lastSyncedAt: string | null;
  lastError: string | null;
};

export type CalendarConnectionSummary = {
  id: string;
  provider: ExternalCalendarProvider;
  accountLabel: string;
  status: CalendarConnectionStatus;
  lastError: string | null;
  mappings: CalendarMappingSummary[];
};

export type CalendarSyncOverview = {
  availability: CalendarSyncAvailability;
  connections: CalendarConnectionSummary[];
  students: { id: string; name: string }[];
  /** 그룹 캘린더로 고를 수 있는 레슨 그룹(멤버 2명 이상). */
  groups: { id: string; name: string; memberNames: string[] }[];
};

export type RemoteCalendarOption = { id: string; name: string; readOnly: boolean };

export type CalendarSyncFormState = { error?: string; success?: string };

export type SyncedExternalItems = {
  truncated: boolean;
  failed: boolean;
  /** 읽기 전용 외부 항목(iCal 구독 + 원격 반복 일정). */
  items: UnifiedItem[];
  /** 동기화가 포탈 레슨·일정을 만들거나 바꾸거나 지웠다. 화면은 내부 항목을 다시 불러온다. */
  localChanged: boolean;
};

const SETTINGS_PATH = "/dashboard/admin/calendar-sync";
const MAX_APPLE_ID_LENGTH = 320;
const MAX_APP_PASSWORD_LENGTH = 64;
const MAX_LABEL_LENGTH = 200;
const MESSAGES = {
  connectionMissing: "연결 계정을 찾을 수 없습니다. 화면을 새로고침해 주세요.",
  mappingMissing: "캘린더 매핑을 찾을 수 없습니다. 화면을 새로고침해 주세요.",
  studentMissing: "학생을 찾을 수 없습니다.",
  groupMissing: "그룹을 찾을 수 없습니다. 화면을 새로고침해 주세요.",
  needsReauth: "계정 인증이 만료되었습니다. 계정을 다시 연결해 주세요.",
  iCloudInput: "Apple ID와 앱 전용 암호를 입력해 주세요.",
  iCloudRejected: "Apple ID 또는 앱 전용 암호가 맞지 않습니다. appleid.apple.com에서 만든 앱 전용 암호인지 확인해 주세요.",
  iCloudFailed: "iCloud에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.",
  calendarListFailed: "원격 캘린더 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.",
  mappingInput: "연결 계정, 대상(학생·그룹), 캘린더를 모두 골라 주세요.",
  calendarNotFound: "고른 캘린더를 연결 계정에서 찾을 수 없습니다. 목록을 다시 불러와 주세요.",
  calendarReadOnly: "읽기 전용 캘린더에는 연결할 수 없습니다. 쓰기 권한이 있는 캘린더를 골라 주세요.",
  studentAlreadyMapped: "이 학생은 이미 이 계정의 캘린더에 연결되어 있습니다. 기존 연결을 해제한 뒤 다시 지정해 주세요.",
  groupAlreadyMapped: "이 그룹은 이미 이 계정의 그룹 캘린더가 있습니다. 기존 연결을 해제한 뒤 다시 지정해 주세요.",
  calendarAlreadyMapped: "이 캘린더는 이미 다른 학생이나 그룹에 연결되어 있습니다. 여러 학생이 함께 쓰는 캘린더는 그룹을 만든 뒤 그룹 캘린더로 지정해 주세요.",
  mappingConflict: "같은 연결이 이미 있습니다. 화면을 새로고침해 주세요.",
  syncBusy: "다른 동기화가 진행 중입니다. 잠시 후 다시 시도해 주세요.",
} as const;

function readDb(): DrizzleDb {
  return createDbContext().db as unknown as DrizzleDb;
}

function formString(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function iso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function isGoogleConfigured(): boolean {
  return getGoogleCalendarOAuthConfig() !== null;
}

async function findOwnedConnection(ownerId: string, connectionId: string) {
  if (typeof connectionId !== "string" || !connectionId) return null;
  const [row] = await readDb()
    .select()
    .from(calendarConnections)
    .where(and(eq(calendarConnections.id, connectionId), eq(calendarConnections.ownerId, ownerId)))
    .limit(1);
  return row ?? null;
}

async function findOwnedMapping(ownerId: string, mappingId: string) {
  if (typeof mappingId !== "string" || !mappingId) return null;
  const [row] = await readDb()
    .select({
      id: calendarMappings.id,
      connectionId: calendarMappings.connectionId,
      studentId: calendarMappings.studentId,
      groupId: calendarMappings.groupId,
      status: calendarConnections.status,
    })
    .from(calendarMappings)
    .innerJoin(calendarConnections, eq(calendarConnections.id, calendarMappings.connectionId))
    .where(and(eq(calendarMappings.id, mappingId), eq(calendarConnections.ownerId, ownerId)))
    .limit(1);
  return row ?? null;
}

async function markConnectionNeedsReauth(connectionId: string, message: string): Promise<void> {
  await readDb()
    .update(calendarConnections)
    .set({ status: "NEEDS_REAUTH", lastError: message, updatedAt: new Date() })
    .where(eq(calendarConnections.id, connectionId))
    .catch(() => undefined);
}

/** 같은 관리자·provider 연결이 있으면 그 id를 재사용해 자격 증명을 바꾸고(같은 계정이면 매핑 유지) 없으면 새로 만든다. */
async function upsertConnection<P extends ExternalCalendarProvider>(input: {
  ownerId: string;
  provider: P;
  accountLabel: string;
  accountId: string | null;
  credentials: ConnectionCredentials<P>;
  key: Uint8Array;
}): Promise<void> {
  await upsertCalendarConnection(createDbContext(), input);
}

// ─── 관리자 설정 ────────────────────────────────────────

/** 관리자 설정 화면 데이터. */
export async function getCalendarSyncOverview(): Promise<CalendarSyncOverview> {
  const session = await requireAdmin();
  const db = readDb();
  const [connectionRows, mappingRows, studentRows, groupRows] = await Promise.all([
    db
      .select({
        id: calendarConnections.id,
        provider: calendarConnections.provider,
        accountLabel: calendarConnections.accountLabel,
        status: calendarConnections.status,
        lastError: calendarConnections.lastError,
      })
      .from(calendarConnections)
      .where(eq(calendarConnections.ownerId, session.user.id))
      .orderBy(asc(calendarConnections.provider)),
    db
      .select({
        id: calendarMappings.id,
        connectionId: calendarMappings.connectionId,
        studentId: calendarMappings.studentId,
        groupId: calendarMappings.groupId,
        remoteCalendarId: calendarMappings.remoteCalendarId,
        remoteCalendarName: calendarMappings.remoteCalendarName,
        lastSyncedAt: calendarMappings.lastSyncedAt,
        lastError: calendarMappings.lastError,
      })
      .from(calendarMappings)
      .innerJoin(calendarConnections, eq(calendarConnections.id, calendarMappings.connectionId))
      .where(eq(calendarConnections.ownerId, session.user.id)),
    db
      .select({ id: profiles.id, displayName: profiles.displayName, email: profiles.email })
      .from(profiles)
      .where(activeStudentProfileCondition())
      .orderBy(asc(profiles.displayName), asc(profiles.email)),
    listLessonGroups(createDbContext()),
  ]);
  const studentName = new Map(studentRows.map((student) => [student.id, getUnifiedItemSpaceLabel(student)]));
  const groups = groupRows
    .filter((group) => group.memberIds.length >= 2)
    .map((group) => ({
      id: group.id,
      name: group.name,
      memberNames: group.memberIds.map((id) => studentName.get(id) ?? "학생").sort((a, b) => a.localeCompare(b, "ko-KR")),
    }));
  const groupById = new Map(groupRows.map((group) => [group.id, group]));
  const summaries = mappingRows.flatMap((mapping): (CalendarMappingSummary & { connectionId: string })[] => {
    const base = {
      id: mapping.id,
      connectionId: mapping.connectionId,
      remoteCalendarId: mapping.remoteCalendarId,
      remoteCalendarName: mapping.remoteCalendarName,
      lastSyncedAt: iso(mapping.lastSyncedAt),
      lastError: mapping.lastError,
    };
    if (mapping.groupId) {
      const group = groupById.get(mapping.groupId);
      if (!group) return [];
      return [{
        ...base,
        targetKind: "GROUP",
        studentId: null,
        groupId: group.id,
        targetName: group.name,
        memberNames: group.memberIds.map((id) => studentName.get(id) ?? "학생").sort((a, b) => a.localeCompare(b, "ko-KR")),
      }];
    }
    const name = mapping.studentId ? studentName.get(mapping.studentId) : undefined;
    if (!mapping.studentId || !name) return [];
    return [{ ...base, targetKind: "STUDENT", studentId: mapping.studentId, groupId: null, targetName: name, memberNames: [] }];
  });
  // 그룹 캘린더를 먼저, 그다음 학생 캘린더를 이름순으로.
  summaries.sort((a, b) =>
    (a.targetKind === b.targetKind ? 0 : a.targetKind === "GROUP" ? -1 : 1) || a.targetName.localeCompare(b.targetName, "ko-KR"));
  return {
    availability: { encryptionConfigured: isCalendarEncryptionConfigured(), googleConfigured: isGoogleConfigured() },
    connections: connectionRows.map((connection) => ({
      ...connection,
      mappings: summaries
        .filter((mapping) => mapping.connectionId === connection.id)
        .map(({ connectionId: _connectionId, ...mapping }) => {
          void _connectionId;
          return mapping;
        }),
    })),
    students: studentRows.map((student) => ({ id: student.id, name: getUnifiedItemSpaceLabel(student) })),
    groups,
  };
}

/** 학생 한 명 또는 그룹 하나에 대한 캘린더 동기화 상태: 관리자 연결 계정마다 이 대상의 매핑(없으면 null). */
export type CalendarSyncTargetState = {
  availability: CalendarSyncAvailability;
  connections: {
    id: string;
    provider: ExternalCalendarProvider;
    accountLabel: string;
    status: CalendarConnectionStatus;
    mapping: Pick<CalendarMappingSummary, "id" | "remoteCalendarName" | "lastSyncedAt" | "lastError"> | null;
  }[];
  /** 학생 대상일 때만: 학생이 붙인 레슨 캘린더(iCal 읽기 전용)의 제공자. 연결 전이면 null. */
  lessonCalendarProvider?: ExternalCalendarProvider | null;
};

export type CalendarSyncTarget = { kind: "student" | "group"; id: string };

/**
 * 학생 상세 개요 "캘린더" 구역과 그룹 관리 창이 읽는 대상 하나의 동기화 상태(IA-01).
 * 관리자만, 대상은 수강 중인 학생 또는 해제되지 않고 수강 중 멤버가 둘 이상인 그룹만 받는다(saveCalendarMapping과 같은 기준).
 * 대상이 없으면 null.
 */
export async function getCalendarSyncTargetState(target: CalendarSyncTarget): Promise<CalendarSyncTargetState | null> {
  const session = await requireAdmin();
  const db = readDb();
  const id = typeof target?.id === "string" ? target.id : "";
  if (!id) return null;
  if (target.kind === "student") {
    try {
      await requireStudentTarget(id);
    } catch {
      return null;
    }
  } else if (target.kind === "group") {
    const [group] = await db.select({ id: lessonGroups.id }).from(lessonGroups).where(and(eq(lessonGroups.id, id), isNull(lessonGroups.dissolvedAt))).limit(1);
    if (!group || (await readLessonGroupMemberIds(createDbContext(), id)).length < 2) return null;
  } else {
    return null;
  }
  const [connectionRows, mappingRows, subscription] = await Promise.all([
    db
      .select({
        id: calendarConnections.id,
        provider: calendarConnections.provider,
        accountLabel: calendarConnections.accountLabel,
        status: calendarConnections.status,
      })
      .from(calendarConnections)
      .where(eq(calendarConnections.ownerId, session.user.id))
      .orderBy(asc(calendarConnections.provider)),
    db
      .select({
        id: calendarMappings.id,
        connectionId: calendarMappings.connectionId,
        remoteCalendarName: calendarMappings.remoteCalendarName,
        lastSyncedAt: calendarMappings.lastSyncedAt,
        lastError: calendarMappings.lastError,
      })
      .from(calendarMappings)
      .innerJoin(calendarConnections, eq(calendarConnections.id, calendarMappings.connectionId))
      .where(and(
        eq(calendarConnections.ownerId, session.user.id),
        target.kind === "student" ? eq(calendarMappings.studentId, id) : eq(calendarMappings.groupId, id),
      )),
    target.kind === "student"
      ? db
        .select({ provider: externalCalendarSubscriptions.provider })
        .from(externalCalendarSubscriptions)
        .where(eq(externalCalendarSubscriptions.studentId, id))
        .limit(1)
        .then(([row]) => row?.provider ?? null)
      : Promise.resolve(undefined),
  ]);
  return {
    availability: { encryptionConfigured: isCalendarEncryptionConfigured(), googleConfigured: isGoogleConfigured() },
    connections: connectionRows.map((connection) => {
      const mapping = mappingRows.find((row) => row.connectionId === connection.id);
      return {
        ...connection,
        mapping: mapping
          ? { id: mapping.id, remoteCalendarName: mapping.remoteCalendarName, lastSyncedAt: iso(mapping.lastSyncedAt), lastError: mapping.lastError }
          : null,
      };
    }),
    ...(subscription === undefined ? {} : { lessonCalendarProvider: subscription }),
  };
}

/** 연결 계정에서 고를 수 있는 캘린더 목록. */
export async function listRemoteCalendars(
  connectionId: string,
): Promise<{ calendars: RemoteCalendarOption[] } | { error: string }> {
  const session = await requireAdmin();
  const connection = await findOwnedConnection(session.user.id, connectionId);
  if (!connection) return { error: MESSAGES.connectionMissing };
  if (connection.status !== "ACTIVE") return { error: MESSAGES.needsReauth };
  try {
    const client = await createCalendarClientForConnection(createDbContext(), connection);
    const calendars = await client.listCalendars();
    return { calendars: calendars.map((calendar) => ({ id: calendar.id, name: calendar.name, readOnly: calendar.readOnly })) };
  } catch (error) {
    if (error instanceof CalendarAuthError) {
      await markConnectionNeedsReauth(connection.id, CALENDAR_SYNC_MESSAGES.auth);
      revalidatePath(SETTINGS_PATH);
      return { error: MESSAGES.needsReauth };
    }
    if (error instanceof CalendarSyncConfigError) return { error: error.message };
    return { error: MESSAGES.calendarListFailed };
  }
}

/** form fields: appleId, appPassword. 연결 확인(discovery) 뒤 암호화 저장. 암호 원문은 돌려주지 않는다. */
export async function connectICloudCalendar(
  previous: CalendarSyncFormState,
  formData: FormData,
): Promise<CalendarSyncFormState> {
  void previous;
  const session = await requireAdmin();
  if (!isCalendarEncryptionConfigured()) return { error: CALENDAR_SYNC_MESSAGES.encryptionMissing };
  const appleId = formString(formData, "appleId");
  const appPassword = formString(formData, "appPassword");
  if (!appleId || !appPassword || appleId.length > MAX_APPLE_ID_LENGTH || appPassword.length > MAX_APP_PASSWORD_LENGTH) {
    return { error: MESSAGES.iCloudInput };
  }
  let calendarHomeUrl: string;
  try {
    ({ calendarHomeUrl } = await discoverICloudAccount({ appleId, appPassword }));
  } catch (error) {
    return { error: error instanceof CalendarAuthError ? MESSAGES.iCloudRejected : MESSAGES.iCloudFailed };
  }
  try {
    await upsertConnection({
      ownerId: session.user.id,
      provider: "ICLOUD",
      accountLabel: appleId,
      accountId: appleId,
      credentials: { appleId, appPassword, calendarHomeUrl },
      key: requireCalendarEncryptionKey(),
    });
  } catch (error) {
    return { error: error instanceof CalendarSyncConfigError ? error.message : MESSAGES.iCloudFailed };
  }
  revalidatePath(SETTINGS_PATH);
  return { success: "iCloud 계정을 연결했습니다. 학생 상세 개요의 캘린더 구역에서 학생마다 캘린더를 정해 주세요." };
}

// Google 연결 완료는 공개 server action이 아니다. OAuth callback route만 `@/lib/calendar-sync/google-connection`을 부른다.

/** 연결 해제: Google token은 가능하면 revoke, 매핑·연결 기록 삭제. 포탈 레슨·일정은 남긴다. */
export async function disconnectCalendarConnection(
  connectionId: string,
): Promise<CalendarSyncFormState> {
  const session = await requireAdmin();
  const connection = await findOwnedConnection(session.user.id, connectionId);
  if (!connection) return { error: MESSAGES.connectionMissing };
  // 변경 알림 channel은 token 폐기 전에 중지한다(폐기 뒤에는 stop을 부를 수 없다). 실패는 해제를 막지 않는다.
  await stopGoogleWatchChannelsFor(createDbContext(), { connectionId: connection.id }).catch(() => undefined);
  // 폐기할 token은 지우기 전에 읽어 두고, 연결 기록을 먼저 지운 뒤 폐기한다.
  // 지우기가 실패했는데 token만 죽어 연결이 ACTIVE로 남는 일이 없게 한다.
  let refreshToken: string | null = null;
  if (connection.provider === "GOOGLE") {
    try {
      const credentials = await decryptConnectionCredentials({
        connectionId: connection.id,
        provider: "GOOGLE",
        encryptedCredentials: connection.encryptedCredentials,
        credentialsIv: connection.credentialsIv,
        key: requireCalendarEncryptionKey(),
      });
      refreshToken = credentials.refreshToken;
    } catch {
      // 풀 수 없는 자격 증명은 폐기할 수 없다. 해제는 계속한다.
    }
  }
  await readDb()
    .delete(calendarConnections)
    .where(and(eq(calendarConnections.id, connection.id), eq(calendarConnections.ownerId, session.user.id)));
  if (refreshToken) {
    // 폐기 실패(이미 무효·네트워크)는 연결 해제를 막지 않는다. Google 계정 설정에서도 접근을 끊을 수 있다.
    await revokeGoogleToken({ token: refreshToken }).catch(() => undefined);
  }
  revalidatePath(SETTINGS_PATH);
  return { success: "연결을 해제했습니다. 포탈의 레슨·일정은 그대로 남습니다." };
}

/** form `target` 값: `student:<id>` 또는 `group:<id>`. 예전 form의 `studentId`도 받는다. */
function readMappingTarget(formData: FormData): { kind: "student" | "group"; id: string } | null {
  const target = formString(formData, "target");
  const match = /^(student|group):(.+)$/u.exec(target);
  if (match) return { kind: match[1] as "student" | "group", id: match[2] };
  const studentId = formString(formData, "studentId");
  return studentId ? { kind: "student", id: studentId } : null;
}

/**
 * form fields: connectionId, target(`student:<id>`·`group:<id>`) 또는 studentId, remoteCalendarId. 저장 뒤 첫 전체 동기화를 실행한다.
 * 그룹 캘린더를 정하면 멤버 개인 캘린더의 그룹레슨 사본을 응답 뒤 정리한다.
 */
export async function saveCalendarMapping(
  previous: CalendarSyncFormState,
  formData: FormData,
): Promise<CalendarSyncFormState> {
  void previous;
  const session = await requireAdmin();
  const connectionId = formString(formData, "connectionId");
  const target = readMappingTarget(formData);
  const remoteCalendarId = formString(formData, "remoteCalendarId");
  if (!connectionId || !target || !remoteCalendarId) return { error: MESSAGES.mappingInput };
  const db = readDb();
  if (target.kind === "student") {
    try {
      await requireStudentTarget(target.id);
    } catch {
      return { error: MESSAGES.studentMissing };
    }
  } else {
    const [group] = await db.select({ id: lessonGroups.id }).from(lessonGroups).where(and(eq(lessonGroups.id, target.id), isNull(lessonGroups.dissolvedAt))).limit(1);
    if (!group) return { error: MESSAGES.groupMissing };
    // 화면은 수강 중인 멤버가 둘 이상인 그룹만 고르게 한다. 서버도 같은 기준으로 받는다.
    if ((await readLessonGroupMemberIds(createDbContext(), target.id)).length < 2) return { error: MESSAGES.groupMissing };
  }
  const connection = await findOwnedConnection(session.user.id, connectionId);
  if (!connection) return { error: MESSAGES.connectionMissing };
  if (connection.status !== "ACTIVE") return { error: MESSAGES.needsReauth };

  const existing = await db
    .select({ studentId: calendarMappings.studentId, groupId: calendarMappings.groupId, remoteCalendarId: calendarMappings.remoteCalendarId })
    .from(calendarMappings)
    .where(eq(calendarMappings.connectionId, connection.id));
  if (target.kind === "student" && existing.some((mapping) => mapping.studentId === target.id)) return { error: MESSAGES.studentAlreadyMapped };
  if (target.kind === "group" && existing.some((mapping) => mapping.groupId === target.id)) return { error: MESSAGES.groupAlreadyMapped };
  if (existing.some((mapping) => mapping.remoteCalendarId === remoteCalendarId)) return { error: MESSAGES.calendarAlreadyMapped };

  const ctx = createDbContext();
  let calendarName: string;
  try {
    const client = await createCalendarClientForConnection(ctx, connection);
    const calendar = (await client.listCalendars()).find((candidate) => candidate.id === remoteCalendarId);
    if (!calendar) return { error: MESSAGES.calendarNotFound };
    if (calendar.readOnly) return { error: MESSAGES.calendarReadOnly };
    calendarName = calendar.name.trim().slice(0, MAX_LABEL_LENGTH) || "캘린더";
  } catch (error) {
    if (error instanceof CalendarAuthError) {
      await markConnectionNeedsReauth(connection.id, CALENDAR_SYNC_MESSAGES.auth);
      revalidatePath(SETTINGS_PATH);
      return { error: MESSAGES.needsReauth };
    }
    if (error instanceof CalendarSyncConfigError) return { error: error.message };
    return { error: MESSAGES.calendarListFailed };
  }

  const mappingId = crypto.randomUUID();
  try {
    await db.insert(calendarMappings).values({
      id: mappingId,
      connectionId: connection.id,
      studentId: target.kind === "student" ? target.id : null,
      groupId: target.kind === "group" ? target.id : null,
      remoteCalendarId,
      remoteCalendarName: calendarName,
    });
  } catch {
    return { error: MESSAGES.mappingConflict };
  }

  const result = await syncCalendarMapping(ctx, mappingId, { force: true }).catch(() => null);
  // Google 매핑은 변경 알림 channel을 등록한다(https 주소일 때만, 실패는 저장 결과에 영향 없음).
  await ensureGoogleWatchChannel(ctx, mappingId).catch(() => undefined);
  if (target.kind === "group") {
    // 같은 계정에서는 그룹레슨을 이제 그룹 캘린더가 올린다. 그 계정 멤버 개인 캘린더의 사본을 응답 뒤 지운다(best-effort).
    await schedulePushStudentsCalendarChanges(await readLessonGroupMemberIds(ctx, target.id)).catch(() => undefined);
  }
  revalidatePath(SETTINGS_PATH);
  if (!result || result.status === "failed") {
    return { success: `캘린더를 연결했습니다. 첫 동기화는 실패했습니다: ${result?.error ?? CALENDAR_SYNC_MESSAGES.provider}` };
  }
  return { success: "캘린더를 연결하고 첫 동기화를 마쳤습니다." };
}

/**
 * 매핑을 풀고, 그 캘린더와 link로 이어진 포탈 일정을 함께 지운다(2026-11-17 사용자 결정, 범위는 mapping-cleanup).
 * 레슨과 원격 캘린더의 일정은 남는다.
 */
export async function removeCalendarMapping(mappingId: string): Promise<CalendarSyncFormState> {
  const session = await requireAdmin();
  const mapping = await findOwnedMapping(session.user.id, mappingId);
  if (!mapping) return { error: MESSAGES.mappingMissing };
  const ctx = createDbContext();
  // 포탈에서 고쳤지만 아직 원격에 보내지 못한 변경을 먼저 내보낸다(2026-11-13 사용자 결정). 해제하면 이 캘린더의 포탈
  // 일정은 지워지므로, 보내지 않으면 그 수정은 어디에도 남지 않는다. 다른 캘린더에도 이어져 남는 일정은 다시 지정할 때
  // 원격 일정과 내용이 같아야 한 벌로 이어진다. best-effort다: 원격 실패·시간 상한·다른 실행의 lease·비활성 연결이어도
  // 해제는 그대로 진행한다.
  await syncCalendarMapping(ctx, mapping.id, { mode: "push", deadline: Date.now() + CALENDAR_SYNC_WRITE_HOOK_BUDGET_MS }).catch(() => undefined);
  // 변경 알림 channel을 먼저 중지한다(best-effort). 행은 매핑 삭제 cascade로도 지워진다.
  await stopGoogleWatchChannelsFor(ctx, { mappingId: mapping.id }).catch(() => undefined);
  const target = { mappingId: mapping.id, studentId: mapping.studentId, groupId: mapping.groupId };
  const removedEvents = await countUnmapEvents(ctx, target);
  await executeDocumentStatementsAtomically(ctx, unmapStatements(target));
  if (mapping.groupId) {
    // 이 계정의 멤버 개인 캘린더로 그룹레슨이 돌아간다(엔진이 계정별로 판단). 지운 그룹 일정 사본이 다른 계정
    // 개인 캘린더에 올라가 있었으면 그 사본도 이때 지워진다. 응답 뒤 맞춘다.
    await schedulePushStudentsCalendarChanges(await readLessonGroupMemberIds(ctx, mapping.groupId)).catch(() => undefined);
  }
  revalidatePath(SETTINGS_PATH);
  revalidatePath("/dashboard/student");
  revalidatePath("/dashboard/admin");
  if (removedEvents === 0) return { success: "캘린더 연결을 해제했습니다. 레슨과 원격 캘린더의 일정은 남습니다." };
  const what = mapping.groupId ? "그룹 일정" : "포탈 일정";
  return { success: `캘린더 연결을 해제하고 ${what} ${removedEvents}개를 지웠습니다. 레슨과 원격 캘린더의 일정은 남습니다.` };
}

export async function syncCalendarMappingNow(mappingId: string): Promise<CalendarSyncFormState> {
  const session = await requireAdmin();
  const mapping = await findOwnedMapping(session.user.id, mappingId);
  if (!mapping) return { error: MESSAGES.mappingMissing };
  if (mapping.status !== "ACTIVE") return { error: MESSAGES.needsReauth };
  let result;
  try {
    result = await syncCalendarMapping(createDbContext(), mapping.id, { force: true });
  } catch (error) {
    return { error: calendarSyncErrorMessage(error) };
  }
  revalidatePath(SETTINGS_PATH);
  if (result.status === "failed") return { error: result.error };
  if (result.status === "skipped") return { error: result.reason === "inactive" ? MESSAGES.needsReauth : MESSAGES.syncBusy };
  if (result.localChanged) revalidatePath("/dashboard/student");
  return { success: result.partial ? "동기화했습니다. 남은 항목은 다음 동기화에서 이어서 반영합니다." : "동기화를 마쳤습니다." };
}

// ─── 학생·캘린더 화면 ────────────────────────────────────

/** 학생 본인은 studentId를 무시하고 자기 자신, 관리자는 지정한 학생(검증)·미지정이면 자기 자신. */
async function resolveCalendarTarget(studentId: string | undefined): Promise<{ targetId: string; readOnly: boolean }> {
  const session = await requireAuth();
  if (session.user.role === "admin" && typeof studentId === "string" && studentId) {
    await requireStudentTarget(studentId);
    return { targetId: studentId, readOnly: false };
  }
  return { targetId: session.user.id, readOnly: session.studentView === true };
}

/**
 * 캘린더 화면이 hydration 뒤 부른다. 증분 동기화(60초 throttle, lease)를 한 뒤 읽기 전용 외부 항목을 돌려준다.
 * studentId 생략 = 학생 본인, 지정 = 관리자의 대상 학생.
 */
export async function syncAndGetExternalItems(input: {
  studentId?: string;
  query?: UnifiedItemsQueryInput;
  /** 보이는 기간의 사본을 이어 읽을 때는 원격 동기화를 다시 시작하지 않는다. */
  page?: number;
}): Promise<SyncedExternalItems> {
  const { targetId, readOnly } = await resolveCalendarTarget(input?.studentId);
  const query = resolveUnifiedItemsQuery(input?.query);
  const ctx = createDbContext();

  const page = input?.page ?? 0;
  if (!Number.isSafeInteger(page) || page < 0 || page > 100) throw new RangeError("일정 조회 범위를 확인해 주세요.");
  let localChanged = false;
  // 학생 시선은 원격 캘린더를 맞추지 않고 이미 저장된 사본만 읽는다.
  if (input?.page === undefined && !readOnly) {
    try {
      ({ localChanged } = await syncStudentCalendarMappings(ctx, targetId, {
        deadline: Date.now() + CALENDAR_SYNC_READ_BUDGET_MS,
      }));
    } catch {
      // 원격 동기화 실패에도 이미 저장한 반복 사본은 보여 준다.
    }
    await scheduleEnsureStudentGoogleChannels(targetId, ctx);
  }
  const options = { offset: page * query.limit, nearest: input?.query?.start ? undefined : new Date() };
  let failed = false;
  const unavailable = (): UnifiedItem[] => {
    failed = true;
    return [];
  };
  const [subscriptionItems, seriesItems] = await Promise.all([
    fetchExternalItemsForUser(targetId, input?.query, { ...options, strict: true }).catch(unavailable),
    (async () => {
      if (!query.types.includes("EVENT")) return [] as UnifiedItem[];
      const db = ctx.db as unknown as DrizzleDb;
      const [profile] = await db
        .select({ displayName: profiles.displayName, email: profiles.email })
        .from(profiles)
        .where(eq(profiles.id, targetId))
        .limit(1);
      if (!profile) return [] as UnifiedItem[];
      const items = await loadRemoteSeriesItems(db, {
        studentId: targetId,
        spaceLabel: getUnifiedItemSpaceLabel(profile),
        window: { start: query.start, end: query.end },
        onSeriesError: () => { failed = true; },
      });
      return selectUnifiedItemsWithinQuery(items, query, options);
    })().catch(unavailable),
  ]);
  return { items: [...subscriptionItems, ...seriesItems], localChanged, failed,
    truncated: subscriptionItems.length >= query.limit || seriesItems.length >= query.limit };
}
