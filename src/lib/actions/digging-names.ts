"use server";

import { isReadOnlyRequest } from "@/lib/request-write-gate";
import { STUDENT_VIEW_WRITE_MESSAGE } from "@/lib/student-view";
import { and, desc, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { createDb } from "@/db/client";
import { diggingNames } from "@/db/schema";
import { requireAuth, requireStudentOwnerOrAdmin } from "@/lib/auth-guard";
import { isUniqueViolation } from "@/lib/db-errors";
import { DIGGING_NAMES_MAX_COUNT, parseDiggingName, type DiggingNameInput } from "@/lib/digging-names";

export type DiggingName = Omit<typeof diggingNames.$inferSelect, "userId" | "nameKey">;
export type NameResult = { ok: true; item: DiggingName } | { ok: false; error: string };

const duplicate = { ok: false, error: "같은 종류에 이미 등록한 이름입니다." } as const;
const conflict = { ok: false, error: "다른 곳에서 먼저 고쳤거나 삭제한 항목입니다. 새로고침해 확인해 주세요." } as const;

async function owner(studentId: string) {
  const session = await requireAuth();
  if (!studentId || typeof studentId !== "string") throw new Error("Student not found");
  return (await requireStudentOwnerOrAdmin(session, studentId)).id;
}

function saved(studentId: string, item: DiggingName): NameResult {
  revalidatePath("/dashboard/student/digging");
  revalidatePath("/dashboard/student");
  revalidatePath("/dashboard/admin");
  revalidatePath("/dashboard/admin/digging");
  revalidatePath(`/dashboard/admin/students/${studentId}`);
  return { ok: true, item };
}

const columns = {
  id: diggingNames.id, kind: diggingNames.kind, name: diggingNames.name, url: diggingNames.url,
  note: diggingNames.note, dugOn: diggingNames.dugOn, createdAt: diggingNames.createdAt, updatedAt: diggingNames.updatedAt,
};

export async function getDiggingNames(studentId: string): Promise<DiggingName[]> {
  const userId = await owner(studentId);
  return createDb().select(columns).from(diggingNames).where(eq(diggingNames.userId, userId))
    .orderBy(desc(diggingNames.dugOn), desc(diggingNames.createdAt), desc(diggingNames.id));
}

async function insert(userId: string, input: DiggingNameInput, snapshot?: DiggingName): Promise<NameResult> {
  if (await isReadOnlyRequest()) return { ok: false, error: STUDENT_VIEW_WRITE_MESSAGE };
  const parsed = parseDiggingName(input);
  if (!parsed.ok) return parsed;
  const { kind, name, url, note, dugOn } = parsed.value;
  const id = snapshot?.id ?? crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const created = snapshot ? Math.min(now, Math.floor(snapshot.createdAt.getTime() / 1000)) : now;
  if (!Number.isFinite(created) || created < 0) return conflict;
  try {
    const rows = await createDb().all(sql`
      INSERT INTO digging_names (id, user_id, kind, name, name_key, url, note, dug_on, created_at, updated_at)
      SELECT ${id}, ${userId}, ${kind}, ${name}, ${name.toLowerCase()}, ${url}, ${note}, ${dugOn}, ${created}, ${now}
      WHERE (SELECT count(*) FROM digging_names WHERE user_id = ${userId}) < ${DIGGING_NAMES_MAX_COUNT}
      RETURNING id`);
    if (!rows.length) return { ok: false, error: `아티스트와 레이블은 합쳐서 최대 ${DIGGING_NAMES_MAX_COUNT}개까지 등록할 수 있습니다.` };
  } catch (error) {
    if (isUniqueViolation(error)) return duplicate;
    throw error;
  }
  return saved(userId, { id, ...parsed.value, createdAt: new Date(created * 1000), updatedAt: new Date(now * 1000) });
}

export async function createDiggingName(studentId: string, input: DiggingNameInput) {
  return insert(await owner(studentId), input);
}

export async function restoreDiggingName(studentId: string, snapshot: DiggingName) {
  if (await isReadOnlyRequest()) return { ok: false as const, error: STUDENT_VIEW_WRITE_MESSAGE };
  const userId = await owner(studentId);
  if (typeof snapshot?.id !== "string" || !/^[\w-]{1,100}$/u.test(snapshot.id) || !(snapshot.createdAt instanceof Date)) return conflict;
  return insert(userId, snapshot, snapshot);
}

function matches(userId: string, id: string, version: number) {
  return and(eq(diggingNames.userId, userId), eq(diggingNames.id, id), eq(diggingNames.updatedAt, new Date(version)));
}

function validVersion(version: number) {
  return Number.isSafeInteger(version) && version % 1000 === 0 && version >= 0 && version < 8640000000000000;
}

export async function updateDiggingName(studentId: string, id: string, input: DiggingNameInput & { expectedUpdatedAt: number }): Promise<NameResult> {
  if (await isReadOnlyRequest()) return { ok: false, error: STUDENT_VIEW_WRITE_MESSAGE };
  const userId = await owner(studentId);
  if (typeof id !== "string" || !validVersion(input?.expectedUpdatedAt)) return conflict;
  const parsed = parseDiggingName(input);
  if (!parsed.ok) return parsed;
  const updatedAt = new Date(Math.max(Date.now(), input.expectedUpdatedAt + 1000));
  try {
    const [item] = await createDb().update(diggingNames)
      .set({ ...parsed.value, nameKey: parsed.value.name.toLowerCase(), updatedAt })
      .where(matches(userId, id, input.expectedUpdatedAt)).returning(columns);
    return item ? saved(userId, item) : conflict;
  } catch (error) {
    if (isUniqueViolation(error)) return duplicate;
    throw error;
  }
}

export async function deleteDiggingName(studentId: string, id: string, expectedUpdatedAt: number): Promise<NameResult> {
  if (await isReadOnlyRequest()) return { ok: false, error: STUDENT_VIEW_WRITE_MESSAGE };
  const userId = await owner(studentId);
  if (typeof id !== "string" || !validVersion(expectedUpdatedAt)) return conflict;
  const [item] = await createDb().delete(diggingNames).where(matches(userId, id, expectedUpdatedAt)).returning(columns);
  return item ? saved(userId, item) : conflict;
}
