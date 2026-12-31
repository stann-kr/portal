"use server";

import { resolveGuideViewerAccess } from "@/lib/guide-access";
import { desc, eq } from "drizzle-orm";
import { createDb, createDbContext } from "@/db/client";
import { guidePracticeMissions as missions, guidePracticeResults as results } from "@/db/schema";
import { requirePortalAuth, requireStudentOwnerOrAdmin } from "@/lib/auth-guard";
import { executeDocumentStatementsAtomically, type DocumentAtomicStatement } from "@/lib/document-lifecycle-atomic";
import { isPracticeMission, isPracticeResult, RECENT_LIMIT, type GuidePractice } from "@/lib/guide-practice";
import { isReadOnlyRequest } from "@/lib/request-write-gate";

async function guideClosed(id: string) {
  return (await resolveGuideViewerAccess(createDbContext(), { id, isAdmin: false })).kind === "closed";
}

export async function getGuidePractice(profileId: string): Promise<GuidePractice> {
  const session = await requirePortalAuth();
  if (session.membership) {
    if (session.user.id !== profileId || await guideClosed(profileId)) throw new Error("Unauthorized");
  } else {
    await requireStudentOwnerOrAdmin(session, profileId);
  }
  const db = createDb();
  const [attempts, completed] = await Promise.all([
    db.select({
      id: results.id, toolId: results.toolId, level: results.level, passed: results.passed,
      seconds: results.seconds, detail: results.detail, at: results.finishedAt,
    }).from(results).where(eq(results.profileId, profileId)).orderBy(desc(results.finishedAt), desc(results.id)),
    db.select({ toolId: missions.toolId, missionId: missions.missionId, at: missions.doneAt })
      .from(missions).where(eq(missions.profileId, profileId)),
  ]);
  return { results: attempts, missions: completed };
}

function validTime(at: number) {
  return Number.isSafeInteger(at) && at > 0 && at <= Date.now() + 300_000;
}

/** 오래 열린 탭에서 계정이 바뀌어도 이전 사용자의 대기분을 새 계정에 쓰지 않는다. */
export async function saveGuidePractice(actorId: string, batch: GuidePractice): Promise<boolean> {
  if (await isReadOnlyRequest()) return false;
  const { user, membership, studentView } = await requirePortalAuth();
  if (studentView || user.role !== "student" || user.id !== actorId) return false;
  if (membership && await guideClosed(actorId)) return false;
  if (!Array.isArray(batch?.results) || batch.results.length > 256 || !batch.results.every((row) => isPracticeResult(row) && validTime(row.at))
    || !Array.isArray(batch.missions) || batch.missions.length > 100
    || !batch.missions.every((row) => isPracticeMission(row) && (row.at === 0 || validTime(row.at)))) return false;

  const statements: DocumentAtomicStatement[] = [];
  if (batch.missions.length) {
    statements.push({
      query: `INSERT OR IGNORE INTO guide_practice_missions (profile_id, tool_id, mission_id, done_at)
        SELECT ?, value ->> '$.toolId', value ->> '$.missionId', value ->> '$.at' FROM json_each(?)`,
      params: [user.id, JSON.stringify(batch.missions.map(({ toolId, missionId, at }) => ({ toolId, missionId, at })))],
    });
  }
  if (batch.results.length) {
    statements.push({
      query: `INSERT OR IGNORE INTO guide_practice_results (profile_id, id, tool_id, level, passed, seconds, detail, finished_at)
        SELECT ?, value ->> '$.id', value ->> '$.toolId', value ->> '$.level', value ->> '$.passed',
          value ->> '$.seconds', value -> '$.detail', value ->> '$.at' FROM json_each(?)`,
      params: [user.id, JSON.stringify(batch.results.map(({ id, toolId, level, passed, seconds, detail, at }) =>
        ({ id, toolId, level, passed, seconds, detail, at })))],
    }, {
      // 통과한 판 중 가장 빠른 기록. 동률이면 최근 판을 남긴다.
      query: `DELETE FROM guide_practice_results WHERE id IN (
        SELECT id FROM (
          SELECT id, passed,
            row_number() OVER (PARTITION BY tool_id, level ORDER BY finished_at DESC, id DESC) AS recent,
            row_number() OVER (PARTITION BY tool_id, level ORDER BY passed DESC, seconds, finished_at DESC, id DESC) AS best
          FROM guide_practice_results WHERE profile_id = ?
        ) WHERE recent > ? AND (passed = 0 OR best > 1)
      )`,
      params: [user.id, RECENT_LIMIT],
    });
  }
  if (statements.length) await executeDocumentStatementsAtomically(createDbContext(), statements);
  return true;
}
