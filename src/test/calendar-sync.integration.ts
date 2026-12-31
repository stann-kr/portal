import assert from "node:assert/strict";
import { after, before, mock, test, type TestContext } from "node:test";
import { eq } from "drizzle-orm";
import type { AuthSession } from "@/lib/auth-guard";
import {
  calendarConnections,
  calendarEvents,
  calendarGroupEvents,
  calendarMappings,
  calendarPushChannels,
  calendarRemoteSeries,
  calendarSyncLinks,
  lessonGroupMembers,
  lessonGroups,
  lessons,
  privateNotes,
  profiles,
} from "@/db/schema";
import { createIsolatedPortalD1, type IsolatedPortalD1 } from "@/test/isolated-d1";
import { FakeCalendar } from "@/lib/calendar-sync/fake-calendar-client";
import { FakeGoogleChannels } from "@/lib/calendar-sync/fake-channel-api";
import { CalendarProviderError, type CalendarProviderClient } from "@/lib/calendar-sync/types";

type PortalTestDb = IsolatedPortalD1["db"];

const TEST_KEY = Buffer.alloc(32, 7).toString("base64");
const APP_PASSWORD = "abcd-efgh-ijkl-mnop";

let activeDb: PortalTestDb | null = null;
let activeSession = createSession("student-1", "student");
let syncActions: typeof import("@/lib/actions/calendarSync");
let lessonActions: typeof import("@/lib/actions/lessons");
let calendarEventActions: typeof import("@/lib/actions/calendarEvents");
let lessonGroupActions: typeof import("@/lib/actions/lessonGroups");
let clientFactory: typeof import("@/lib/calendar-sync/client-factory");
let googleConnection: typeof import("@/lib/calendar-sync/google-connection");
let connectionStore: typeof import("@/lib/calendar-sync/connection-store");
let scheduledSync: typeof import("@/lib/calendar-sync/scheduled-sync");
let notifyRoute: typeof import("@/app/api/calendar-connections/google/notify/route");
const previousKey = process.env.EXTERNAL_CALENDAR_ENCRYPTION_KEY;
const previousFetch = globalThis.fetch;

function createSession(id: string, role: "admin" | "student"): AuthSession {
  return {
    expires: "2099-01-01T00:00:00.000Z",
    user: { id, role, name: id, email: `${id}@example.com`, image: null },
  };
}

function requireActiveDb(): PortalTestDb {
  if (!activeDb) throw new Error("격리 D1 테스트 DB가 준비되지 않았습니다.");
  return activeDb;
}

mock.module("@/auth", {
  namedExports: { auth: async () => activeSession, signIn: async () => "/dashboard" },
});
mock.module("@/db/client", {
  namedExports: {
    createDb: () => requireActiveDb(),
    createDbContext: () => ({ kind: "d1", db: requireActiveDb() }),
  },
});
mock.module("next/cache", { namedExports: { revalidatePath: () => undefined } });

before(async () => {
  // 실제 Google·iCloud로 나가는 요청이 없어야 한다.
  globalThis.fetch = (async () => {
    throw new Error("network is disabled in calendar sync tests");
  }) as typeof fetch;
  [syncActions, lessonActions, calendarEventActions, clientFactory, scheduledSync, notifyRoute, googleConnection] = await Promise.all([
    import("@/lib/actions/calendarSync"),
    import("@/lib/actions/lessons"),
    import("@/lib/actions/calendarEvents"),
    import("@/lib/calendar-sync/client-factory"),
    import("@/lib/calendar-sync/scheduled-sync"),
    import("@/app/api/calendar-connections/google/notify/route"),
    import("@/lib/calendar-sync/google-connection"),
  ]);
  connectionStore = await import("@/lib/calendar-sync/connection-store");
  lessonGroupActions = await import("@/lib/actions/lessonGroups");
});

after(() => {
  globalThis.fetch = previousFetch;
  if (previousKey === undefined) delete process.env.EXTERNAL_CALENDAR_ENCRYPTION_KEY;
  else process.env.EXTERNAL_CALENDAR_ENCRYPTION_KEY = previousKey;
  clientFactory?.setCalendarClientFactoryForTests(null);
  clientFactory?.setICloudDiscoveryForTests(null);
  clientFactory?.setGoogleChannelApiFactoryForTests(null);
  mock.restoreAll();
});

async function setup(context: TestContext, session: AuthSession, options: { key?: boolean } = {}) {
  const isolated = await createIsolatedPortalD1();
  activeDb = isolated.db;
  activeSession = session;
  if (options.key === false) delete process.env.EXTERNAL_CALENDAR_ENCRYPTION_KEY;
  else process.env.EXTERNAL_CALENDAR_ENCRYPTION_KEY = TEST_KEY;
  const remote = new FakeCalendar();
  clientFactory.setCalendarClientFactoryForTests(async () => remote);
  clientFactory.setICloudDiscoveryForTests(async ({ appPassword }) => {
    if (appPassword !== APP_PASSWORD) {
      const { CalendarAuthError } = await import("@/lib/calendar-sync/types");
      throw new CalendarAuthError("rejected", { status: 401 });
    }
    return { calendarHomeUrl: "https://p01-caldav.icloud.com/123/calendars/" };
  });
  context.after(async () => {
    activeDb = null;
    clientFactory.setCalendarClientFactoryForTests(null);
    clientFactory.setICloudDiscoveryForTests(null);
    await isolated.dispose();
  });
  const db = isolated.db;
  for (const [id, role] of [["admin-1", "admin"], ["student-1", "student"], ["student-2", "student"]] as const) {
    await db.insert(profiles).values({ id, email: `${id}@example.com`, displayName: id, role });
  }
  return { db, remote };
}

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

async function connectAndMap(db: PortalTestDb, studentId = "student-1"): Promise<{ connectionId: string; mappingId: string }> {
  const connected = await syncActions.connectICloudCalendar({}, form({ appleId: "teacher@icloud.com", appPassword: APP_PASSWORD }));
  assert.ok(connected.success, connected.error);
  const [connection] = await db.select().from(calendarConnections);
  const saved = await syncActions.saveCalendarMapping({}, form({ connectionId: connection.id, studentId, remoteCalendarId: "cal-1" }));
  assert.ok(saved.success, saved.error);
  const [mapping] = await db.select().from(calendarMappings).where(eq(calendarMappings.studentId, studentId));
  return { connectionId: connection.id, mappingId: mapping.id };
}

test("학생은 연결·매핑·동기화 관리자 action을 부를 수 없다", { concurrency: false }, async (context) => {
  await setup(context, createSession("student-1", "student"));
  const calls: Array<[string, () => Promise<unknown>]> = [
    ["overview", () => syncActions.getCalendarSyncOverview()],
    ["targetState", () => syncActions.getCalendarSyncTargetState({ kind: "student", id: "student-1" })],
    ["list", () => syncActions.listRemoteCalendars("any")],
    ["icloud", () => syncActions.connectICloudCalendar({}, form({ appleId: "x@icloud.com", appPassword: APP_PASSWORD }))],
    ["google", () => googleConnection.completeGoogleCalendarConnection({ code: "code", codeVerifier: "verifier" })],
    ["disconnect", () => syncActions.disconnectCalendarConnection("any")],
    ["save", () => syncActions.saveCalendarMapping({}, form({ connectionId: "c", studentId: "student-1", remoteCalendarId: "cal-1" }))],
    ["remove", () => syncActions.removeCalendarMapping("any")],
    ["syncNow", () => syncActions.syncCalendarMappingNow("any")],
  ];
  for (const [name, call] of calls) {
    await assert.rejects(call(), /Admin only/u, `${name}는 관리자 전용`);
  }
  assert.equal((await requireActiveDb().select().from(calendarConnections)).length, 0);
});

test("Google 연결 완료는 공개 server action으로 노출하지 않고 callback route 전용 module에서만 부른다", { concurrency: false }, async (context) => {
  await setup(context, createSession("admin-1", "admin"));
  // "use server" 파일의 export는 모두 공개 action이다. 임의 code·verifier로 callback의 state·만료·관리자 결속을 우회할 수 없어야 한다.
  assert.equal((syncActions as Record<string, unknown>).completeGoogleCalendarConnection, undefined);
  assert.equal(typeof googleConnection.completeGoogleCalendarConnection, "function");
  const { readFileSync } = await import("node:fs");
  const route = readFileSync("src/app/api/calendar-connections/google/callback/route.ts", "utf8");
  assert.match(route, /from "@\/lib\/calendar-sync\/google-connection"/u);
  assert.doesNotMatch(readFileSync("src/lib/calendar-sync/google-connection.ts", "utf8"), /^["']use server["']/mu);
  activeSession = createSession("student-1", "student");
  await assert.rejects(googleConnection.completeGoogleCalendarConnection({ code: "code", codeVerifier: "verifier" }), /Admin only/u);
});

test("학생 조회는 다른 studentId를 무시하고 본인 동기화 항목만, 관리자는 실제 학생만 대상으로 한다", { concurrency: false }, async (context) => {
  const { db, remote } = await setup(context, createSession("admin-1", "admin"));
  await connectAndMap(db, "student-1");
  remote.calendars.push({ id: "cal-2", name: "두 번째", readOnly: false });
  const [connection] = await db.select().from(calendarConnections);
  const saved = await syncActions.saveCalendarMapping({}, form({ connectionId: connection.id, studentId: "student-2", remoteCalendarId: "cal-2" }));
  assert.ok(saved.success, saved.error);
  const mappings = await db.select().from(calendarMappings);
  const seriesIcs = (summary: string) => [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//test//EN", "BEGIN:VEVENT", `UID:${summary}@example.com`,
    "DTSTAMP:20261001T000000Z", "DTSTART:20261102T100000Z", "DTEND:20261102T110000Z", "RRULE:FREQ=WEEKLY;COUNT=2",
    `SUMMARY:${summary}`, "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
  for (const mapping of mappings) {
    await db.insert(calendarRemoteSeries).values({
      mappingId: mapping.id,
      remoteId: `series-${mapping.studentId}`,
      seriesKey: `${mapping.studentId}@example.com`,
      icsText: seriesIcs(mapping.studentId ?? ""),
    });
  }

  activeSession = createSession("student-1", "student");
  const result = await syncActions.syncAndGetExternalItems({
    studentId: "student-2",
    query: { start: "2026-10-01", end: "2027-01-31" },
  });
  assert.equal(result.items.length, 2);
  assert.ok(result.items.every((item) => item.space?.studentId === "student-1" && item.title === "student-1"));
  assert.ok(result.items.every((item) => item.source?.kind === "ICLOUD_CALENDAR"));

  activeSession = createSession("admin-1", "admin");
  const adminView = await syncActions.syncAndGetExternalItems({ studentId: "student-2", query: { start: "2026-10-01", end: "2027-01-31" } });
  assert.ok(adminView.items.length > 0 && adminView.items.every((item) => item.space?.studentId === "student-2"));
  await assert.rejects(syncActions.syncAndGetExternalItems({ studentId: "admin-1" }), /Student not found/u);
  const invalid = await syncActions.saveCalendarMapping({}, form({ connectionId: connection.id, studentId: "missing-student", remoteCalendarId: "cal-1" }));
  assert.equal(invalid.error, "학생을 찾을 수 없습니다.");
});

test("암호화 key가 없으면 연결이 꺼지고 '설정 필요' 오류를 돌려준다", { concurrency: false }, async (context) => {
  await setup(context, createSession("admin-1", "admin"), { key: false });
  const overview = await syncActions.getCalendarSyncOverview();
  assert.equal(overview.availability.encryptionConfigured, false);
  assert.deepEqual(overview.connections, []);
  const result = await syncActions.connectICloudCalendar({}, form({ appleId: "teacher@icloud.com", appPassword: APP_PASSWORD }));
  assert.match(result.error ?? "", /설정 필요/u);
  assert.equal((await requireActiveDb().select().from(calendarConnections)).length, 0);
});

test("iCloud 자격 증명은 암호화해 저장하고 overview로 돌려주지 않으며 재연결은 같은 연결을 갱신한다", { concurrency: false }, async (context) => {
  const { db } = await setup(context, createSession("admin-1", "admin"));
  const rejected = await syncActions.connectICloudCalendar({}, form({ appleId: "teacher@icloud.com", appPassword: "wrong-password" }));
  assert.match(rejected.error ?? "", /앱 전용 암호/u);
  assert.doesNotMatch(rejected.error ?? "", /wrong-password/u);

  const { connectionId } = await connectAndMap(db);
  const [stored] = await db.select().from(calendarConnections);
  assert.equal(stored.provider, "ICLOUD");
  assert.equal(stored.accountLabel, "teacher@icloud.com");
  assert.doesNotMatch(JSON.stringify(stored), new RegExp(APP_PASSWORD, "u"));
  assert.doesNotMatch(stored.encryptedCredentials, /teacher|icloud|calendars/u);

  const overview = await syncActions.getCalendarSyncOverview();
  const serialized = JSON.stringify(overview);
  assert.doesNotMatch(serialized, new RegExp(APP_PASSWORD, "u"));
  assert.doesNotMatch(serialized, new RegExp(stored.encryptedCredentials.slice(0, 16), "u"));
  assert.equal(overview.availability.encryptionConfigured, true);
  assert.equal(overview.connections.length, 1);
  assert.equal(overview.connections[0].mappings.length, 1);
  assert.equal(overview.connections[0].mappings[0].targetName, "student-1");
  // 학생 상세 캘린더 구역(IA-01): 그 학생의 매핑만, 실제 수강 중 학생만 받는다. 자격 증명은 돌려주지 않는다.
  const own = await syncActions.getCalendarSyncTargetState({ kind: "student", id: "student-1" });
  assert.equal(own?.connections[0]?.mapping?.id, overview.connections[0].mappings[0].id);
  assert.equal(own?.lessonCalendarProvider, null);
  assert.doesNotMatch(JSON.stringify(own), new RegExp(APP_PASSWORD, "u"));
  assert.equal((await syncActions.getCalendarSyncTargetState({ kind: "student", id: "student-2" }))?.connections[0]?.mapping, null);
  assert.equal(await syncActions.getCalendarSyncTargetState({ kind: "student", id: "admin-1" }), null);
  assert.equal(await syncActions.getCalendarSyncTargetState({ kind: "group", id: "missing-group" }), null);

  await db.update(calendarConnections).set({ status: "NEEDS_REAUTH", lastError: "x" }).where(eq(calendarConnections.id, connectionId));
  const reconnected = await syncActions.connectICloudCalendar({}, form({ appleId: "teacher@icloud.com", appPassword: APP_PASSWORD }));
  assert.ok(reconnected.success);
  const rows = await db.select().from(calendarConnections);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, connectionId, "재연결은 같은 연결 id를 유지해 매핑을 보존한다");
  assert.equal(rows[0].status, "ACTIVE");
  assert.equal(rows[0].lastError, null);
  assert.equal((await db.select().from(calendarMappings)).length, 1);

  // 같은 학생·같은 캘린더 중복 매핑은 친절한 오류로 막는다.
  const duplicate = await syncActions.saveCalendarMapping({}, form({ connectionId, studentId: "student-1", remoteCalendarId: "cal-1" }));
  assert.match(duplicate.error ?? "", /이미/u);
  const taken = await syncActions.saveCalendarMapping({}, form({ connectionId, studentId: "student-2", remoteCalendarId: "cal-1" }));
  assert.match(taken.error ?? "", /다른 학생/u);

  const disconnected = await syncActions.disconnectCalendarConnection(connectionId);
  assert.ok(disconnected.success);
  assert.equal((await db.select().from(calendarConnections)).length, 0);
  assert.equal((await db.select().from(calendarMappings)).length, 0);
});

test("레슨·일정 쓰기는 매핑이 있으면 원격에 push하고 provider 실패는 로컬 action을 실패시키지 않는다", { concurrency: false }, async (context) => {
  const { db, remote } = await setup(context, createSession("admin-1", "admin"));
  await db.insert(lessons).values({ id: "lesson-existing", studentId: "student-1", scheduledAt: new Date(Date.now() + 2 * 86_400_000) });
  const { mappingId } = await connectAndMap(db);
  assert.equal(remote.events.size, 1, "매핑 저장 뒤 첫 동기화가 기존 레슨을 보낸다");

  const created = await lessonActions.createLesson("student-1", {}, form({ scheduledAt: new Date(Date.now() + 3 * 86_400_000).toISOString() }));
  assert.ok(created.success);
  const lessonId = created.lesson!.id;
  const pushed = [...remote.events.values()].find((event) => event.portalRef === `lesson:${lessonId}`);
  assert.ok(pushed, "레슨 생성이 원격에 바로 반영된다");

  const movedTo = new Date(Date.now() + 4 * 86_400_000);
  movedTo.setUTCSeconds(0, 0);
  const moved = await lessonActions.moveLesson(lessonId, "student-1", movedTo.toISOString());
  assert.ok(moved.success);
  assert.equal(remote.events.get(pushed.remoteId)!.start.getTime(), movedTo.getTime());

  await lessonActions.deleteLesson(lessonId, "student-1", (await lessonActions.getLessonDeletion(lessonId, "student-1", +movedTo))!);
  assert.equal(remote.events.has(pushed.remoteId), false, "레슨 삭제가 원격 사본을 지운다");
  assert.equal((await db.select().from(calendarSyncLinks).where(eq(calendarSyncLinks.localId, lessonId))).length, 0);

  // 학생 본인 일정도 같은 매핑으로 보낸다.
  activeSession = createSession("student-1", "student");
  const event = await calendarEventActions.createCalendarEvent({}, form({
    title: "개인 연습",
    eventType: "PRACTICE",
    startTime: new Date(Date.now() + 5 * 86_400_000).toISOString(),
  }));
  assert.ok(event.id, event.error);
  assert.ok([...remote.events.values()].some((entry) => entry.portalRef === `event:${event.id}`));
  await calendarEventActions.deleteCalendarEvent(event.id!);
  assert.ok(![...remote.events.values()].some((entry) => entry.portalRef === `event:${event.id}`));

  // provider 장애: 로컬 쓰기는 성공하고 오류는 매핑 last_error에만 남는다.
  activeSession = createSession("admin-1", "admin");
  remote.failAll = new CalendarProviderError("provider down with secret-body", { status: 503 });
  const createdWhileDown = await lessonActions.createLesson("student-1", {}, form({ scheduledAt: new Date(Date.now() + 6 * 86_400_000).toISOString() }));
  assert.ok(createdWhileDown.success);
  assert.equal((await db.select().from(lessons).where(eq(lessons.id, createdWhileDown.lesson!.id))).length, 1);
  const [mapping] = await db.select().from(calendarMappings).where(eq(calendarMappings.id, mappingId));
  assert.ok(mapping.lastError);
  assert.doesNotMatch(mapping.lastError ?? "", /secret-body/u);
  await lessonActions.deleteLesson(createdWhileDown.lesson!.id, "student-1", (await lessonActions.getLessonDeletion(createdWhileDown.lesson!.id, "student-1", Date.parse(createdWhileDown.lesson!.scheduledAt)))!);
  assert.equal((await db.select().from(lessons).where(eq(lessons.id, createdWhileDown.lesson!.id))).length, 0, "원격 실패와 무관하게 로컬 삭제는 끝난다");
  const tombstones = await db.select().from(calendarSyncLinks).where(eq(calendarSyncLinks.localId, createdWhileDown.lesson!.id));
  assert.ok(tombstones.every((link) => link.localFingerprint === "DELETED"));

  // 복구 뒤 관리자 수동 동기화가 남은 일을 처리한다.
  remote.failAll = null;
  const now = await syncActions.syncCalendarMappingNow(mappingId);
  assert.ok(now.success, now.error);
  assert.equal((await db.select().from(calendarSyncLinks).where(eq(calendarSyncLinks.localId, createdWhileDown.lesson!.id))).length, 0);
  assert.equal([...remote.events.values()].filter((entry) => entry.portalRef?.startsWith("lesson:")).length, 1);
});

test("지운 항목만 정리하는 동기화는 지운 레슨이 100개를 넘어도 실패하지 않고 이어서 원격 사본을 모두 지운다", { concurrency: false }, async (context) => {
  const { db, remote } = await setup(context, createSession("admin-1", "admin"));
  // D1은 한 문장에 bind 값을 100개까지만 받는다. 지운 레슨 id를 그대로 bind하면 이 개수에서 조회가 실패한다.
  const { mappingId } = await connectAndMap(db);
  // 수강 종료와 함께 예정 레슨을 지운 뒤의 상태: 원격 사본과 DELETED link만 남고 로컬 레슨 행은 없다.
  const firstStart = Date.now() + 86_400_000;
  const links = Array.from({ length: 101 }, (_, index) => {
    const start = new Date(firstStart + index * 3_600_000);
    const copy = remote.remoteAdd({ title: "레슨", start, end: new Date(start.getTime() + 3_600_000), portalRef: `lesson:lesson-bulk-${index}` });
    return {
      id: `link-bulk-${index}`,
      mappingId,
      localKind: "LESSON" as const,
      localId: `lesson-bulk-${index}`,
      remoteId: copy.remoteId,
      etag: copy.etag,
      localFingerprint: "DELETED",
    };
  });
  for (let offset = 0; offset < links.length; offset += 10) {
    await db.insert(calendarSyncLinks).values(links.slice(offset, offset + 10));
  }
  assert.equal(remote.events.size, links.length);

  const { listArchivedMappingIdsWithDeletedLinks, syncCalendarMapping } = await import("@/lib/calendar-sync/mapping-sync");
  const { CALENDAR_SYNC_MAX_REMOTE_WRITES } = await import("@/lib/calendar-sync/engine");
  // 한 실행이 지우는 원격 사본 수에는 상한이 있다. 남은 몫은 다음 실행이 이어서 지운다.
  const first = await syncCalendarMapping({ kind: "d1", db }, mappingId, { mode: "pruneDeleted" });
  assert.equal(first.status, "synced", JSON.stringify(first));
  assert.equal(remote.events.size, links.length - CALENDAR_SYNC_MAX_REMOTE_WRITES);
  // 예약 동기화가 이어서 지울 대상은 수강 종료한 학생의 매핑 가운데 표시가 남은 것이다.
  assert.deepEqual(await listArchivedMappingIdsWithDeletedLinks({ kind: "d1", db }), [], "수강 중인 학생의 매핑은 대상이 아니다");
  await db.update(profiles).set({ accountStatus: "ARCHIVED" }).where(eq(profiles.id, "student-1"));
  assert.deepEqual(await listArchivedMappingIdsWithDeletedLinks({ kind: "d1", db }), [mappingId]);
  await db.update(profiles).set({ accountStatus: "COMMUNITY" }).where(eq(profiles.id, "student-1"));
  assert.deepEqual(await listArchivedMappingIdsWithDeletedLinks({ kind: "d1", db }), [mappingId]);
  const second = await syncCalendarMapping({ kind: "d1", db }, mappingId, { mode: "pruneDeleted" });
  assert.equal(second.status, "synced", JSON.stringify(second));
  assert.equal(remote.events.size, 0, "지운 레슨의 원격 사본이 남지 않는다");
  assert.equal((await db.select().from(calendarSyncLinks).where(eq(calendarSyncLinks.mappingId, mappingId))).length, 0);
  assert.deepEqual(await listArchivedMappingIdsWithDeletedLinks({ kind: "d1", db }), [], "표시가 없어지면 대상에서 빠진다");
});

test("매핑이 없는 학생의 쓰기 action은 원격 client를 만들지 않는다", { concurrency: false }, async (context) => {
  await setup(context, createSession("admin-1", "admin"));
  let factoryCalls = 0;
  clientFactory.setCalendarClientFactoryForTests(async () => {
    factoryCalls += 1;
    return new FakeCalendar();
  });
  const created = await lessonActions.createLesson("student-2", {}, form({ scheduledAt: new Date(Date.now() + 86_400_000).toISOString() }));
  assert.ok(created.success);
  await lessonActions.deleteLesson(created.lesson!.id, "student-2", (await lessonActions.getLessonDeletion(created.lesson!.id, "student-2", Date.parse(created.lesson!.scheduledAt)))!);
  assert.equal(factoryCalls, 0);
});

test("캘린더 지정을 풀 때 포탈에서 고친 뒤 아직 보내지 못한 변경을 먼저 내보내고, 그 캘린더와 이어진 포탈 일정을 지운다", { concurrency: false }, async (context) => {
  const { db, remote } = await setup(context, createSession("admin-1", "admin"));
  const start = new Date(Date.now() + 86_400_000);
  const added = remote.remoteAdd({ title: "합주", start, end: new Date(start.getTime() + 7_200_000) });
  const { connectionId, mappingId } = await connectAndMap(db);
  const [imported] = await db.select().from(calendarEvents);
  assert.equal(imported.title, "합주");

  // 포탈에서 고쳤지만 그 push가 아직 원격에 닿지 않은 상태(쓰기 action의 push는 응답 뒤에 나가고 실패할 수 있다).
  await db.update(calendarEvents).set({ title: "합주(장소 변경)" }).where(eq(calendarEvents.id, imported.id));
  const removed = await syncActions.removeCalendarMapping(mappingId);
  assert.equal(removed.success, "캘린더 연결을 해제하고 포탈 일정 1개를 지웠습니다. 레슨과 원격 캘린더의 일정은 남습니다.");
  assert.equal((await db.select().from(calendarMappings)).length, 0);
  assert.equal((await db.select().from(calendarEvents)).length, 0, "이 캘린더와 이어진 포탈 일정을 지운다");
  assert.equal(remote.events.get(added.remoteId)?.title, "합주(장소 변경)", "풀기 전에 밀린 수정을 원격에 보내 수정이 남는다");

  // 다시 지정하면 원격 일정을 한 번만 다시 가져온다.
  const saved = await syncActions.saveCalendarMapping({}, form({ connectionId, studentId: "student-1", remoteCalendarId: "cal-1" }));
  assert.ok(saved.success, saved.error);
  const reimported = await db.select().from(calendarEvents);
  assert.deepEqual(reimported.map((row) => row.title), ["합주(장소 변경)"]);
  assert.equal(remote.events.size, 1, "원격에 사본이 생기지 않는다");

  // 원격이 응답하지 않아도 해제는 그대로 된다(내보내기는 best-effort).
  const [remapped] = await db.select().from(calendarMappings);
  remote.failAll = new CalendarProviderError("provider down");
  const removedWhileDown = await syncActions.removeCalendarMapping(remapped.id);
  assert.ok(removedWhileDown.success, removedWhileDown.error);
  assert.equal((await db.select().from(calendarMappings)).length, 0);
  assert.equal((await db.select().from(calendarEvents)).length, 0);
  assert.equal(remote.events.get(added.remoteId)?.title, "합주(장소 변경)", "원격 일정은 그대로 남는다");
});

test("매핑 해제는 레슨·연결된 적 없는 일정·그룹 일정 사본·다른 캘린더에도 이어진 일정을 남긴다", { concurrency: false }, async (context) => {
  const { db } = await setup(context, createSession("admin-1", "admin"));
  const google = new FakeCalendar();
  const icloud = new FakeCalendar();
  const googleConnectionId = await insertGoogleConnection(db);
  const connected = await syncActions.connectICloudCalendar({}, form({ appleId: "teacher@icloud.com", appPassword: APP_PASSWORD }));
  assert.ok(connected.success, connected.error);
  const [icloudConnection] = await db.select().from(calendarConnections).where(eq(calendarConnections.provider, "ICLOUD"));
  clientFactory.setCalendarClientFactoryForTests(async () => routeByCalendar(new Map([["cal-1", google], ["cal-i", icloud]])));

  const later = (days: number) => new Date(Date.now() + days * 86_400_000);
  await db.insert(lessons).values({ id: "lesson-1", studentId: "student-1", scheduledAt: later(2) });
  await db.insert(lessonGroups).values({ id: "group-1", name: "화요일 2:1" });
  await db.insert(lessonGroupMembers).values([{ studentId: "student-1", groupId: "group-1" }, { studentId: "student-2", groupId: "group-1" }]);
  await db.insert(calendarGroupEvents).values({ id: "gev-1", groupId: "group-1", title: "합동 연습", startTime: later(3) });
  await db.insert(calendarEvents).values([
    { id: "copy-1", userId: "student-1", title: "합동 연습", startTime: later(3), groupEventId: "gev-1" },
    { id: "both", userId: "student-1", title: "양쪽 연결", startTime: later(4) },
    { id: "student-2-event", userId: "student-2", title: "다른 학생", startTime: later(4) },
    // 동기화 기간(-90일~) 밖이라 어느 캘린더에도 이어지지 않는 일정.
    { id: "never-linked", userId: "student-1", title: "오래전", startTime: later(-200) },
  ]);
  const googleMapping = await mapStudent(db, googleConnectionId, "student-1", "cal-1");
  // Google만 이어진 일정은 Google 매핑 뒤에 만든다(iCloud 매핑의 첫 동기화가 iCloud에도 보내지 않게).
  const icloudSaved = await syncActions.saveCalendarMapping({}, form({ connectionId: icloudConnection.id, studentId: "student-1", remoteCalendarId: "cal-i" }));
  assert.ok(icloudSaved.success, icloudSaved.error);
  const [icloudMapping] = await db.select().from(calendarMappings).where(eq(calendarMappings.connectionId, icloudConnection.id));
  await db.insert(calendarEvents).values({ id: "google-only", userId: "student-1", title: "Google만", startTime: later(5) });
  await syncActions.syncCalendarMappingNow(googleMapping);
  const linkedTo = async (mapping: string) =>
    (await db.select().from(calendarSyncLinks).where(eq(calendarSyncLinks.mappingId, mapping))).map((link) => link.localId).sort();
  assert.ok((await linkedTo(googleMapping)).includes("google-only"));
  assert.ok(!(await linkedTo(icloudMapping.id)).includes("google-only"));
  assert.ok((await linkedTo(icloudMapping.id)).includes("both"));
  const googleRemoteBefore = google.events.size;

  const removed = await syncActions.removeCalendarMapping(googleMapping);
  assert.equal(removed.success, "캘린더 연결을 해제하고 포탈 일정 1개를 지웠습니다. 레슨과 원격 캘린더의 일정은 남습니다.");
  const remaining = async () => (await db.select().from(calendarEvents)).map((row) => row.id).sort();
  assert.deepEqual(await remaining(), ["both", "copy-1", "never-linked", "student-2-event"], "Google에만 이어진 일정만 지운다");
  assert.equal((await db.select().from(lessons)).length, 1, "레슨은 남는다");
  assert.equal(google.events.size, googleRemoteBefore, "원격 캘린더 일정은 그대로");
  const icloudRemoteBefore = icloud.events.size;
  await syncActions.syncCalendarMappingNow(icloudMapping.id);
  assert.equal(icloud.events.size, icloudRemoteBefore, "남은 캘린더의 원격 사본을 지우지 않는다");
  assert.ok((await remaining()).includes("both"), "남은 캘린더 동기화 뒤에도 일정이 그대로");

  // 마지막 캘린더를 해제하면 그때 지운다. 그룹 일정 사본은 그룹 캘린더 몫이라 남긴다.
  const removedLast = await syncActions.removeCalendarMapping(icloudMapping.id);
  assert.ok(removedLast.success, removedLast.error);
  assert.deepEqual(await remaining(), ["copy-1", "never-linked", "student-2-event"]);
  assert.deepEqual((await db.select().from(calendarGroupEvents)).map((row) => row.id), ["gev-1"]);
});

test("그룹 일정 사본을 학생이 고치면 개인 일정으로 떨어져 원본 변경·삭제를 따르지 않는다", { concurrency: false }, async (context) => {
  const { db } = await setup(context, createSession("admin-1", "admin"));
  const google = new FakeCalendar();
  const googleConnectionId = await insertGoogleConnection(db);
  clientFactory.setCalendarClientFactoryForTests(async () => routeByCalendar(new Map([["cal-g", google]])));
  await db.insert(lessonGroups).values({ id: "group-1", name: "화요일 2:1" });
  await db.insert(lessonGroupMembers).values([{ studentId: "student-1", groupId: "group-1" }, { studentId: "student-2", groupId: "group-1" }]);
  const start = new Date(Date.now() + 2 * 86_400_000);
  const remote = google.remoteAdd({ title: "공연 리허설", start, end: new Date(start.getTime() + 3_600_000) });
  const saved = await syncActions.saveCalendarMapping({}, form({ connectionId: googleConnectionId, target: "group:group-1", remoteCalendarId: "cal-g" }));
  assert.ok(saved.success, saved.error);
  const [mapping] = await db.select().from(calendarMappings).where(eq(calendarMappings.groupId, "group-1"));
  const copyOf = async (userId: string) => (await db.select().from(calendarEvents).where(eq(calendarEvents.userId, userId)))[0];
  const [copy1, copy2] = [await copyOf("student-1"), await copyOf("student-2")];
  assert.ok(copy1?.groupEventId && copy2?.groupEventId, "멤버마다 그룹 원본에 이어진 사본");

  // 같은 값을 다시 저장한 것은 고친 것이 아니라 연결을 그대로 둔다. 메모를 적은 학생 사본만 떨어진다.
  const editCopy = (copy: NonNullable<typeof copy1>, fields: Record<string, string>) => {
    const values = { title: copy.title, eventType: copy.eventType, startTime: copy.startTime.toISOString(), endTime: copy.endTime?.toISOString() ?? "", description: copy.description ?? "" };
    return calendarEventActions.updateCalendarEventDetails({}, form({ eventId: copy.id, ...values, ...fields }));
  };
  activeSession = createSession("student-2", "student");
  assert.equal((await editCopy(copy2!, { title: "공연 리허설" })).error, undefined);
  activeSession = createSession("student-1", "student");
  assert.equal((await editCopy(copy1!, { description: "기타 챙기기" })).error, undefined);
  assert.equal((await copyOf("student-1"))!.groupEventId, null, "고친 사본은 개인 일정");
  assert.equal((await copyOf("student-2"))!.groupEventId, copy2!.groupEventId);

  activeSession = createSession("admin-1", "admin");
  google.remoteEdit(remote.remoteId, { title: "공연 리허설 (장소 변경)" });
  assert.ok((await syncActions.syncCalendarMappingNow(mapping.id)).success);
  assert.deepEqual(
    [await copyOf("student-1"), await copyOf("student-2")].map((row) => [row?.title, row?.description]),
    [["공연 리허설", "기타 챙기기"], ["공연 리허설 (장소 변경)", null]],
    "원본을 고치면 이어진 사본만 따라간다",
  );

  google.remoteDelete(remote.remoteId);
  assert.ok((await syncActions.syncCalendarMappingNow(mapping.id)).success);
  assert.equal(await copyOf("student-2"), undefined, "원본을 지우면 이어진 사본도 지운다");
  assert.equal((await copyOf("student-1"))?.description, "기타 챙기기", "떨어진 일정은 남는다");
});

test("그룹 캘린더 해제는 다른 그룹 캘린더에도 이어진 그룹 일정은 남기고, 마지막 그룹 캘린더를 풀 때 그룹 일정과 멤버 사본을 지운다", { concurrency: false }, async (context) => {
  const { db } = await setup(context, createSession("admin-1", "admin"));
  const google = new FakeCalendar();
  const icloud = new FakeCalendar();
  const googleConnectionId = await insertGoogleConnection(db);
  const connected = await syncActions.connectICloudCalendar({}, form({ appleId: "teacher@icloud.com", appPassword: APP_PASSWORD }));
  assert.ok(connected.success, connected.error);
  const [icloudConnection] = await db.select().from(calendarConnections).where(eq(calendarConnections.provider, "ICLOUD"));
  clientFactory.setCalendarClientFactoryForTests(async () => routeByCalendar(new Map([["cal-g", google], ["cal-gi", icloud]])));
  await db.insert(lessonGroups).values({ id: "group-1", name: "화요일 2:1" });
  await db.insert(lessonGroupMembers).values([{ studentId: "student-1", groupId: "group-1" }, { studentId: "student-2", groupId: "group-1" }]);
  await db.insert(lessons).values([
    { id: "lesson-1", studentId: "student-1", scheduledAt: new Date(Date.now() + 5 * 86_400_000) },
  ]);

  // Google 그룹 캘린더에서 만든 일정은 멤버 사본이 되고 iCloud 그룹 캘린더에도 올라간다.
  const start = new Date(Date.now() + 2 * 86_400_000);
  google.remoteAdd({ title: "공연 리허설", start, end: new Date(start.getTime() + 3_600_000) });
  const googleSaved = await syncActions.saveCalendarMapping({}, form({ connectionId: googleConnectionId, target: "group:group-1", remoteCalendarId: "cal-g" }));
  assert.ok(googleSaved.success, googleSaved.error);
  const icloudSaved = await syncActions.saveCalendarMapping({}, form({ connectionId: icloudConnection.id, target: "group:group-1", remoteCalendarId: "cal-gi" }));
  assert.ok(icloudSaved.success, icloudSaved.error);
  assert.equal((await db.select().from(calendarGroupEvents)).length, 1);
  assert.equal((await db.select().from(calendarEvents)).length, 2, "멤버마다 사본");
  assert.equal(icloud.events.size, 1, "iCloud 그룹 캘린더에도 올라간다");
  const [googleMapping] = await db.select().from(calendarMappings).where(eq(calendarMappings.connectionId, googleConnectionId));
  const [icloudMapping] = await db.select().from(calendarMappings).where(eq(calendarMappings.connectionId, icloudConnection.id));

  const removed = await syncActions.removeCalendarMapping(googleMapping.id);
  assert.equal(removed.success, "캘린더 연결을 해제했습니다. 레슨과 원격 캘린더의 일정은 남습니다.");
  assert.equal((await db.select().from(calendarGroupEvents)).length, 1, "iCloud 그룹 캘린더에도 이어진 그룹 일정은 남는다");
  assert.equal((await db.select().from(calendarEvents)).length, 2);
  assert.equal(google.events.size, 1, "원격 일정은 그대로");

  const removedLast = await syncActions.removeCalendarMapping(icloudMapping.id);
  assert.equal(removedLast.success, "캘린더 연결을 해제하고 그룹 일정 1개를 지웠습니다. 레슨과 원격 캘린더의 일정은 남습니다.");
  assert.equal((await db.select().from(calendarGroupEvents)).length, 0);
  assert.equal((await db.select().from(calendarEvents)).length, 0, "멤버 사본도 함께 지운다");
  assert.equal((await db.select().from(lessons)).length, 1, "레슨은 남는다");
  assert.equal(icloud.events.size, 1, "원격 일정은 그대로");

  // 다시 지정하면 원격에만 남은 일정을 그룹 일정으로 다시 가져온다(포탈 원본이 없는 portalRef 일정 포함).
  const again = await syncActions.saveCalendarMapping({}, form({ connectionId: icloudConnection.id, target: "group:group-1", remoteCalendarId: "cal-gi" }));
  assert.ok(again.success, again.error);
  assert.deepEqual((await db.select().from(calendarGroupEvents)).map((row) => row.title), ["공연 리허설"]);
  assert.equal((await db.select().from(calendarEvents)).length, 2);
  assert.equal(icloud.events.size, 1, "원격에 사본이 생기지 않는다");
});

// ─── Google 변경 알림·예약 동기화 ─────────────────────────

const GOOGLE_ENV = {
  AUTH_URL: "https://portal.example.com",
  GOOGLE_CALENDAR_CLIENT_ID: "client-id",
  GOOGLE_CALENDAR_CLIENT_SECRET: "client-secret",
} as const;

/** Google OAuth 설정(https 주소)과 가짜 channel API를 켠다. 테스트가 끝나면 되돌린다. */
function enableGoogleChannels(context: TestContext): FakeGoogleChannels {
  const previous = Object.fromEntries(Object.keys(GOOGLE_ENV).map((name) => [name, process.env[name]]));
  Object.assign(process.env, GOOGLE_ENV);
  const channels = new FakeGoogleChannels();
  clientFactory.setGoogleChannelApiFactoryForTests(channels.factory);
  context.after(() => {
    clientFactory.setGoogleChannelApiFactoryForTests(null);
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  return channels;
}

/** OAuth 없이 Google 연결 행을 만든다(가짜 client factory는 자격 증명을 읽지 않는다). */
async function insertGoogleConnection(db: PortalTestDb): Promise<string> {
  const id = "conn-google";
  await db.insert(calendarConnections).values({
    id,
    ownerId: "admin-1",
    provider: "GOOGLE",
    accountLabel: "teacher@gmail.com",
    encryptedCredentials: "sealed",
    credentialsIv: "iv",
  });
  return id;
}

/** calendarId별 FakeCalendar로 나눠 보내는 client(FakeCalendar는 calendarId를 구분하지 않는다). */
function routeByCalendar(calendars: Map<string, FakeCalendar>): CalendarProviderClient {
  const pick = (calendarId: string) => {
    const calendar = calendars.get(calendarId);
    if (!calendar) throw new Error(`unknown calendar ${calendarId}`);
    return calendar;
  };
  return {
    kind: "GOOGLE",
    listCalendars: async () => [...calendars.keys()].map((id) => ({ id, name: `캘린더 ${id}`, readOnly: false })),
    pull: (calendarId, cursor, window) => pick(calendarId).pull(calendarId, cursor, window),
    create: (calendarId, input) => pick(calendarId).create(calendarId, input),
    update: (calendarId, remoteId, input, etag) => pick(calendarId).update(calendarId, remoteId, input, etag),
    remove: (calendarId, remoteId, etag) => pick(calendarId).remove(calendarId, remoteId, etag),
    findByPortalRef: (calendarId, portalRef) => pick(calendarId).findByPortalRef(calendarId, portalRef),
    get: (calendarId, remoteId) => pick(calendarId).get(calendarId, remoteId),
  };
}

async function mapStudent(db: PortalTestDb, connectionId: string, studentId: string, remoteCalendarId: string): Promise<string> {
  const saved = await syncActions.saveCalendarMapping({}, form({ connectionId, studentId, remoteCalendarId }));
  assert.ok(saved.success, saved.error);
  const [mapping] = await db
    .select()
    .from(calendarMappings)
    .where(eq(calendarMappings.connectionId, connectionId))
    .then((rows) => rows.filter((row) => row.studentId === studentId));
  return mapping.id;
}

function notifyRequest(headers: Record<string, string>): Request {
  return new Request("https://portal.example.com/api/calendar-connections/google/notify", { method: "POST", headers });
}

test("Google 매핑 저장은 알림 channel을 등록하고 매핑 해제·연결 해제는 channel을 중지하고 행을 지운다", { concurrency: false }, async (context) => {
  const { db } = await setup(context, createSession("admin-1", "admin"));
  const channels = enableGoogleChannels(context);
  const calendars = new Map([["cal-1", new FakeCalendar()], ["cal-2", new FakeCalendar()]]);
  clientFactory.setCalendarClientFactoryForTests(async () => routeByCalendar(calendars));
  const connectionId = await insertGoogleConnection(db);
  const mapping1 = await mapStudent(db, connectionId, "student-1", "cal-1");
  const mapping2 = await mapStudent(db, connectionId, "student-2", "cal-2");
  assert.deepEqual(channels.watches.map((watch) => [watch.calendarId, watch.address]), [
    ["cal-1", "https://portal.example.com/api/calendar-connections/google/notify"],
    ["cal-2", "https://portal.example.com/api/calendar-connections/google/notify"],
  ]);
  assert.equal((await db.select().from(calendarPushChannels)).length, 2);

  const removed = await syncActions.removeCalendarMapping(mapping1);
  assert.ok(removed.success, removed.error);
  assert.deepEqual(channels.stops.map((stop) => stop.channelId), [channels.lastWatchFor("cal-1").channelId]);
  assert.deepEqual((await db.select().from(calendarPushChannels)).map((row) => row.mappingId), [mapping2]);

  // 중지 실패도 연결 해제를 막지 않는다.
  channels.failStop = new Error("google down");
  const disconnected = await syncActions.disconnectCalendarConnection(connectionId);
  assert.ok(disconnected.success, disconnected.error);
  assert.equal((await db.select().from(calendarPushChannels)).length, 0);
  assert.equal((await db.select().from(calendarConnections)).length, 0);
});

test("Google 알림은 검증된 channel의 매핑만 동기화하고 다른 학생 매핑은 건드리지 않는다", { concurrency: false }, async (context) => {
  const { db } = await setup(context, createSession("admin-1", "admin"));
  const channels = enableGoogleChannels(context);
  const calendars = new Map([["cal-1", new FakeCalendar()], ["cal-2", new FakeCalendar()]]);
  clientFactory.setCalendarClientFactoryForTests(async () => routeByCalendar(calendars));
  const connectionId = await insertGoogleConnection(db);
  const mapping1 = await mapStudent(db, connectionId, "student-1", "cal-1");
  const mapping2 = await mapStudent(db, connectionId, "student-2", "cal-2");
  const [before2] = await db.select().from(calendarMappings).where(eq(calendarMappings.id, mapping2));

  calendars.get("cal-1")!.remoteAdd({ title: "학생1 합주", start: new Date(Date.now() + 86_400_000), end: new Date(Date.now() + 90_000_000) });
  calendars.get("cal-2")!.remoteAdd({ title: "학생2 합주", start: new Date(Date.now() + 86_400_000), end: new Date(Date.now() + 90_000_000) });
  const watch1 = channels.lastWatchFor("cal-1");
  const watch2 = channels.lastWatchFor("cal-2");

  // 틀린 token(다른 학생 channel token)·모르는 channel은 빈 404이고 아무것도 동기화하지 않는다.
  for (const headers of [
    { "X-Goog-Channel-ID": watch1.channelId, "X-Goog-Channel-Token": watch2.token, "X-Goog-Resource-State": "exists" },
    { "X-Goog-Channel-ID": "unknown-channel", "X-Goog-Channel-Token": watch1.token, "X-Goog-Resource-State": "exists" },
  ]) {
    const response = await notifyRoute.POST(notifyRequest(headers));
    assert.equal(response.status, 404);
    assert.equal(await response.text(), "");
  }
  const sync = await notifyRoute.POST(notifyRequest({ "X-Goog-Channel-ID": watch1.channelId, "X-Goog-Channel-Token": watch1.token, "X-Goog-Resource-ID": watch1.resourceId, "X-Goog-Resource-State": "sync" }));
  assert.equal(sync.status, 200);
  assert.equal((await db.select().from(calendarEvents)).length, 0, "등록 확인 알림은 동기화하지 않는다");

  const response = await notifyRoute.POST(notifyRequest({
    "X-Goog-Channel-ID": watch1.channelId,
    "X-Goog-Channel-Token": watch1.token,
    "X-Goog-Resource-ID": watch1.resourceId,
    "X-Goog-Resource-State": "exists",
  }));
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "");
  const events = await db.select().from(calendarEvents);
  assert.deepEqual(events.map((event) => [event.userId, event.title]), [["student-1", "학생1 합주"]]);
  const [after1] = await db.select().from(calendarMappings).where(eq(calendarMappings.id, mapping1));
  const [after2] = await db.select().from(calendarMappings).where(eq(calendarMappings.id, mapping2));
  assert.ok(after1.lastSyncedAt);
  assert.equal(after2.lastSyncedAt?.getTime(), before2.lastSyncedAt?.getTime(), "다른 학생 매핑은 동기화하지 않는다");
  assert.equal(after2.cursor, before2.cursor);

  const { ensureGoogleWatchChannel, stopGoogleWatchChannelsFor } = await import("@/lib/calendar-sync/push-channels");
  const ctx = (await import("@/db/client")).createDbContext();
  await db.update(profiles).set({ accountStatus: "COMMUNITY" }).where(eq(profiles.id, "student-1"));
  const blocked = await notifyRoute.POST(notifyRequest({
    "X-Goog-Channel-ID": watch1.channelId, "X-Goog-Channel-Token": watch1.token,
    "X-Goog-Resource-ID": watch1.resourceId, "X-Goog-Resource-State": "exists",
  }));
  assert.equal(blocked.status, 404);
  assert.equal(await ensureGoogleWatchChannel(ctx, mapping1), "missing");
  assert.deepEqual(await stopGoogleWatchChannelsFor(ctx, { studentId: "student-1" }), { stopped: 1 });
  assert.deepEqual((await db.select().from(calendarPushChannels)).map(row => row.channelId), [watch2.channelId]);
});

test("Google·iCloud 둘 다 연결한 학생은 Google 변경이 예약 동기화로 포탈과 iCloud까지 전달된다", { concurrency: false }, async (context) => {
  const { db } = await setup(context, createSession("admin-1", "admin"));
  const channels = enableGoogleChannels(context);
  const googleRemote = new FakeCalendar();
  const iCloudRemote = new FakeCalendar();
  clientFactory.setCalendarClientFactoryForTests(async ({ connection }) => (connection.provider === "GOOGLE" ? googleRemote : iCloudRemote));
  const googleConnectionId = await insertGoogleConnection(db);
  const connected = await syncActions.connectICloudCalendar({}, form({ appleId: "teacher@icloud.com", appPassword: APP_PASSWORD }));
  assert.ok(connected.success, connected.error);
  const [iCloudConnection] = await db.select().from(calendarConnections).where(eq(calendarConnections.provider, "ICLOUD"));
  await mapStudent(db, googleConnectionId, "student-1", "cal-1");
  await mapStudent(db, iCloudConnection.id, "student-1", "cal-1");
  assert.equal(channels.watches.length, 1, "Google 매핑만 알림 channel을 등록한다");

  const start = new Date(Date.now() + 2 * 86_400_000);
  start.setUTCSeconds(0, 0);
  googleRemote.remoteAdd({ title: "Google에서 잡은 합주", start, end: new Date(start.getTime() + 3_600_000) });

  const ctx = { kind: "d1" as const, db: requireActiveDb() };
  let reflected: ReturnType<typeof iCloudRemote.events.get>;
  let runs = 0;
  for (const offsetMs of [120_000, 240_000]) {
    runs += 1;
    // throttle(60초)을 넘긴 시각으로 돈다. 엔진 deadline도 같은 시계로 판단한다.
    const clock = () => new Date(Date.now() + offsetMs);
    const summary = await scheduledSync.runScheduledCalendarSync({ ctx, deadlineMs: clock().getTime() + 60_000, now: clock });
    assert.equal(summary.failed, 0);
    reflected = [...iCloudRemote.events.values()].find((event) => event.title === "Google에서 잡은 합주");
    if (reflected) break;
  }
  assert.ok(reflected, "iCloud에 반영된다");
  assert.ok(runs <= 2);
  const [portalEvent] = await db.select().from(calendarEvents).where(eq(calendarEvents.userId, "student-1"));
  assert.equal(portalEvent.title, "Google에서 잡은 합주");
  assert.equal(reflected!.portalRef, `event:${portalEvent.id}`, "포탈 일정이 iCloud 사본의 원본이다");
  assert.equal(reflected!.start.getTime(), start.getTime());
  assert.equal([...googleRemote.events.values()].length, 1, "Google에는 중복을 만들지 않는다");
});

// ─── 다른 계정으로 다시 연결 ─────────────────────────────

test("iCloud를 다른 Apple ID로 다시 연결하면 이전 계정의 매핑·link·cursor를 지우고, 같은 계정이면 유지한다", { concurrency: false }, async (context) => {
  const { db } = await setup(context, createSession("admin-1", "admin"));
  await db.insert(lessons).values({ id: "lesson-1", studentId: "student-1", scheduledAt: new Date(Date.now() + 2 * 86_400_000) });
  const { connectionId } = await connectAndMap(db);
  assert.equal((await db.select().from(calendarSyncLinks)).length, 1);

  // 같은 계정(대소문자·공백만 다름)은 지금처럼 매핑을 유지한다.
  const same = await syncActions.connectICloudCalendar({}, form({ appleId: " Teacher@iCloud.com ", appPassword: APP_PASSWORD }));
  assert.ok(same.success, same.error);
  assert.equal((await db.select().from(calendarMappings)).length, 1);
  assert.equal((await db.select().from(calendarSyncLinks)).length, 1);

  const other = await syncActions.connectICloudCalendar({}, form({ appleId: "other@icloud.com", appPassword: APP_PASSWORD }));
  assert.ok(other.success, other.error);
  const [connection] = await db.select().from(calendarConnections);
  assert.equal(connection.id, connectionId);
  assert.equal(connection.accountLabel, "other@icloud.com");
  assert.equal((await db.select().from(calendarMappings)).length, 0, "이전 계정 캘린더 매핑(cursor 포함)을 지운다");
  assert.equal((await db.select().from(calendarSyncLinks)).length, 0);
  assert.equal((await db.select().from(lessons)).length, 1, "포탈 레슨은 남는다");
});

test("Google을 다른 계정으로 다시 연결하면 이전 자격 증명으로 알림 channel을 중지하고 매핑을 지우며, 같은 계정·확인 못 한 계정이면 유지한다", { concurrency: false }, async (context) => {
  const { db } = await setup(context, createSession("admin-1", "admin"));
  const channels = enableGoogleChannels(context);
  const calendars = new Map([["cal-1", new FakeCalendar()]]);
  clientFactory.setCalendarClientFactoryForTests(async () => routeByCalendar(calendars));
  const connectionId = await insertGoogleConnection(db);
  const mappingId = await mapStudent(db, connectionId, "student-1", "cal-1");
  await db.update(calendarMappings).set({ cursor: "old-cursor" }).where(eq(calendarMappings.id, mappingId));
  assert.equal((await db.select().from(calendarPushChannels)).length, 1);
  const ctx = { kind: "d1" as const, db: requireActiveDb() };
  const key = Buffer.from(TEST_KEY, "base64");
  const credentials = { refreshToken: "refresh-new", accessToken: "access-new", accessTokenExpiresAt: Date.now() + 3_600_000 };

  for (const accountId of ["Teacher@gmail.com", null]) {
    await connectionStore.upsertCalendarConnection(ctx, {
      ownerId: "admin-1", provider: "GOOGLE", accountLabel: accountId ?? "Google 계정", accountId, credentials, key,
    });
    const [mapping] = await db.select().from(calendarMappings);
    assert.equal(mapping?.cursor, "old-cursor", `${accountId ?? "확인 못 한 계정"}은 매핑·cursor를 유지한다`);
    assert.equal(channels.stops.length, 0);
  }

  assert.equal((await db.select().from(calendarConnections))[0].accountLabel, "Teacher@gmail.com", "확인 못 한 계정은 표시 이름을 덮지 않는다");
  const watched = channels.lastWatchFor("cal-1");
  await connectionStore.upsertCalendarConnection(ctx, {
    ownerId: "admin-1", provider: "GOOGLE", accountLabel: "other@gmail.com", accountId: "other@gmail.com", credentials, key,
  });
  assert.deepEqual(channels.stops.map((stop) => [stop.channelId, stop.resourceId]), [[watched.channelId, watched.resourceId]]);
  assert.equal((await db.select().from(calendarPushChannels)).length, 0);
  assert.equal((await db.select().from(calendarMappings)).length, 0);
  const [connection] = await db.select().from(calendarConnections);
  assert.equal(connection.id, connectionId);
  assert.equal(connection.accountLabel, "other@gmail.com");
  assert.equal(connection.status, "ACTIVE");
});

test("Google을 다른 계정으로 다시 연결하면 새 연결을 저장한 뒤 이전 계정 token을 폐기하고, 같은 계정·확인 못 한 계정이면 폐기하지 않으며 폐기 실패는 새 연결을 막지 않는다", { concurrency: false }, async (context) => {
  const { db } = await setup(context, createSession("admin-1", "admin"));
  enableGoogleChannels(context);
  const ctx = { kind: "d1" as const, db: requireActiveDb() };
  const key = Buffer.from(TEST_KEY, "base64");
  const credentialsFor = (refreshToken: string) => ({ refreshToken, accessToken: "access", accessTokenExpiresAt: Date.now() + 3_600_000 });
  const revoked: string[] = [];
  const revokeGoogleToken = async (token: string) => {
    revoked.push(token);
  };
  const connect = (account: string | null, refreshToken: string, deps = { revokeGoogleToken }) =>
    connectionStore.upsertCalendarConnection(ctx, {
      ownerId: "admin-1", provider: "GOOGLE", accountLabel: account ?? "Google 계정", accountId: account, credentials: credentialsFor(refreshToken), key,
    }, deps);

  await connect("teacher@gmail.com", "refresh-a1");
  await connect(" Teacher@Gmail.com ", "refresh-a2");
  await connect(null, "refresh-a3");
  assert.equal(revoked.length, 0, "같은 계정·확인 못 한 계정은 이전 token을 폐기하지 않는다");

  await connect("other@gmail.com", "refresh-b1");
  assert.deepEqual(revoked, ["refresh-a3"], "이전 계정의 마지막 token만 폐기한다");
  const [connection] = await db.select().from(calendarConnections);
  assert.equal(connection.accountLabel, "other@gmail.com");
  assert.equal(connection.status, "ACTIVE");

  await connect("third@gmail.com", "refresh-c1", {
    revokeGoogleToken: async () => {
      throw new CalendarProviderError("revoke failed");
    },
  });
  const [afterFailure] = await db.select().from(calendarConnections);
  assert.equal(afterFailure.accountLabel, "third@gmail.com", "폐기 실패는 새 연결을 막지 않는다");
  assert.equal(afterFailure.status, "ACTIVE");
});

test("그룹 캘린더: 관리자가 그룹에 캘린더를 정하면 그룹레슨이 그 캘린더로만 가고, 해제하면 멤버 개인 캘린더로 돌아간다", { concurrency: false }, async (context) => {
  const { db } = await setup(context, createSession("admin-1", "admin"));
  // 원격 캘린더마다 따로 가진 가짜 client(같은 연결의 캘린더 둘을 구분한다).
  const personal = new FakeCalendar();
  const group = new FakeCalendar();
  const byCalendar = new Map<string, FakeCalendar>([["cal-1", personal], ["cal-g", group]]);
  const pick = (calendarId: string) => {
    const calendar = byCalendar.get(calendarId);
    if (!calendar) throw new Error(`unknown calendar ${calendarId}`);
    return calendar;
  };
  const router: CalendarProviderClient = {
    listCalendars: async () => [
      { id: "cal-1", name: "student-1 레슨", readOnly: false },
      { id: "cal-g", name: "화요일 그룹레슨", readOnly: false },
    ],
    pull: (calendarId, cursor, window) => pick(calendarId).pull(calendarId, cursor, window),
    create: (calendarId, input) => pick(calendarId).create(calendarId, input),
    update: (calendarId, remoteId, input, etag) => pick(calendarId).update(calendarId, remoteId, input, etag),
    remove: (calendarId, remoteId, etag) => pick(calendarId).remove(calendarId, remoteId, etag),
    get: (calendarId, remoteId) => pick(calendarId).get(calendarId, remoteId),
    findByPortalRef: (calendarId, portalRef) => pick(calendarId).findByPortalRef(calendarId, portalRef),
  } as CalendarProviderClient;
  clientFactory.setCalendarClientFactoryForTests(async () => router);

  await db.insert(lessonGroups).values({ id: "group-1", name: "화요일 2:1" });
  await db.insert(lessonGroupMembers).values([
    { studentId: "student-1", groupId: "group-1" },
    { studentId: "student-2", groupId: "group-1" },
  ]);
  const groupStart = new Date(Date.now() + 2 * 86_400_000);
  groupStart.setUTCSeconds(0, 0);
  const soloStart = new Date(groupStart.getTime() + 86_400_000);
  await db.insert(lessons).values([
    { id: "lesson-g1", studentId: "student-1", scheduledAt: groupStart },
    { id: "lesson-g2", studentId: "student-2", scheduledAt: groupStart },
    { id: "lesson-solo", studentId: "student-1", scheduledAt: soloStart },
  ]);

  const connected = await syncActions.connectICloudCalendar({}, form({ appleId: "teacher@icloud.com", appPassword: APP_PASSWORD }));
  assert.ok(connected.success, connected.error);
  const [connection] = await db.select().from(calendarConnections);
  const personalSaved = await syncActions.saveCalendarMapping({}, form({ connectionId: connection.id, target: "student:student-1", remoteCalendarId: "cal-1" }));
  assert.ok(personalSaved.success, personalSaved.error);
  assert.equal(personal.events.size, 2, "그룹 캘린더가 없으면 그룹레슨도 개인 캘린더로 간다");

  const missing = await syncActions.saveCalendarMapping({}, form({ connectionId: connection.id, target: "group:missing", remoteCalendarId: "cal-g" }));
  assert.equal(missing.error, "그룹을 찾을 수 없습니다. 화면을 새로고침해 주세요.");
  // 수강 중인 멤버가 둘 미만인 그룹은 화면에 없으므로 서버도 받지 않는다(한 학생은 한 그룹에만 속해 빈 그룹으로 확인한다).
  await db.insert(lessonGroups).values({ id: "group-solo", name: "멤버가 빠진 반" });
  const solo = await syncActions.saveCalendarMapping({}, form({ connectionId: connection.id, target: "group:group-solo", remoteCalendarId: "cal-g" }));
  assert.equal(solo.error, "그룹을 찾을 수 없습니다. 화면을 새로고침해 주세요.");
  const sameCalendar = await syncActions.saveCalendarMapping({}, form({ connectionId: connection.id, target: "group:group-1", remoteCalendarId: "cal-1" }));
  assert.match(sameCalendar.error ?? "", /그룹 캘린더로 지정/u);

  const groupSaved = await syncActions.saveCalendarMapping({}, form({ connectionId: connection.id, target: "group:group-1", remoteCalendarId: "cal-g" }));
  assert.ok(groupSaved.success, groupSaved.error);
  const groupEvents = [...group.events.values()];
  assert.equal(groupEvents.length, 1, "그룹레슨은 그룹 캘린더에 일정 하나");
  assert.equal(groupEvents[0].title, "그룹레슨");
  assert.equal(groupEvents[0].start.getTime(), groupStart.getTime());
  assert.deepEqual([...personal.events.values()].map((event) => event.start.getTime()), [soloStart.getTime()], "그룹레슨은 개인 캘린더에서 빠진다");

  const again = await syncActions.saveCalendarMapping({}, form({ connectionId: connection.id, target: "group:group-1", remoteCalendarId: "cal-g" }));
  assert.match(again.error ?? "", /이미 이 계정의 그룹 캘린더/u);

  const groupState = await syncActions.getCalendarSyncTargetState({ kind: "group", id: "group-1" });
  assert.ok(groupState?.connections[0]?.mapping, "그룹 관리 창은 그 그룹의 매핑을 읽는다");
  const overview = await syncActions.getCalendarSyncOverview();
  assert.deepEqual(overview.groups, [{ id: "group-1", name: "화요일 2:1", memberNames: ["student-1", "student-2"] }]);
  const [groupSummary, studentSummary] = overview.connections[0].mappings;
  assert.equal(groupSummary.targetKind, "GROUP");
  assert.equal(groupSummary.groupId, "group-1");
  assert.equal(groupSummary.studentId, null);
  assert.equal(groupSummary.targetName, "화요일 2:1");
  assert.deepEqual(groupSummary.memberNames, ["student-1", "student-2"]);
  assert.equal(studentSummary.targetKind, "STUDENT");
  assert.equal(studentSummary.targetName, "student-1");

  // 학생이 본인 레슨만 옮기면(관리자 이동은 멤버 모두를 옮긴다) 그 시각은 더는 그룹레슨이 아니다:
  // 그룹 캘린더에서 빠지고 다른 멤버 레슨은 개인 캘린더로 돌아간다.
  activeSession = createSession("student-2", "student");
  const apartStart = new Date(groupStart.getTime() + 3_600_000);
  const movedApart = await lessonActions.moveLesson("lesson-g2", "student-2", apartStart.toISOString());
  assert.ok(movedApart.success, movedApart.error);
  assert.equal(group.events.size, 0);
  assert.deepEqual(
    [...personal.events.values()].map((event) => event.start.getTime()).sort((a, b) => a - b),
    [groupStart.getTime(), soloStart.getTime()],
  );
  const movedBack = await lessonActions.moveLesson("lesson-g2", "student-2", groupStart.toISOString());
  assert.ok(movedBack.success, movedBack.error);
  assert.equal(group.events.size, 1);
  assert.deepEqual([...personal.events.values()].map((event) => event.start.getTime()), [soloStart.getTime()]);
  activeSession = createSession("admin-1", "admin");

  const [groupMapping] = await db.select().from(calendarMappings).where(eq(calendarMappings.groupId, "group-1"));
  const removed = await syncActions.removeCalendarMapping(groupMapping.id);
  assert.ok(removed.success, removed.error);
  assert.equal((await db.select().from(calendarMappings).where(eq(calendarMappings.groupId, "group-1"))).length, 0);
  assert.equal(group.events.size, 1, "해제해도 그룹 캘린더 일정은 남는다");
  assert.deepEqual(
    [...personal.events.values()].map((event) => event.start.getTime()).sort((a, b) => a - b),
    [groupStart.getTime(), soloStart.getTime()],
    "해제하면 그룹레슨이 멤버 개인 캘린더로 다시 올라간다",
  );
});

test("그룹 캘린더: 그룹레슨 삭제·멤버 계정 삭제는 원격 사본을 지우고, 거부된 그룹 해제는 Google 알림을 지키며 해제는 멈춘다", { concurrency: false }, async (context) => {
  const { db } = await setup(context, createSession("admin-1", "admin"));
  const channels = enableGoogleChannels(context);
  const personal1 = new FakeCalendar();
  const personal2 = new FakeCalendar();
  const group = new FakeCalendar();
  clientFactory.setCalendarClientFactoryForTests(async () =>
    routeByCalendar(new Map([["cal-1", personal1], ["cal-2", personal2], ["cal-g", group]])));
  const connectionId = await insertGoogleConnection(db);
  await db.insert(lessonGroups).values({ id: "group-1", name: "화요일 2:1" });
  await db.insert(lessonGroupMembers).values([
    { studentId: "student-1", groupId: "group-1" },
    { studentId: "student-2", groupId: "group-1" },
  ]);
  const first = new Date(Date.now() + 2 * 86_400_000);
  first.setUTCSeconds(0, 0);
  const second = new Date(first.getTime() + 7 * 86_400_000);
  await db.insert(lessons).values([
    { id: "lesson-a1", studentId: "student-1", scheduledAt: first },
    { id: "lesson-a2", studentId: "student-2", scheduledAt: first },
    { id: "lesson-b1", studentId: "student-1", scheduledAt: second },
    { id: "lesson-b2", studentId: "student-2", scheduledAt: second },
  ]);
  await mapStudent(db, connectionId, "student-1", "cal-1");
  const personal2Mapping = await mapStudent(db, connectionId, "student-2", "cal-2");
  const saved = await syncActions.saveCalendarMapping({}, form({ connectionId, target: "group:group-1", remoteCalendarId: "cal-g" }));
  assert.ok(saved.success, saved.error);
  const [groupMapping] = await db.select().from(calendarMappings).where(eq(calendarMappings.groupId, "group-1"));
  assert.equal(group.events.size, 2);
  assert.equal(personal1.events.size + personal2.events.size, 0, "그룹레슨은 개인 캘린더에서 빠진다");
  assert.ok((await db.select().from(calendarPushChannels)).some((row) => row.mappingId === groupMapping.id), "그룹 캘린더도 알림 channel을 등록한다");

  // 관리자가 그룹레슨(기준 레슨 포함)을 지우면 그룹 캘린더 사본도 지워지고, 다시 동기화해도 가져오지 않는다.
  await lessonActions.deleteLesson("lesson-a1", "student-1", (await lessonActions.getLessonDeletion("lesson-a1", "student-1", +first))!);
  assert.deepEqual([...group.events.values()].map((event) => event.start.getTime()), [second.getTime()]);
  assert.equal((await db.select().from(calendarSyncLinks).where(eq(calendarSyncLinks.localId, "lesson-a1"))).length, 0);
  const resync = await syncActions.syncCalendarMappingNow(groupMapping.id);
  assert.ok(resync.success, resync.error);
  assert.equal(group.events.size, 1);
  assert.equal((await db.select().from(calendarGroupEvents)).length, 0, "지운 그룹레슨을 그룹 일정으로 가져오지 않는다");

  // 그룹 노트가 남아 해제가 거부되면 그룹 캘린더의 Google 알림은 그대로 살아 있어야 한다.
  await db.insert(privateNotes).values({
    id: "group-note", studentId: "student-2", authorId: "student-2", groupId: "group-1", title: "그룹 노트", contentHtml: "<p>x</p>",
  });
  const refused = await lessonGroupActions.deleteLessonGroupAction("group-1");
  assert.equal(refused.ok, false);
  assert.ok((await db.select().from(calendarPushChannels)).some((row) => row.mappingId === groupMapping.id), "거부된 해제 뒤에도 channel이 있다");

  // 기준 멤버(student-1)가 계정을 지우면 그룹이 한 명이 되어 그룹레슨이 사라진다: 그룹 캘린더 사본은 지워지고
  // 남은 멤버 레슨은 개인 캘린더로 돌아간다. 그룹 캘린더 매핑은 남는다.
  const deleted = await (await import("@/lib/account-privacy-atomic")).deleteStudentAccountAtomically({ kind: "d1", db } as never, {
    actorId: "student-1",
    operationId: crypto.randomUUID(),
    initiatingCleanupTokenDigest: "c".repeat(64),
    useEphemeralCleanupDigest: true,
    now: new Date(),
  });
  assert.equal(deleted.ok, true, JSON.stringify(deleted));
  assert.equal((await db.select().from(calendarMappings).where(eq(calendarMappings.groupId, "group-1"))).length, 1);
  assert.ok((await syncActions.syncCalendarMappingNow(groupMapping.id)).success);
  assert.equal(group.events.size, 0);
  assert.ok((await syncActions.syncCalendarMappingNow(personal2Mapping)).success);
  assert.deepEqual([...personal2.events.values()].map((event) => event.start.getTime()), [second.getTime()]);

  // 노트를 비운 뒤 해제하면 그룹 캘린더 channel을 멈추고 매핑은 cascade로 사라진다.
  await db.delete(privateNotes).where(eq(privateNotes.id, "group-note"));
  const groupWatch = channels.lastWatchFor("cal-g");
  const dissolved = await lessonGroupActions.deleteLessonGroupAction("group-1");
  assert.equal(dissolved.ok, true);
  assert.ok(channels.stops.some((stop) => stop.channelId === groupWatch.channelId), "해제 전에 그룹 캘린더 channel을 멈춘다");
  assert.equal((await db.select().from(calendarMappings).where(eq(calendarMappings.groupId, "group-1"))).length, 0);
  assert.equal((await db.select().from(calendarPushChannels)).filter((row) => row.mappingId === groupMapping.id).length, 0);
});
