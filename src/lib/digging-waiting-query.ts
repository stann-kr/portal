/**
 * 피드백을 기다리는 디깅한 날(업무함 "디깅" 줄·칩과 사이드바 배지, 캔버스 Simplify1216 ②).
 * 디깅한 날은 관리자 디깅 화면과 같다: 트랙을 넣은 날(created_at의 KST 날짜)과 플레이리스트의 dug_on.
 * 그날 피드백이 없고 수강 중인 학생의 날만 센다. 피드백만 남은 날은 이미 처리한 날이라 넣지 않는다.
 */
import { sql } from "drizzle-orm";
import type { DrizzleDb } from "@/db/client";
import type { DiggingWaitingDay } from "@/lib/admin-work-inbox";
import { activeStudentSql } from "@/lib/student-status";

/** 업무함이 한 번에 읽는 최대 줄 수(오래 기다린 날부터). 개수는 따로 전부 센다. */
export const DIGGING_WAITING_LIMIT = 200;

// 별칭을 쓴 직접 SQL이다(drizzle sql`` 열 이름은 별칭 없이 그려져 상관 subquery에서 다른 표를 가리킬 수 있다).
const WAITING_DAYS_SQL = `
  WITH days AS (
    SELECT t.user_id AS student_id, strftime('%Y-%m-%d', t.created_at, 'unixepoch', '+9 hours') AS dug_on, 1 AS tracks, 0 AS playlists
    FROM digging_tracks AS t
    WHERE t.created_at IS NOT NULL
    UNION ALL
    SELECT p.user_id, p.dug_on, 0, 1
    FROM digging_playlists AS p
  ),
  grouped AS (
    SELECT d.student_id, d.dug_on, sum(d.tracks) AS track_count, sum(d.playlists) AS playlist_count
    FROM days AS d
    GROUP BY d.student_id, d.dug_on
  )
  SELECT g.student_id, g.dug_on, g.track_count, g.playlist_count
  FROM grouped AS g
  JOIN profiles AS sp ON sp.id = g.student_id AND ${activeStudentSql("sp")}
  WHERE NOT EXISTS (
    SELECT 1 FROM digging_feedbacks AS fb WHERE fb.student_id = g.student_id AND fb.dug_on = g.dug_on
  )`;

type WaitingRow = { student_id: string; dug_on: string; track_count: number; playlist_count: number };

/** 피드백 전 디깅한 날(오래된 날 먼저). */
export async function queryDiggingDaysAwaitingFeedback(db: DrizzleDb, limit = DIGGING_WAITING_LIMIT): Promise<DiggingWaitingDay[]> {
  const rows = await db.all<WaitingRow>(sql.raw(`${WAITING_DAYS_SQL} ORDER BY g.dug_on, g.student_id LIMIT ${Math.max(1, Math.floor(limit))}`));
  return rows.map((row) => ({
    studentId: row.student_id,
    dugOn: row.dug_on,
    trackCount: Number(row.track_count),
    playlistCount: Number(row.playlist_count),
  }));
}

/** 피드백 전 디깅한 날 수. */
export async function countDiggingDaysAwaitingFeedback(db: DrizzleDb): Promise<number> {
  const [row] = await db.all<{ value: number }>(sql.raw(`SELECT count(*) AS value FROM (${WAITING_DAYS_SQL})`));
  return Number(row?.value ?? 0);
}
