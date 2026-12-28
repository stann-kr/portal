/**
 * 피드백을 기다리는 디깅한 날(업무함 "디깅" 줄·칩과 사이드바 배지, 캔버스 Simplify1216 ②).
 * 디깅한 날은 관리자 디깅 화면과 같다: 트랙을 넣은 날(created_at의 KST 날짜)과 플레이리스트·아티스트·레이블의 dug_on.
 * 그날 피드백이 없고 수강 중인 학생의 날만 센다. 피드백만 남은 날은 이미 처리한 날이라 넣지 않는다.
 * Stann이 "확인"한 날(digging_day_acks)도 뺀다. 다만 확인한 뒤 그날 트랙·플레이리스트·아티스트·레이블이 새로 생기거나 바뀌면
 * (그날 가장 늦은 created_at·updated_at이 acked_at보다 늦으면) 다시 넣는다.
 */
import { sql } from "drizzle-orm";
import type { DrizzleDb } from "@/db/client";
import type { DiggingWaitingDay } from "@/lib/admin-work-inbox";
import { activeStudentSql } from "@/lib/student-status";

/** 업무함이 한 번에 읽는 최대 줄 수(오래 기다린 날부터). 개수는 따로 전부 센다. */
export const DIGGING_WAITING_LIMIT = 200;

/** "모두 확인" 한 번에 표시하고, 그 되돌리기가 한 번에 취소하는 최대 날 수. 두 쪽이 같아야 방금 한 확인을 전부 되돌린다. */
export const DIGGING_ACK_BATCH_LIMIT = 5_000;

/**
 * 그날 디깅의 마지막 활동 시각(초). 트랙은 넣은 시각, 플레이리스트·아티스트·레이블은 넣은·고친 시각 중 늦은 것이다
 * (플레이리스트의 날짜를 이 날로 옮겨도 updated_at이 바뀐다).
 */
export const DIGGING_DAY_ACTIVITY_SQL = `
  SELECT t.user_id AS student_id, strftime('%Y-%m-%d', t.created_at, 'unixepoch', '+9 hours') AS dug_on, 1 AS tracks, 0 AS playlists, 0 AS names,
    t.created_at AS active_at
  FROM digging_tracks AS t
  WHERE t.created_at IS NOT NULL
  UNION ALL
  SELECT p.user_id, p.dug_on, 0, 1, 0, max(p.created_at, p.updated_at)
  FROM digging_playlists AS p
  UNION ALL
  SELECT n.user_id, n.dug_on, 0, 0, 1, max(n.created_at, n.updated_at)
  FROM digging_names AS n`;

/** 확인이 아직 유효한지(확인한 뒤 그날 새 활동이 없다). `ack`·`g`(active_at 묶음) 별칭을 쓴다. */
export const DIGGING_ACK_CURRENT_SQL = "(ack.acked_at IS NOT NULL AND (g.active_at IS NULL OR ack.acked_at >= g.active_at))";

// 별칭을 쓴 직접 SQL이다(drizzle sql`` 열 이름은 별칭 없이 그려져 상관 subquery에서 다른 표를 가리킬 수 있다).
const WAITING_DAYS_SQL = `
  WITH days AS (${DIGGING_DAY_ACTIVITY_SQL}
  ),
  grouped AS (
    SELECT d.student_id, d.dug_on, sum(d.tracks) AS track_count, sum(d.playlists) AS playlist_count, sum(d.names) AS name_count, max(d.active_at) AS active_at
    FROM days AS d
    GROUP BY d.student_id, d.dug_on
  )
  SELECT g.student_id, g.dug_on, g.track_count, g.playlist_count, g.name_count
  FROM grouped AS g
  JOIN profiles AS sp ON sp.id = g.student_id AND ${activeStudentSql("sp")}
  LEFT JOIN digging_day_acks AS ack ON ack.student_id = g.student_id AND ack.dug_on = g.dug_on
  WHERE NOT EXISTS (
    SELECT 1 FROM digging_feedbacks AS fb WHERE fb.student_id = g.student_id AND fb.dug_on = g.dug_on
  )
  AND NOT ${DIGGING_ACK_CURRENT_SQL}`;

type WaitingRow = { student_id: string; dug_on: string; track_count: number; playlist_count: number; name_count: number };

/** 피드백·확인 전 디깅한 날(오래된 날 먼저). */
export async function queryDiggingDaysAwaitingFeedback(db: DrizzleDb, limit = DIGGING_WAITING_LIMIT): Promise<DiggingWaitingDay[]> {
  const rows = await db.all<WaitingRow>(sql.raw(`${WAITING_DAYS_SQL} ORDER BY g.dug_on, g.student_id LIMIT ${Math.max(1, Math.floor(limit))}`));
  return rows.map((row) => ({
    studentId: row.student_id,
    dugOn: row.dug_on,
    trackCount: Number(row.track_count),
    playlistCount: Number(row.playlist_count),
    nameCount: Number(row.name_count),
  }));
}

/** 피드백·확인 전 디깅한 날 수. */
export async function countDiggingDaysAwaitingFeedback(db: DrizzleDb): Promise<number> {
  const [row] = await db.all<{ value: number }>(sql.raw(`SELECT count(*) AS value FROM (${WAITING_DAYS_SQL})`));
  return Number(row?.value ?? 0);
}

/**
 * 지금 피드백·확인을 기다리는 날을 모두 확인함으로 표시하고 표시한 날을 돌려준다(업무함 디깅 "모두 확인").
 * 오래된 확인(그 뒤 새 활동이 있는 날)은 acked_at을 지금으로 바꾼다.
 * 되돌리기가 한 번에 취소할 수 있는 만큼(DIGGING_ACK_BATCH_LIMIT)만 오래된 날부터 표시한다. 남은 날은 목록에 그대로 보인다.
 */
export async function ackAllWaitingDiggingDays(db: DrizzleDb, ackedAtSeconds: number): Promise<{ studentId: string; dugOn: string }[]> {
  const at = Math.floor(ackedAtSeconds);
  const rows = await db.all<{ student_id: string; dug_on: string }>(sql.raw(`
    INSERT INTO digging_day_acks (student_id, dug_on, acked_at)
    SELECT w.student_id, w.dug_on, ${at} FROM (${WAITING_DAYS_SQL} ORDER BY g.dug_on, g.student_id LIMIT ${DIGGING_ACK_BATCH_LIMIT}) AS w WHERE true
    ON CONFLICT (student_id, dug_on) DO UPDATE SET acked_at = excluded.acked_at
    RETURNING student_id, dug_on`));
  return rows.map((row) => ({ studentId: row.student_id, dugOn: row.dug_on }));
}
