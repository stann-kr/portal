import assert from "node:assert/strict";
import { after, before, mock, test, type TestContext } from "node:test";
import { asc, eq } from "drizzle-orm";
import type { AuthSession } from "@/lib/auth-guard";
import { diggingColumns, diggingPlaylists, diggingTracks, profiles } from "@/db/schema";
import { createIsolatedPortalD1, type IsolatedPortalD1 } from "@/test/isolated-d1";

type PortalTestDb = IsolatedPortalD1["db"];

let activeDb: PortalTestDb | null = null;
let activeSession = createSession("student-1", "student");
let playlistActions: typeof import("@/lib/actions/digging-playlists");
let diggingActions: typeof import("@/lib/actions/digging");
let soundCloudTitleCalls: string[] = [];
let soundCloudTitle: string | null = "Warmup Picks";
// oEmbed 요청 도중 다른 탭이 행을 지우거나 추가하는 경합을 흉내 낸다.
let duringSoundCloudTitle: (() => Promise<void>) | null = null;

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
// 외부 SoundCloud 요청 대신 호출 기록만 남긴다. Beatport 등록은 이 함수를 부르지 않아야 한다.
mock.module("@/lib/digging-link-metadata", {
  namedExports: {
    fetchSoundCloudPlaylistTitle: async (url: string) => {
      soundCloudTitleCalls.push(url);
      const hook = duringSoundCloudTitle;
      duringSoundCloudTitle = null;
      if (hook) await hook();
      return soundCloudTitle;
    },
    fetchDiggingLinkMetadata: async () => ({}),
  },
});

const realFetch = globalThis.fetch;
const previousSecret = process.env.AUTH_SECRET;
before(async () => {
  process.env.AUTH_SECRET = crypto.randomUUID();
  // 혹시라도 실제 외부 요청이 나가면 테스트를 실패시킨다.
  globalThis.fetch = (async (input: unknown) => {
    throw new Error(`테스트 중 외부 요청 금지: ${String(input)}`);
  }) as typeof fetch;
  playlistActions = await import("@/lib/actions/digging-playlists");
  diggingActions = await import("@/lib/actions/digging");
});

after(() => {
  if (previousSecret === undefined) delete process.env.AUTH_SECRET;
  else process.env.AUTH_SECRET = previousSecret;
  globalThis.fetch = realFetch;
  mock.restoreAll();
});

async function setupDatabase(context: TestContext, session: AuthSession): Promise<PortalTestDb> {
  const isolated = await createIsolatedPortalD1();
  activeDb = isolated.db;
  activeSession = session;
  soundCloudTitleCalls = [];
  soundCloudTitle = "Warmup Picks";
  duringSoundCloudTitle = null;
  context.after(async () => {
    activeDb = null;
    await isolated.dispose();
  });
  await isolated.db.insert(profiles).values([
    { id: "student-1", email: "student-1@example.com", displayName: "student-1", role: "student" },
    { id: "student-2", email: "student-2@example.com", displayName: "student-2", role: "student" },
    { id: "admin-1", email: "admin-1@example.com", displayName: "admin-1", role: "admin" },
  ]);
  return isolated.db;
}

/** 화면이 방금 읽은 것처럼 현재 행의 updatedAt(ms)을 수정 토큰으로 쓴다. 없는 행은 0. */
async function tokenOf(playlistId: string): Promise<number> {
  const [row] = await requireActiveDb().select({ updatedAt: diggingPlaylists.updatedAt }).from(diggingPlaylists).where(eq(diggingPlaylists.id, playlistId));
  return row?.updatedAt.getTime() ?? 0;
}

async function readPlaylists(db: PortalTestDb) {
  return db.select().from(diggingPlaylists).orderBy(asc(diggingPlaylists.id));
}

test("학생은 Beatport를 외부 요청 없이 정규화해 등록하고 SoundCloud는 빈 제목을 oEmbed로 채운다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));

  const beatport = await playlistActions.createDiggingPlaylist(activeSession.user.id, {
    url: " https://beatport.com/playlists/share/11018932/?utm_source=share ",
    title: "  ",
    note: " 오프닝 후보 ",
  });
  assert.ok(beatport.ok, JSON.stringify(beatport));
  assert.equal(beatport.playlist.provider, "beatport");
  assert.equal(beatport.playlist.url, "https://www.beatport.com/playlists/share/11018932");
  assert.equal(beatport.playlist.title, null);
  assert.equal(beatport.playlist.note, "오프닝 후보");
  assert.deepEqual(soundCloudTitleCalls, []);

  const soundcloud = await playlistActions.createDiggingPlaylist(activeSession.user.id, {
    url: "https://m.soundcloud.com/stann/sets/warmup?si=abc",
  });
  assert.ok(soundcloud.ok, JSON.stringify(soundcloud));
  assert.equal(soundcloud.playlist.url, "https://soundcloud.com/stann/sets/warmup");
  assert.equal(soundcloud.playlist.title, "Warmup Picks");
  assert.deepEqual(soundCloudTitleCalls, ["https://soundcloud.com/stann/sets/warmup"]);

  // 사용자가 제목을 적으면 oEmbed를 부르지 않는다. oEmbed가 실패해도 등록은 성공한다.
  const titled = await playlistActions.createDiggingPlaylist(activeSession.user.id, {
    url: "https://soundcloud.com/stann/sets/closing",
    title: "마감 세트",
  });
  assert.ok(titled.ok && titled.playlist.title === "마감 세트");
  soundCloudTitle = null;
  const untitled = await playlistActions.createDiggingPlaylist(activeSession.user.id, {
    url: "https://soundcloud.com/stann/sets/private/s-AbC123",
  });
  assert.ok(untitled.ok && untitled.playlist.title === null);
  assert.equal(untitled.ok && untitled.playlist.url, "https://soundcloud.com/stann/sets/private/s-AbC123");
  assert.equal(soundCloudTitleCalls.length, 2);

  const rows = await readPlaylists(db);
  assert.equal(rows.length, 4);
  assert.ok(rows.every((row) => row.userId === "student-1"));
  const listed = await playlistActions.getDiggingPlaylists("student-1");
  assert.equal(listed.length, 4);
});

test("중복·잘못된 링크·길이 초과는 결과 오류로 돌려주고 DB를 바꾸지 않는다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  const created = await playlistActions.createDiggingPlaylist(activeSession.user.id, { url: "https://www.beatport.com/playlists/share/11018932" });
  assert.ok(created.ok);
  const before = await readPlaylists(db);

  const duplicate = await playlistActions.createDiggingPlaylist(activeSession.user.id, { url: "https://beatport.com/playlists/share/11018932/#x" });
  assert.deepEqual(duplicate, { ok: false, error: "이미 등록한 플레이리스트입니다." });
  for (const url of [
    "http://www.beatport.com/playlists/share/1",
    "https://on.soundcloud.com/AbCdE",
    "https://soundcloud.com/stann/some-track",
    "https://www.beatport.com:444/playlists/share/1",
    "https://user:pass@soundcloud.com/stann/sets/warmup",
    "https://example.com/playlists/share/1",
  ]) {
    const result = await playlistActions.createDiggingPlaylist(activeSession.user.id, { url });
    assert.equal(result.ok, false, url);
  }
  const longTitle = await playlistActions.createDiggingPlaylist(activeSession.user.id, {
    url: "https://www.beatport.com/playlists/share/2",
    title: "가".repeat(201),
  });
  assert.equal(longTitle.ok, false);
  assert.deepEqual(await readPlaylists(db), before);
  assert.deepEqual(soundCloudTitleCalls, []);
});

test("학생은 자기 플레이리스트만 고치고 지우며 다른 학생 행은 그대로 남는다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  const own = await playlistActions.createDiggingPlaylist(activeSession.user.id, { url: "https://www.beatport.com/playlists/share/1", title: "내 목록" });
  assert.ok(own.ok);
  activeSession = createSession("student-2", "student");
  const others = await playlistActions.createDiggingPlaylist(activeSession.user.id, { url: "https://www.beatport.com/playlists/share/1", title: "남의 목록", note: "메모" });
  assert.ok(others.ok, "다른 학생은 같은 링크를 따로 등록할 수 있다");
  const othersBefore = (await db.select().from(diggingPlaylists).where(eq(diggingPlaylists.id, others.playlist.id)))[0];

  activeSession = createSession("student-1", "student");
  assert.equal((await playlistActions.updateDiggingPlaylist(activeSession.user.id, others.playlist.id, { expectedUpdatedAt: await tokenOf(others.playlist.id), title: "탈취", note: null })).ok, false);
  assert.equal((await playlistActions.updateDiggingPlaylist(activeSession.user.id, others.playlist.id, { expectedUpdatedAt: await tokenOf(others.playlist.id),
    url: "https://soundcloud.com/stann/sets/stolen",
    title: null,
    note: null,
  })).ok, false);
  assert.equal((await playlistActions.deleteDiggingPlaylist(activeSession.user.id, others.playlist.id)).ok, false);
  // 대상 학생을 다른 학생으로 바꿔 보내도 학생 세션은 본인만 대상으로 삼을 수 있다.
  await assert.rejects(playlistActions.createDiggingPlaylist("student-2", { url: "https://www.beatport.com/playlists/share/7" }), /Unauthorized/u);
  await assert.rejects(playlistActions.updateDiggingPlaylist("student-2", others.playlist.id, { expectedUpdatedAt: await tokenOf(others.playlist.id), title: "탈취" }), /Unauthorized/u);
  await assert.rejects(playlistActions.deleteDiggingPlaylist("student-2", others.playlist.id), /Unauthorized/u);
  assert.deepEqual(
    (await db.select().from(diggingPlaylists).where(eq(diggingPlaylists.id, others.playlist.id)))[0],
    othersBefore,
  );

  const updated = await playlistActions.updateDiggingPlaylist(activeSession.user.id, own.playlist.id, { expectedUpdatedAt: await tokenOf(own.playlist.id), title: "  ", note: " 새 메모 " });
  assert.ok(updated.ok);
  assert.equal(updated.playlist.title, null);
  assert.equal(updated.playlist.note, "새 메모");
  const stored = (await db.select().from(diggingPlaylists).where(eq(diggingPlaylists.id, own.playlist.id)))[0];
  assert.equal(stored?.title, null);
  assert.equal(stored?.note, "새 메모");
  assert.equal(stored?.url, "https://www.beatport.com/playlists/share/1");
  assert.ok(stored && stored.updatedAt.getTime() >= stored.createdAt.getTime());

  const ownDeleted = await playlistActions.deleteDiggingPlaylist(activeSession.user.id, own.playlist.id);
  assert.ok(ownDeleted.ok && ownDeleted.playlist.id === own.playlist.id, "지운 행을 되돌리기용으로 돌려준다");
  assert.deepEqual((await readPlaylists(db)).map((row) => row.id), [others.playlist.id]);

  // 되돌리기: 같은 id·만든 시각으로 본인 행에 돌아온다. 두 번 눌러도 한 행이다.
  const restored = await playlistActions.restoreDiggingPlaylist(activeSession.user.id, ownDeleted.playlist);
  assert.ok(restored.ok, JSON.stringify(restored));
  assert.equal(restored.playlist.id, own.playlist.id);
  assert.equal(restored.playlist.createdAt.getTime(), ownDeleted.playlist.createdAt.getTime());
  assert.ok((await playlistActions.restoreDiggingPlaylist(activeSession.user.id, ownDeleted.playlist)).ok);
  const restoredRow = (await db.select().from(diggingPlaylists).where(eq(diggingPlaylists.id, own.playlist.id)))[0];
  assert.equal(restoredRow?.userId, "student-1");
  assert.equal((await readPlaylists(db)).length, 2);
  // 남의 행 id로 되돌리기를 보내도 그 행을 가져오지 못하고, 남을 대상으로 보내면 권한 오류다.
  assert.equal((await playlistActions.restoreDiggingPlaylist(activeSession.user.id, others.playlist)).ok, false);
  await assert.rejects(playlistActions.restoreDiggingPlaylist("student-2", ownDeleted.playlist), /Unauthorized/u);
  assert.deepEqual(
    (await db.select().from(diggingPlaylists).where(eq(diggingPlaylists.id, others.playlist.id)))[0],
    othersBefore,
  );
  // 지운 뒤 같은 링크를 다시 등록했으면 되돌리지 않고 중복 안내를 준다.
  const again = await playlistActions.deleteDiggingPlaylist(activeSession.user.id, own.playlist.id);
  assert.ok(again.ok);
  assert.ok((await playlistActions.createDiggingPlaylist(activeSession.user.id, { url: again.playlist.url })).ok);
  assert.deepEqual(await playlistActions.restoreDiggingPlaylist(activeSession.user.id, again.playlist), { ok: false, error: "이미 등록한 플레이리스트입니다." });

  await assert.rejects(playlistActions.getDiggingPlaylists("student-2"));
});

test("관리자(Stann)는 대상 학생을 명시해 플레이리스트를 등록·수정·삭제하고 다른 학생 행에는 닿지 않는다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  const own = await playlistActions.createDiggingPlaylist("student-1", { url: "https://soundcloud.com/stann/sets/warmup", title: "Warmup" });
  assert.ok(own.ok);
  activeSession = createSession("student-2", "student");
  const others = await playlistActions.createDiggingPlaylist("student-2", { url: "https://www.beatport.com/playlists/share/2", title: "남의 목록" });
  assert.ok(others.ok);
  const othersBefore = (await db.select().from(diggingPlaylists).where(eq(diggingPlaylists.id, others.playlist.id)))[0];

  activeSession = createSession("admin-1", "admin");
  const listed = await playlistActions.getDiggingPlaylists("student-1");
  assert.deepEqual(listed.map((row) => row.id), [own.playlist.id]);

  // 등록: 대상 학생 행으로 저장하고, 링크 검증·중복 안내는 학생과 같다.
  const created = await playlistActions.createDiggingPlaylist("student-1", { url: "https://beatport.com/playlists/share/9?utm=x", note: " Stann 추천 " });
  assert.ok(created.ok, JSON.stringify(created));
  assert.equal(created.playlist.url, "https://www.beatport.com/playlists/share/9");
  const createdRow = (await db.select().from(diggingPlaylists).where(eq(diggingPlaylists.id, created.playlist.id)))[0];
  assert.equal(createdRow?.userId, "student-1");
  assert.equal(createdRow?.note, "Stann 추천");
  assert.deepEqual(
    await playlistActions.createDiggingPlaylist("student-1", { url: "https://www.beatport.com/playlists/share/9" }),
    { ok: false, error: "이미 등록한 플레이리스트입니다." },
  );
  assert.equal((await playlistActions.createDiggingPlaylist("student-1", { url: "https://example.com/list" })).ok, false);

  // 수정·삭제: 대상 학생의 행만 바뀐다.
  const updated = await playlistActions.updateDiggingPlaylist("student-1", own.playlist.id, { expectedUpdatedAt: await tokenOf(own.playlist.id), title: "Stann 수정", note: null });
  assert.ok(updated.ok && updated.playlist.title === "Stann 수정");
  const adminDeleted = await playlistActions.deleteDiggingPlaylist("student-1", created.playlist.id);
  assert.ok(adminDeleted.ok);
  // 관리자도 대상 학생 행으로 되돌린다(등록과 같은 권한).
  const adminRestored = await playlistActions.restoreDiggingPlaylist("student-1", adminDeleted.playlist);
  assert.ok(adminRestored.ok);
  assert.equal((await db.select().from(diggingPlaylists).where(eq(diggingPlaylists.id, created.playlist.id)))[0]?.userId, "student-1");
  assert.ok((await playlistActions.deleteDiggingPlaylist("student-1", created.playlist.id)).ok);

  // 대상 학생과 다른 학생의 행 id를 섞어 보내면 찾을 수 없음으로 끝나고 그 행은 그대로다.
  assert.equal((await playlistActions.updateDiggingPlaylist("student-1", others.playlist.id, { expectedUpdatedAt: await tokenOf(others.playlist.id), title: "섞기" })).ok, false);
  assert.equal((await playlistActions.deleteDiggingPlaylist("student-1", others.playlist.id)).ok, false);
  assert.deepEqual(
    (await db.select().from(diggingPlaylists).where(eq(diggingPlaylists.id, others.playlist.id)))[0],
    othersBefore,
  );

  // 학생이 아닌 대상(관리자 자신·없는 id·빈 값)은 거부하고 행을 만들지 않는다.
  const rowsBefore = await readPlaylists(db);
  for (const target of ["admin-1", "missing-student", ""]) {
    await assert.rejects(playlistActions.createDiggingPlaylist(target, { url: "https://www.beatport.com/playlists/share/10" }), /Student not found/u);
    await assert.rejects(playlistActions.updateDiggingPlaylist(target, own.playlist.id, { expectedUpdatedAt: await tokenOf(own.playlist.id), title: "x" }), /Student not found/u);
    await assert.rejects(playlistActions.deleteDiggingPlaylist(target, own.playlist.id), /Student not found/u);
  }
  assert.deepEqual(await readPlaylists(db), rowsBefore);
  await assert.rejects(playlistActions.getDiggingPlaylists("admin-1"));
});

test("관리자 등록도 학생별 100개 상한을 지킨다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("admin-1", "admin"));
  const seeds = Array.from({ length: 100 }, (_, index) => ({
    id: `seed-${String(index).padStart(3, "0")}`,
    userId: "student-1",
    provider: "beatport" as const,
    url: `https://www.beatport.com/playlists/share/${1000 + index}`,
    dugOn: "2026-11-20",
  }));
  for (let index = 0; index < seeds.length; index += 10) {
    await db.insert(diggingPlaylists).values(seeds.slice(index, index + 10));
  }
  assert.deepEqual(
    await playlistActions.createDiggingPlaylist("student-1", { url: "https://www.beatport.com/playlists/share/5" }),
    { ok: false, error: "플레이리스트는 최대 100개까지 등록할 수 있습니다." },
  );
  assert.ok((await playlistActions.createDiggingPlaylist("student-2", { url: "https://www.beatport.com/playlists/share/5" })).ok);
});

test("링크를 바꾸면 provider를 다시 정하고, SoundCloud로 바꾸며 제목을 비우면 oEmbed 제목을 채운다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  const created = await playlistActions.createDiggingPlaylist(activeSession.user.id, { url: "https://www.beatport.com/playlists/share/1", note: "메모" });
  assert.ok(created.ok);
  assert.deepEqual(soundCloudTitleCalls, []);

  const toSoundCloud = await playlistActions.updateDiggingPlaylist(activeSession.user.id, created.playlist.id, { expectedUpdatedAt: await tokenOf(created.playlist.id),
    url: "https://m.soundcloud.com/stann/sets/warmup?si=x",
    title: " ",
    note: "메모",
  });
  assert.ok(toSoundCloud.ok, JSON.stringify(toSoundCloud));
  assert.equal(toSoundCloud.playlist.provider, "soundcloud");
  assert.equal(toSoundCloud.playlist.url, "https://soundcloud.com/stann/sets/warmup");
  assert.equal(toSoundCloud.playlist.title, "Warmup Picks");
  assert.deepEqual(soundCloudTitleCalls, ["https://soundcloud.com/stann/sets/warmup"]);
  const stored = (await db.select().from(diggingPlaylists).where(eq(diggingPlaylists.id, created.playlist.id)))[0];
  assert.equal(stored?.provider, "soundcloud");
  assert.equal(stored?.url, "https://soundcloud.com/stann/sets/warmup");
  assert.equal(stored?.title, "Warmup Picks");
  assert.equal(stored?.createdAt.getTime(), created.playlist.createdAt.getTime());

  // 링크가 그대로면 제목을 비워도 외부 요청을 하지 않는다.
  const sameUrl = await playlistActions.updateDiggingPlaylist(activeSession.user.id, created.playlist.id, { expectedUpdatedAt: await tokenOf(created.playlist.id),
    url: "https://soundcloud.com/stann/sets/warmup",
    title: null,
    note: null,
  });
  assert.ok(sameUrl.ok && sameUrl.playlist.title === null);
  assert.equal(soundCloudTitleCalls.length, 1);

  // Beatport로 바꾸면 요청하지 않고 기본 이름을 쓴다.
  const toBeatport = await playlistActions.updateDiggingPlaylist(activeSession.user.id, created.playlist.id, { expectedUpdatedAt: await tokenOf(created.playlist.id),
    url: "https://beatport.com/playlists/share/77/",
    title: null,
    note: null,
  });
  assert.ok(toBeatport.ok);
  assert.equal(toBeatport.playlist.provider, "beatport");
  assert.equal(toBeatport.playlist.url, "https://www.beatport.com/playlists/share/77");
  assert.equal(toBeatport.playlist.title, null);
  assert.equal(soundCloudTitleCalls.length, 1);
});

test("링크 수정은 중복·잘못된 링크를 거부하고 행을 바꾸지 않는다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  const first = await playlistActions.createDiggingPlaylist(activeSession.user.id, { url: "https://www.beatport.com/playlists/share/1" });
  const second = await playlistActions.createDiggingPlaylist(activeSession.user.id, { url: "https://www.beatport.com/playlists/share/2", title: "둘째" });
  assert.ok(first.ok && second.ok);
  const before = await readPlaylists(db);

  assert.deepEqual(
    await playlistActions.updateDiggingPlaylist(activeSession.user.id, second.playlist.id, { expectedUpdatedAt: await tokenOf(second.playlist.id), url: "https://beatport.com/playlists/share/1?x=1", title: "둘째" }),
    { ok: false, error: "이미 등록한 플레이리스트입니다." },
  );
  for (const url of [
    "",
    "https://soundcloud.com/stann/some-track",
    "https://www.beatport.com:443/playlists/share/3",
    "https://soundcloud.com:443/stann/sets/warmup",
    "http://www.beatport.com/playlists/share/3",
  ]) {
    const result = await playlistActions.updateDiggingPlaylist(activeSession.user.id, second.playlist.id, { expectedUpdatedAt: await tokenOf(second.playlist.id), url, title: "둘째" });
    assert.equal(result.ok, false, url);
  }

  // 수정 도중 다른 탭이 같은 링크를 등록하면 unique index 위반도 같은 중복 안내로 돌려준다.
  duringSoundCloudTitle = async () => {
    await db.insert(diggingPlaylists).values({
      id: "race-dup",
      userId: "student-1",
      provider: "soundcloud",
      url: "https://soundcloud.com/stann/sets/race",
      dugOn: "2026-11-20",
    });
  };
  assert.deepEqual(
    await playlistActions.updateDiggingPlaylist(activeSession.user.id, second.playlist.id, { expectedUpdatedAt: await tokenOf(second.playlist.id), url: "https://soundcloud.com/stann/sets/race", title: null }),
    { ok: false, error: "이미 등록한 플레이리스트입니다." },
  );
  assert.deepEqual((await readPlaylists(db)).filter((row) => row.id !== "race-dup"), before);
});

test("지워진 행을 고치면 성공으로 보고하지 않고 찾을 수 없음 안내를 돌려준다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  const created = await playlistActions.createDiggingPlaylist(activeSession.user.id, { url: "https://www.beatport.com/playlists/share/1" });
  assert.ok(created.ok);
  const notFound = { ok: false, error: "플레이리스트를 찾을 수 없습니다. 새로고침 후 다시 시도해 주세요." };

  // 조회 뒤 UPDATE 전에 다른 탭이 지운 경합: oEmbed 요청 중 행을 지운다.
  duringSoundCloudTitle = async () => {
    await db.delete(diggingPlaylists).where(eq(diggingPlaylists.id, created.playlist.id));
  };
  assert.deepEqual(
    await playlistActions.updateDiggingPlaylist(activeSession.user.id, created.playlist.id, { expectedUpdatedAt: await tokenOf(created.playlist.id), url: "https://soundcloud.com/stann/sets/warmup", title: null }),
    notFound,
  );
  assert.deepEqual(await readPlaylists(db), []);
  assert.deepEqual(await playlistActions.updateDiggingPlaylist(activeSession.user.id, created.playlist.id, { expectedUpdatedAt: await tokenOf(created.playlist.id), title: "다시" }), notFound);
});

test("학생과 관리자가 같은 행을 동시에 고치면 나중 저장은 덮지 않고 충돌 안내를 받는다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  const created = await playlistActions.createDiggingPlaylist("student-1", { url: "https://www.beatport.com/playlists/share/1", note: "원래 메모" });
  assert.ok(created.ok);
  const readByBoth = created.playlist.updatedAt.getTime();
  const conflict = { ok: false, error: "다른 곳에서 먼저 고친 플레이리스트입니다. 새로고침해 바뀐 내용을 확인한 뒤 다시 고쳐 주세요." };

  // 학생이 먼저 저장한다(같은 초여도 updatedAt이 늘어난다).
  const studentSave = await playlistActions.updateDiggingPlaylist("student-1", created.playlist.id, { note: "학생 메모", expectedUpdatedAt: readByBoth });
  assert.ok(studentSave.ok, JSON.stringify(studentSave));
  assert.ok(studentSave.playlist.updatedAt.getTime() > readByBoth);

  // 같은 행을 먼저 읽어 둔 Stann의 저장은 학생 메모를 덮지 않는다.
  activeSession = createSession("admin-1", "admin");
  assert.deepEqual(
    await playlistActions.updateDiggingPlaylist("student-1", created.playlist.id, { note: "Stann 메모", expectedUpdatedAt: readByBoth }),
    conflict,
  );
  assert.equal((await readPlaylists(db))[0]?.note, "학생 메모");

  // 새로 읽은 값으로는 저장된다.
  const adminSave = await playlistActions.updateDiggingPlaylist("student-1", created.playlist.id, {
    note: "Stann 메모",
    expectedUpdatedAt: studentSave.playlist.updatedAt.getTime(),
  });
  assert.ok(adminSave.ok && adminSave.playlist.note === "Stann 메모");

  // SoundCloud 제목을 가져오는 사이 다른 쪽이 고쳐도 조건부 UPDATE가 덮지 않는다.
  duringSoundCloudTitle = async () => {
    await db.update(diggingPlaylists).set({ note: "그사이 저장", updatedAt: new Date(adminSave.playlist.updatedAt.getTime() + 5000) })
      .where(eq(diggingPlaylists.id, created.playlist.id));
  };
  assert.deepEqual(
    await playlistActions.updateDiggingPlaylist("student-1", created.playlist.id, {
      url: "https://soundcloud.com/stann/sets/race",
      title: null,
      expectedUpdatedAt: adminSave.playlist.updatedAt.getTime(),
    }),
    conflict,
  );
  const stored = (await readPlaylists(db))[0];
  assert.equal(stored?.note, "그사이 저장");
  assert.equal(stored?.url, "https://www.beatport.com/playlists/share/1");
});

test("수정 토큰이 없거나 숫자가 아니면 저장하지 않는다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("admin-1", "admin"));
  const created = await playlistActions.createDiggingPlaylist("student-1", { url: "https://www.beatport.com/playlists/share/1", note: "원래" });
  assert.ok(created.ok);
  const conflict = { ok: false, error: "다른 곳에서 먼저 고친 플레이리스트입니다. 새로고침해 바뀐 내용을 확인한 뒤 다시 고쳐 주세요." };
  for (const token of [undefined, null, "1", Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.deepEqual(
      await playlistActions.updateDiggingPlaylist("student-1", created.playlist.id, { note: "덮기", expectedUpdatedAt: token as unknown as number }),
      conflict,
    );
  }
  assert.equal((await readPlaylists(db))[0]?.note, "원래");
});

test("100개 상한은 INSERT가 다시 확인해 동시 등록에도 넘지 않는다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  const limitError = { ok: false, error: "플레이리스트는 최대 100개까지 등록할 수 있습니다." };
  const seeds = Array.from({ length: 99 }, (_, index) => ({
    id: `seed-${String(index).padStart(3, "0")}`,
    userId: "student-1",
    provider: "beatport" as const,
    url: `https://www.beatport.com/playlists/share/${1000 + index}`,
    dugOn: "2026-11-20",
  }));
  // D1은 한 문장의 bind 변수 수를 제한하므로 나눠 넣는다.
  for (let index = 0; index < seeds.length; index += 10) {
    await db.insert(diggingPlaylists).values(seeds.slice(index, index + 10));
  }
  // 다른 학생의 행은 상한에 세지 않는다.
  await db.insert(diggingPlaylists).values({
    id: "other-1",
    userId: "student-2",
    provider: "beatport",
    url: "https://www.beatport.com/playlists/share/1",
    dugOn: "2026-11-20",
  });

  // 개수 선검사(99개)를 지난 뒤 oEmbed 요청 중 다른 탭이 100번째를 등록한 경합.
  duringSoundCloudTitle = async () => {
    await db.insert(diggingPlaylists).values({
      id: "race-100",
      userId: "student-1",
      provider: "beatport",
      url: "https://www.beatport.com/playlists/share/9999",
      dugOn: "2026-11-20",
    });
  };
  assert.deepEqual(await playlistActions.createDiggingPlaylist(activeSession.user.id, { url: "https://soundcloud.com/stann/sets/late" }), limitError);
  assert.equal(soundCloudTitleCalls.length, 1);
  const owned = (await readPlaylists(db)).filter((row) => row.userId === "student-1");
  assert.equal(owned.length, 100);
  assert.ok(!owned.some((row) => row.url === "https://soundcloud.com/stann/sets/late"));

  // 100개가 찬 뒤에는 선검사가 바로 막는다.
  assert.deepEqual(await playlistActions.createDiggingPlaylist(activeSession.user.id, { url: "https://www.beatport.com/playlists/share/5" }), limitError);
  await db.delete(diggingPlaylists).where(eq(diggingPlaylists.id, "race-100"));
  const fits = await playlistActions.createDiggingPlaylist(activeSession.user.id, { url: "https://www.beatport.com/playlists/share/5" });
  assert.ok(fits.ok, JSON.stringify(fits));
});

test("학생은 플레이리스트 곡을 한 번에 보드에 넣고, 보드에 있는 곡·같은 목록 안 중복은 건너뛴다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  const columns = await diggingActions.getOrSeedColumns("student-1");
  const id = (name: string) => columns.find((column) => column.name === name)!.id;
  await db.insert(diggingTracks).values([
    { id: "t-link", userId: "student-1", linkUrl: "https://soundcloud.com/kerri/overtime", values: JSON.stringify({ [id("트랙명")]: "Overtime" }) },
    { id: "t-name", userId: "student-1", linkUrl: null, values: JSON.stringify({ [id("트랙명")]: "Glass Floor", [id("아티스트")]: "Rival Consoles" }) },
    // 다른 학생 보드의 같은 곡은 중복이 아니다.
    { id: "t-other", userId: "student-2", linkUrl: "https://soundcloud.com/lane8/midnight-drive", values: "{}" },
  ]);
  const fresh = Array.from({ length: 30 }, (_, index) => ({ title: `Track ${index}`, artist: `Artist ${index}`, linkUrl: null }));
  const result = await diggingActions.importDiggingTracks([
    { title: "Midnight Drive", artist: "Lane 8", linkUrl: "https://soundcloud.com/lane8/midnight-drive?in=x/sets/y" },
    { title: "Overtime", artist: "Kerri Chandler", linkUrl: "https://soundcloud.com/kerri/overtime/" },
    { title: "glass floor", artist: "RIVAL CONSOLES", linkUrl: null },
    { title: "Midnight Drive", artist: "Lane 8", linkUrl: "https://soundcloud.com/lane8/midnight-drive" },
    // 링크 없는 줄은 같은 목록 앞쪽의 링크 있는 곡과도 트랙명·아티스트로 겹친다.
    { title: "Midnight Drive", artist: "lane 8", linkUrl: null },
    ...fresh,
  ]);
  assert.ok(result.ok, JSON.stringify(result));
  assert.equal(result.created.length, 31, "25곡 넘게도 문장을 나눠 모두 넣는다");
  assert.equal(result.skipped, 4);
  const midnight = result.created[0];
  assert.equal(midnight.linkUrl, "https://soundcloud.com/lane8/midnight-drive");
  assert.deepEqual(midnight.values, {
    [id("트랙명")]: "Midnight Drive",
    [id("아티스트")]: "Lane 8",
    [id("링크")]: "https://soundcloud.com/lane8/midnight-drive",
  });
  assert.deepEqual(result.created[1].values, { [id("트랙명")]: "Track 0", [id("아티스트")]: "Artist 0" }, "링크 없는 곡은 링크 칸을 비운다");

  const rows = await db.select().from(diggingTracks).where(eq(diggingTracks.userId, "student-1"));
  assert.equal(rows.length, 33);
  const saved = rows.find((row) => row.id === midnight.id)!;
  assert.equal(saved.linkUrl, "https://soundcloud.com/lane8/midnight-drive");
  assert.deepEqual(JSON.parse(saved.values), midnight.values);

  const again = await diggingActions.importDiggingTracks(fresh.slice(0, 2));
  assert.ok(again.ok);
  assert.deepEqual([again.created.length, again.skipped], [0, 2], "같은 목록을 다시 가져오면 아무것도 늘지 않는다");
  await diggingActions.updateDiggingColumn(id("트랙명"), { name: "제목" });
  await diggingActions.updateDiggingColumn(id("아티스트"), { name: "가수" });
  const item = { title: "곡명", artist: "가수명", linkUrl: null };
  const racing = await Promise.all([diggingActions.importDiggingTracks([item]), diggingActions.importDiggingTracks([item])]);
  assert.equal(racing.flatMap((result) => result.ok ? result.created : []).length, 1);
  const added = (await diggingActions.getDiggingTracks("student-1")).filter((row) => row.values[id("트랙명")] === "곡명");
  assert.deepEqual(added.map((row) => row.values), [{ [id("트랙명")]: "곡명", [id("아티스트")]: "가수명" }]);
  for (const link of ["https://soundcloud.com/lane8/other", ""]) {
    await diggingActions.updateDiggingTrackValue(midnight.id, id("링크"), link);
    const [updated] = await db.select().from(diggingTracks).where(eq(diggingTracks.id, midnight.id));
    assert.equal(updated.linkUrl, link || null);
  }
});

test("트랙 가져오기는 학생 본인만, 허용한 링크·상한 안에서만 쓰고 거절하면 DB가 그대로다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("admin-1", "admin"));
  await assert.rejects(diggingActions.importDiggingTracks([{ title: "A", artist: "B", linkUrl: null }]), /학생만/u);

  activeSession = createSession("student-1", "student");
  await diggingActions.getOrSeedColumns("student-1");
  const bad = await diggingActions.importDiggingTracks([
    { title: "Fine", artist: "Artist", linkUrl: null },
    { title: "Bad", artist: "Artist", linkUrl: "https://evil.example/track" },
  ]);
  assert.deepEqual(bad, { ok: false, error: "지원하는 HTTPS 음악 링크를 입력해 주세요." });
  const tooMany = await diggingActions.importDiggingTracks(Array.from({ length: 221 }, (_, index) => ({ title: `T${index}`, artist: "A", linkUrl: null })));
  assert.equal(tooMany.ok, false);
  const empty = await diggingActions.importDiggingTracks([{ title: "  ", artist: "", linkUrl: null }]);
  assert.equal(empty.ok, false);

  // 트랙명·아티스트 칸을 모두 지운 보드에는 넣을 곳이 없다.
  await db.delete(diggingColumns).where(eq(diggingColumns.userId, "student-1"));
  await db.insert(diggingColumns).values({ id: "memo", userId: "student-1", name: "메모", columnType: "textarea", sortOrder: 0 });
  const noColumns = await diggingActions.importDiggingTracks([{ title: "A", artist: "B", linkUrl: null }]);
  assert.equal(noColumns.ok, false);
  assert.equal((await db.select().from(diggingTracks)).length, 0);
});

test("트랙 삭제 되돌리기는 선택지에서 빠진 옛 선택값도 원래 칸에 복원한다", async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  const column = (await diggingActions.getOrSeedColumns("student-1")).find((item) => item.columnType === "select")!;
  const track = await diggingActions.createDiggingTrack({ values: { [column.id]: "좋음" } });
  await diggingActions.updateDiggingColumn(column.id, { name: column.name, options: ["보통"] });
  const deleted = await diggingActions.deleteDiggingTrack(track.id);
  assert.ok(deleted);
  await assert.rejects(diggingActions.restoreDiggingTrack({ ...deleted, undo: { ...deleted.undo, raw: "{}" } }));
  activeSession = createSession("student-2", "student");
  await assert.rejects(diggingActions.restoreDiggingTrack(deleted));
  activeSession = createSession("student-1", "student");
  await diggingActions.restoreDiggingTrack(deleted);
  const [row] = await db.select().from(diggingTracks);
  assert.deepEqual(JSON.parse(row.values), track.values);
  await diggingActions.addDiggingColumn({ name: "임시", columnType: "text" });
  const extra = (await diggingActions.getOrSeedColumns("student-1")).find((item) => item.name === "임시")!;
  await diggingActions.updateDiggingTrackValue(track.id, extra.id, "삭제될 칸");
  const again = await diggingActions.deleteDiggingTrack(track.id);
  assert.ok(again);
  await diggingActions.deleteDiggingColumn(extra.id);
  const restored = await diggingActions.restoreDiggingTrack(again);
  assert.equal(restored.omitted, 1);
  assert.deepEqual(restored.values, track.values);
});

test("트랙 삭제 되돌리기는 학생 본인만, 같은 id·만든 시각으로 넣고 남의 행·관리자는 막는다", { concurrency: false }, async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  await diggingActions.getOrSeedColumns("student-1");
  const imported = await diggingActions.importDiggingTracks([{ title: "Keep", artist: "A", linkUrl: "https://soundcloud.com/a/keep" }]);
  assert.ok(imported.ok);
  const track = imported.created[0];
  const deleted = await diggingActions.deleteDiggingTrack(track.id);
  assert.ok(deleted, "지운 행을 되돌리기용으로 돌려준다");
  assert.equal((await db.select().from(diggingTracks)).length, 0);

  // 관리자는 트랙 보드를 쓰지 않는다(학생 본인만).
  activeSession = createSession("admin-1", "admin");
  await assert.rejects(diggingActions.restoreDiggingTrack(deleted));
  activeSession = createSession("student-1", "student");
  const restored = await diggingActions.restoreDiggingTrack({ ...deleted, values: { ...deleted.values, "no-such-column": "x" } });
  assert.equal(restored.id, track.id);
  assert.deepEqual(restored.values, track.values, "지금 없는 칸 값은 버린다");
  assert.equal(restored.createdAt?.getTime(), deleted.createdAt?.getTime());
  // 두 번 눌러도 한 행.
  await diggingActions.restoreDiggingTrack(deleted);
  const rows = await db.select().from(diggingTracks);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].userId, "student-1");

  // 다른 학생이 같은 id로 되돌리기를 보내도 남의 행을 가져가지 못한다.
  activeSession = createSession("student-2", "student");
  await assert.rejects(diggingActions.restoreDiggingTrack(deleted));
  assert.equal((await db.select().from(diggingTracks))[0].userId, "student-1");
  await assert.rejects(diggingActions.restoreDiggingTrack({ ...deleted, id: "bad id/../x" }));
});

test("아티스트·레이블은 본인과 관리자만 관리하고 다른 학생의 행을 읽거나 고치거나 지울 수 없다", async (context) => {
  await setupDatabase(context, createSession("student-1", "student"));
  const actions = await import("@/lib/actions/digging-names");
  const input = { kind: "artist", name: "  Kerri   Chandler ", url: "https://example.com/music" } as const;
  const created = await actions.createDiggingName("student-1", input);
  assert.ok(created.ok);
  const { id, updatedAt } = created.item;
  assert.equal(created.item.name, "Kerri Chandler");
  assert.equal(created.item.dugOn, (await import("@/lib/date-input")).toKstDateInputValue());
  const edit = { ...input, name: "Other", expectedUpdatedAt: updatedAt.getTime() };
  activeSession = createSession("student-2", "student");
  await assert.rejects(actions.getDiggingNames("student-1"));
  await assert.rejects(actions.createDiggingName("student-1", edit));
  await assert.rejects(actions.updateDiggingName("student-1", id, edit));
  await assert.rejects(actions.deleteDiggingName("student-1", id, edit.expectedUpdatedAt));
  await assert.rejects(actions.restoreDiggingName("student-1", created.item));
  assert.deepEqual(await actions.getDiggingNames("student-2"), []);
  assert.equal((await actions.updateDiggingName("student-2", id, edit)).ok, false);
  assert.equal((await actions.deleteDiggingName("student-2", id, edit.expectedUpdatedAt)).ok, false);
  assert.ok((await actions.createDiggingName("student-2", input)).ok);
  activeSession = createSession("admin-1", "admin");
  assert.deepEqual(await actions.getDiggingNames("student-1"), [created.item]);
  const changed = await actions.updateDiggingName("student-1", id, edit);
  assert.ok(changed.ok);
  assert.equal((await actions.updateDiggingName("student-1", id, edit)).ok, false);
  assert.equal((await actions.deleteDiggingName("student-1", id, edit.expectedUpdatedAt)).ok, false);
  const removed = await actions.deleteDiggingName("student-1", id, changed.item.updatedAt.getTime());
  assert.ok(removed.ok);
  assert.ok((await actions.restoreDiggingName("student-1", removed.item)).ok);
  assert.equal((await actions.getDiggingNames("student-1"))[0]?.name, "Other");
});

test("아티스트·레이블은 https 링크와 이름을 검증하고 종류별 중복과 학생별 합산 100개 상한을 지킨다", async (context) => {
  const db = await setupDatabase(context, createSession("student-1", "student"));
  const actions = await import("@/lib/actions/digging-names");
  const { diggingNames } = await import("@/db/schema");
  const input = { kind: "label", name: "Rhythm Section" } as const;
  for (const url of ["http://example.com", "https://u:p@example.com", "https://@example.com", "https://example.com:443", "https://example.com:80"]) {
    assert.equal((await actions.createDiggingName("student-1", { ...input, url })).ok, false);
  }
  assert.equal((await actions.createDiggingName("student-1", { ...input, name: " " })).ok, false);
  assert.ok((await actions.createDiggingName("student-1", input)).ok);
  const duplicate = await actions.createDiggingName("student-1", { ...input, name: " rhythm  SECTION " });
  assert.ok(!duplicate.ok);
  assert.match(duplicate.error, /이미/);
  const artist = await actions.createDiggingName("student-1", { ...input, kind: "artist" });
  assert.ok(artist.ok);
  assert.equal((await actions.updateDiggingName("student-1", artist.item.id, { ...input, expectedUpdatedAt: artist.item.updatedAt.getTime() })).ok, false);
  for (let start = 2; start < 99; start += 8) {
    await db.insert(diggingNames).values(Array.from({ length: Math.min(8, 99 - start) }, (_, i) => {
      const name = String(start + i);
      return { id: name, userId: "student-1", kind: "artist" as const, name, nameKey: name };
    }));
  }
  const last = await Promise.all(["a", "b"].map((name) => actions.createDiggingName("student-1", { ...input, name })));
  assert.equal(last.filter((result) => result.ok).length, 1);
  assert.ok(last.some((result) => !result.ok && result.error.includes("100")));
  assert.equal((await actions.getDiggingNames("student-1")).length, 100);
});
