/**
 * @file src/lib/actions/digging-playlists.ts
 * @description 디깅 보드 위 플레이리스트(Beatport 공유·SoundCloud 세트 링크) 조회·등록·수정·삭제 서버 액션.
 * 읽기·쓰기 모두 학생 본인 또는 관리자(Stann)가 하며, 대상 학생 id를 명시로 받아 활성 학생인지 확인한다.
 * 관리자 쓰기는 2026-10-30 사용자 결정에 따른 소유권 예외이며 플레이리스트와 아티스트·레이블에 해당한다(트랙 보드는 학생 본인만).
 * 모든 쓰기 WHERE에 대상 학생 user_id를 둬 다른 학생 행에 닿지 않게 한다.
 * 디깅한 날(dug_on, KST)은 학생이 고르고 기본은 오늘이다. 목록은 디깅한 날 최근 순이다(캔버스 FlowGaps1123 ③).
 * Beatport는 어떤 외부 요청도 하지 않고, SoundCloud는 새 링크의 제목이 비었을 때만 oEmbed로 제목을 채운다.
 * 입력 오류(잘못된 링크·중복·길이)는 화면이 문구를 보일 수 있게 결과 객체로, 권한 오류는 throw로 돌려준다.
 */
"use server";

import { isReadOnlyRequest } from "@/lib/request-write-gate";
import { STUDENT_VIEW_WRITE_MESSAGE } from "@/lib/student-view";
import { revalidatePath } from "next/cache";
import { and, count, desc, eq, ne, sql } from "drizzle-orm";
import { createDb } from "@/db/client";
import { diggingPlaylists } from "@/db/schema";
import { requireAuth, requireStudentOwnerOrAdmin } from "@/lib/auth-guard";
import {
  DIGGING_PLAYLISTS_MAX_COUNT,
  clampDiggingPlaylistTitle,
  normalizeDiggingPlaylistUrl,
  parseDiggingDate,
  parseDiggingPlaylistNote,
  parseDiggingPlaylistTitle,
  type DiggingPlaylistProviderName,
} from "@/lib/digging-contract";
import { fetchSoundCloudPlaylistTitle } from "@/lib/digging-link-metadata";
import { isUniqueViolation } from "@/lib/db-errors";
import { toKstDateInputValue } from "@/lib/date-input";

export type DiggingPlaylist = {
  id: string;
  provider: DiggingPlaylistProviderName;
  url: string;
  title: string | null;
  note: string | null;
  /** 디깅한 날(KST YYYY-MM-DD). */
  dugOn: string;
  createdAt: Date;
  updatedAt: Date;
};

export type DiggingPlaylistMutationResult =
  | { ok: true; playlist: DiggingPlaylist }
  | { ok: false; error: string };

const DUPLICATE_MESSAGE = "이미 등록한 플레이리스트입니다.";
const LIMIT_MESSAGE = `플레이리스트는 최대 ${DIGGING_PLAYLISTS_MAX_COUNT}개까지 등록할 수 있습니다.`;
const NOT_FOUND_MESSAGE = "플레이리스트를 찾을 수 없습니다. 새로고침 후 다시 시도해 주세요.";
const CONFLICT_MESSAGE = "다른 곳에서 먼저 고친 플레이리스트입니다. 새로고침해 바뀐 내용을 확인한 뒤 다시 고쳐 주세요.";

const playlistColumns = {
  id: diggingPlaylists.id,
  provider: diggingPlaylists.provider,
  url: diggingPlaylists.url,
  title: diggingPlaylists.title,
  note: diggingPlaylists.note,
  dugOn: diggingPlaylists.dugOn,
  createdAt: diggingPlaylists.createdAt,
  updatedAt: diggingPlaylists.updatedAt,
};

/** 학생의 플레이리스트(디깅한 날 최근 순, 같은 날은 최근 등록순). 학생 본인 또는 관리자만 읽는다. */
export async function getDiggingPlaylists(userId: string): Promise<DiggingPlaylist[]> {
  const session = await requireAuth();
  await requireStudentOwnerOrAdmin(session, userId);
  const db = createDb();
  return db
    .select(playlistColumns)
    .from(diggingPlaylists)
    .where(eq(diggingPlaylists.userId, userId))
    .orderBy(desc(diggingPlaylists.dugOn), desc(diggingPlaylists.createdAt), desc(diggingPlaylists.id));
}

export async function createDiggingPlaylist(studentId: string, input: {
  url: string;
  title?: string | null;
  note?: string | null;
  /** 디깅한 날. 비우면 오늘(KST). */
  dugOn?: string | null;
}): Promise<DiggingPlaylistMutationResult> {
  if (await isReadOnlyRequest()) return { ok: false, error: STUDENT_VIEW_WRITE_MESSAGE };
  const userId = await requirePlaylistWriter(studentId);
  const normalized = normalizeDiggingPlaylistUrl(input?.url);
  if (!normalized.ok) return normalized;
  const today = toKstDateInputValue();
  const dugOn = parseDiggingDate(input?.dugOn || today, today);
  if (!dugOn.ok) return dugOn;
  const title = parseDiggingPlaylistTitle(input?.title);
  if (!title.ok) return title;
  const note = parseDiggingPlaylistNote(input?.note);
  if (!note.ok) return note;

  const db = createDb();
  const [existing] = await db
    .select({ id: diggingPlaylists.id })
    .from(diggingPlaylists)
    .where(and(eq(diggingPlaylists.userId, userId), eq(diggingPlaylists.url, normalized.url)))
    .limit(1);
  if (existing) return { ok: false, error: DUPLICATE_MESSAGE };
  const [{ value: owned } = { value: 0 }] = await db
    .select({ value: count() })
    .from(diggingPlaylists)
    .where(eq(diggingPlaylists.userId, userId));
  if (owned >= DIGGING_PLAYLISTS_MAX_COUNT) return { ok: false, error: LIMIT_MESSAGE };

  // SoundCloud만 제목을 자동으로 채운다. 실패해도 등록은 계속하고 화면은 기본 이름을 보인다.
  const resolvedTitle = title.value
    ?? (normalized.provider === "soundcloud"
      ? clampDiggingPlaylistTitle(await fetchSoundCloudPlaylistTitle(normalized.url))
      : null);

  const now = new Date(Math.floor(Date.now() / 1000) * 1000);
  const playlist: DiggingPlaylist = {
    id: crypto.randomUUID(),
    provider: normalized.provider,
    url: normalized.url,
    title: resolvedTitle,
    note: note.value,
    dugOn: dugOn.value,
    createdAt: now,
    updatedAt: now,
  };
  const nowSeconds = Math.floor(now.getTime() / 1000);
  let inserted: { id: string }[];
  try {
    // 위 개수 확인은 oEmbed 요청을 아끼는 빠른 길이고, 동시 등록에서도 상한을 넘지 않게 INSERT가 개수를 다시 확인한다.
    inserted = await db.all<{ id: string }>(sql`
      INSERT INTO digging_playlists (id, user_id, provider, url, title, note, dug_on, created_at, updated_at)
      SELECT ${playlist.id}, ${userId}, ${playlist.provider}, ${playlist.url}, ${playlist.title}, ${playlist.note}, ${playlist.dugOn}, ${nowSeconds}, ${nowSeconds}
      WHERE (SELECT count(*) FROM digging_playlists WHERE user_id = ${userId}) < ${DIGGING_PLAYLISTS_MAX_COUNT}
      RETURNING id`);
  } catch (error) {
    // 동시에 같은 링크를 등록하면 선검사를 지나도 unique index가 막는다.
    if (isUniqueViolation(error)) return { ok: false, error: DUPLICATE_MESSAGE };
    throw error;
  }
  if (inserted.length === 0) return { ok: false, error: LIMIT_MESSAGE };
  revalidateDigging(userId);
  return { ok: true, playlist };
}

/**
 * 링크·제목·메모·디깅한 날을 고친다. `url`·`dugOn`을 빼면 그대로 둔다.
 * 링크가 바뀌면 provider를 새 링크로 다시 정하고, 같은 학생의 다른 행과 겹치면 중복 안내를 돌려준다.
 * 새 링크가 SoundCloud이고 제목이 비었으면 등록처럼 oEmbed로 제목을 채운다(실패해도 저장).
 * `expectedUpdatedAt`(화면이 읽은 updatedAt, ms)은 필수다. 그 사이 학생·Stann 중 다른 쪽이 고쳤거나 값이 없으면 덮지 않고 충돌로 돌려준다.
 */
export async function updateDiggingPlaylist(
  studentId: string,
  playlistId: string,
  input: { url?: string | null; title?: string | null; note?: string | null; dugOn?: string | null; expectedUpdatedAt: number },
): Promise<DiggingPlaylistMutationResult> {
  if (await isReadOnlyRequest()) return { ok: false, error: STUDENT_VIEW_WRITE_MESSAGE };
  const userId = await requirePlaylistWriter(studentId);
  if (typeof playlistId !== "string" || !playlistId) return { ok: false, error: NOT_FOUND_MESSAGE };
  const nextUrl = input?.url === undefined || input?.url === null ? null : normalizeDiggingPlaylistUrl(input.url);
  if (nextUrl && !nextUrl.ok) return nextUrl;
  const title = parseDiggingPlaylistTitle(input?.title);
  if (!title.ok) return title;
  const note = parseDiggingPlaylistNote(input?.note);
  if (!note.ok) return note;
  // 디깅한 날을 빼면 그대로 둔다.
  const nextDugOn = input?.dugOn ? parseDiggingDate(input.dugOn, toKstDateInputValue()) : null;
  if (nextDugOn && !nextDugOn.ok) return nextDugOn;

  const db = createDb();
  const [current] = await db
    .select(playlistColumns)
    .from(diggingPlaylists)
    .where(and(eq(diggingPlaylists.id, playlistId), eq(diggingPlaylists.userId, userId)))
    .limit(1);
  if (!current) return { ok: false, error: NOT_FOUND_MESSAGE };
  // 화면이 읽은 버전 없이 오는 요청은 비교할 기준이 없어 저장하지 않는다(덮어쓰기 우회 방지).
  const expectedUpdatedAt = parseExpectedUpdatedAt(input?.expectedUpdatedAt);
  if (expectedUpdatedAt === null || current.updatedAt.getTime() !== expectedUpdatedAt) {
    return { ok: false, error: CONFLICT_MESSAGE };
  }

  const urlChanged = nextUrl !== null && nextUrl.url !== current.url;
  const provider = urlChanged ? nextUrl.provider : current.provider;
  const url = urlChanged ? nextUrl.url : current.url;
  if (urlChanged) {
    const [existing] = await db
      .select({ id: diggingPlaylists.id })
      .from(diggingPlaylists)
      .where(and(
        eq(diggingPlaylists.userId, userId),
        eq(diggingPlaylists.url, url),
        ne(diggingPlaylists.id, playlistId),
      ))
      .limit(1);
    if (existing) return { ok: false, error: DUPLICATE_MESSAGE };
  }
  // 링크를 SoundCloud로 바꾸며 제목을 비웠을 때만 외부 제목을 가져온다. Beatport는 요청하지 않는다.
  const resolvedTitle = title.value
    ?? (urlChanged && provider === "soundcloud"
      ? clampDiggingPlaylistTitle(await fetchSoundCloudPlaylistTitle(url))
      : null);

  // 초 단위 저장이라 같은 초에 고쳐도 updated_at이 늘 커지게 해(충돌 비교가 같은 값을 보지 않게) created_at <= updated_at도 지킨다.
  const updatedAt = new Date(Math.max(
    Math.floor(Date.now() / 1000) * 1000,
    current.updatedAt.getTime() + 1000,
    current.createdAt.getTime(),
  ));
  let updated: DiggingPlaylist[];
  try {
    updated = await db
      .update(diggingPlaylists)
      .set({ provider, url, title: resolvedTitle, note: note.value, dugOn: nextDugOn?.value ?? current.dugOn, updatedAt })
      // 읽은 뒤(oEmbed 대기 포함) 다른 쪽이 고쳤으면 updated_at이 달라 0행이 된다.
      .where(and(
        eq(diggingPlaylists.id, playlistId),
        eq(diggingPlaylists.userId, userId),
        eq(diggingPlaylists.updatedAt, current.updatedAt),
      ))
      .returning(playlistColumns);
  } catch (error) {
    // 동시에 같은 링크로 등록·수정하면 선검사를 지나도 unique index가 막는다.
    if (isUniqueViolation(error)) return { ok: false, error: DUPLICATE_MESSAGE };
    throw error;
  }
  // 읽은 뒤 다른 탭에서 지웠거나 고쳤으면 바뀐 행이 없다. 성공으로 보고하지 않는다.
  const [saved] = updated;
  if (!saved) {
    const [stillThere] = await db
      .select({ id: diggingPlaylists.id })
      .from(diggingPlaylists)
      .where(and(eq(diggingPlaylists.id, playlistId), eq(diggingPlaylists.userId, userId)))
      .limit(1);
    return { ok: false, error: stillThere ? CONFLICT_MESSAGE : NOT_FOUND_MESSAGE };
  }
  revalidateDigging(userId);
  return { ok: true, playlist: saved };
}

/**
 * 플레이리스트를 지우고 지운 행을 돌려준다(화면이 잠깐 "되돌리기"를 보여 주고 `restoreDiggingPlaylist`에 다시 넘긴다).
 * 삭제는 바로 일어난다.
 */
export async function deleteDiggingPlaylist(
  studentId: string,
  playlistId: string,
): Promise<{ ok: true; playlist: DiggingPlaylist } | { ok: false; error: string }> {
  if (await isReadOnlyRequest()) return { ok: false, error: STUDENT_VIEW_WRITE_MESSAGE };
  const userId = await requirePlaylistWriter(studentId);
  if (typeof playlistId !== "string" || !playlistId) return { ok: false, error: NOT_FOUND_MESSAGE };
  const db = createDb();
  const [deleted] = await db
    .delete(diggingPlaylists)
    .where(and(eq(diggingPlaylists.id, playlistId), eq(diggingPlaylists.userId, userId)))
    .returning(playlistColumns);
  if (!deleted) return { ok: false, error: NOT_FOUND_MESSAGE };
  revalidateDigging(userId);
  return { ok: true, playlist: deleted };
}

const PLAYLIST_ID_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;

/**
 * 방금 지운 플레이리스트를 같은 id·만든 시각으로 되돌린다. 등록과 같은 검사(링크 정규화·제목·메모·디깅한 날·개수 상한·중복)를 거친다.
 * 학생 본인 또는 관리자만(등록과 같은 권한). 이미 같은 id가 있으면(두 번 누름) 새로 넣지 않고 그 행을 돌려준다.
 */
export async function restoreDiggingPlaylist(
  studentId: string,
  snapshot: DiggingPlaylist,
): Promise<DiggingPlaylistMutationResult> {
  if (await isReadOnlyRequest()) return { ok: false, error: STUDENT_VIEW_WRITE_MESSAGE };
  const userId = await requirePlaylistWriter(studentId);
  if (!snapshot || typeof snapshot.id !== "string" || !PLAYLIST_ID_PATTERN.test(snapshot.id)) {
    return { ok: false, error: NOT_FOUND_MESSAGE };
  }
  const normalized = normalizeDiggingPlaylistUrl(snapshot.url);
  if (!normalized.ok) return normalized;
  const today = toKstDateInputValue();
  const dugOn = parseDiggingDate(snapshot.dugOn || today, today);
  if (!dugOn.ok) return dugOn;
  const title = parseDiggingPlaylistTitle(snapshot.title);
  if (!title.ok) return title;
  const note = parseDiggingPlaylistNote(snapshot.note);
  if (!note.ok) return note;

  const db = createDb();
  const [same] = await db
    .select({ ...playlistColumns, userId: diggingPlaylists.userId })
    .from(diggingPlaylists)
    .where(eq(diggingPlaylists.id, snapshot.id))
    .limit(1);
  if (same) {
    if (same.userId !== userId) return { ok: false, error: NOT_FOUND_MESSAGE };
    const { id, provider, url, title, note, dugOn, createdAt, updatedAt } = same;
    return { ok: true, playlist: { id, provider, url, title, note, dugOn, createdAt, updatedAt } };
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  const toSeconds = (value: unknown) => {
    const time = new Date(value as string | number | Date).getTime();
    return Number.isFinite(time) ? Math.min(Math.floor(time / 1000), nowSeconds) : nowSeconds;
  };
  const createdSeconds = toSeconds(snapshot.createdAt);
  const updatedSeconds = Math.max(createdSeconds, toSeconds(snapshot.updatedAt));
  const playlist: DiggingPlaylist = {
    id: snapshot.id,
    provider: normalized.provider,
    url: normalized.url,
    title: title.value,
    note: note.value,
    dugOn: dugOn.value,
    createdAt: new Date(createdSeconds * 1000),
    updatedAt: new Date(updatedSeconds * 1000),
  };
  let inserted: { id: string }[];
  try {
    inserted = await db.all<{ id: string }>(sql`
      INSERT INTO digging_playlists (id, user_id, provider, url, title, note, dug_on, created_at, updated_at)
      SELECT ${playlist.id}, ${userId}, ${playlist.provider}, ${playlist.url}, ${playlist.title}, ${playlist.note}, ${playlist.dugOn}, ${createdSeconds}, ${updatedSeconds}
      WHERE (SELECT count(*) FROM digging_playlists WHERE user_id = ${userId}) < ${DIGGING_PLAYLISTS_MAX_COUNT}
      RETURNING id`);
  } catch (error) {
    // 그 사이 같은 링크를 다시 등록했으면 되돌리지 않는다.
    if (isUniqueViolation(error)) return { ok: false, error: DUPLICATE_MESSAGE };
    throw error;
  }
  if (inserted.length === 0) return { ok: false, error: LIMIT_MESSAGE };
  revalidateDigging(userId);
  return { ok: true, playlist };
}

/** 쓰기 대상은 활성 학생이어야 하고, 요청자는 그 학생 본인 또는 관리자여야 한다. 반환값이 모든 쓰기의 user_id다. */
async function requirePlaylistWriter(studentId: string): Promise<string> {
  const session = await requireAuth();
  if (typeof studentId !== "string" || !studentId) throw new Error("Student not found");
  const student = await requireStudentOwnerOrAdmin(session, studentId);
  return student.id;
}

function parseExpectedUpdatedAt(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function revalidateDigging(studentId: string): void {
  revalidatePath("/dashboard/student/digging");
  revalidatePath("/dashboard/student");
  revalidatePath(`/dashboard/admin/students/${studentId}`);
}
