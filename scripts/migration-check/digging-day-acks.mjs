import { applyMigration, applyMigrations, createMemoryDatabase } from "./runtime.mjs";
import { assertRowsEqual, assert } from "./assertions.mjs";

export const diggingDayAcksMigrationFile = "0046_digging_day_acks.sql";
const previousMigrationFile = "0045_community_mentions.sql";

/**
 * 0045 → 0046: 디깅한 날 확인 표 digging_day_acks(학생·날짜 복합 기본키, 확인 시각)만 새로 만든다.
 * 기존 table·trigger·row는 그대로이고, 같은 날은 한 줄(다시 확인하면 시각만 바뀜), 외래키는 계정 삭제와 함께 지운다(cascade).
 */
export async function validateDiggingDayAcksUpgrade(migrationFiles) {
  const migrationIndex = migrationFiles.indexOf(diggingDayAcksMigrationFile);
  assert(
    migrationIndex > 0 && migrationFiles[migrationIndex - 1] === previousMigrationFile,
    "0045 → 0046 digging day acks migration 순서를 찾지 못했습니다.",
  );
  const database = await createMemoryDatabase();
  try {
    applyMigrations(database, migrationFiles.slice(0, migrationIndex));
    database.exec(`
      INSERT INTO profiles (id, email, display_name, role) VALUES
        ('da-admin', 'da-admin@example.com', 'Admin', 'admin'),
        ('da-student-1', 'da-student-1@example.com', 'One', 'student'),
        ('da-student-2', 'da-student-2@example.com', 'Two', 'student');
      INSERT INTO digging_playlists (id, user_id, provider, url, dug_on) VALUES
        ('da-playlist', 'da-student-1', 'beatport', 'https://www.beatport.com/playlists/share/1', '2026-12-01');
    `);
    const readSchema = () => database.all(`
      SELECT type, name, tbl_name, sql FROM sqlite_master
      WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name
    `);
    const readRows = (tableName) => database
      .all(`SELECT * FROM "${tableName.replaceAll('"', '""')}";`)
      .sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)));
    const existingSchema = readSchema();
    const existingRows = new Map(existingSchema
      .filter((entry) => entry.type === "table")
      .map((entry) => [entry.name, readRows(entry.name)]));

    applyMigration(database, diggingDayAcksMigrationFile);

    assertRowsEqual(
      "0046 upgrade 기존 table·index·trigger 보존",
      readSchema().filter((entry) => entry.tbl_name !== "digging_day_acks"),
      existingSchema,
    );
    for (const [tableName, rows] of existingRows) {
      assertRowsEqual(`0046 upgrade 기존 ${tableName} row 보존`, readRows(tableName), rows);
    }
    assertRowsEqual(
      "0046 digging_day_acks columns",
      database.all(`
        SELECT name, lower(type) AS type, "notnull" AS not_null, pk
        FROM pragma_table_info('digging_day_acks') ORDER BY cid;
      `),
      [
        { name: "student_id", type: "text", not_null: 1, pk: 1 },
        { name: "dug_on", type: "text", not_null: 1, pk: 2 },
        { name: "acked_at", type: "integer", not_null: 1, pk: 0 },
      ],
    );
    assertRowsEqual(
      "0046 digging_day_acks 외래키는 계정 삭제와 함께 지운다",
      database.all(`
        SELECT "table" AS target, "from" AS column_name, on_delete
        FROM pragma_foreign_key_list('digging_day_acks') ORDER BY "from";
      `),
      [{ target: "profiles", column_name: "student_id", on_delete: "CASCADE" }],
    );

    // 같은 학생·날짜는 한 줄이고 다시 확인하면 시각만 바뀐다. 날짜는 YYYY-MM-DD 10자만 받는다.
    database.exec(`
      INSERT INTO digging_day_acks (student_id, dug_on, acked_at) VALUES
        ('da-student-1', '2026-12-01', 1800000000),
        ('da-student-2', '2026-12-02', 1800000100);
      INSERT INTO digging_day_acks (student_id, dug_on, acked_at) VALUES ('da-student-1', '2026-12-01', 1800009999)
        ON CONFLICT (student_id, dug_on) DO UPDATE SET acked_at = excluded.acked_at;
    `);
    assertRowsEqual(
      "0046 같은 학생·날짜는 마지막 확인 시각 한 줄",
      database.all("SELECT acked_at FROM digging_day_acks WHERE student_id = 'da-student-1' AND dug_on = '2026-12-01';"),
      [{ acked_at: 1800009999 }],
    );
    let rejected = false;
    try {
      database.exec("INSERT INTO digging_day_acks (student_id, dug_on) VALUES ('da-student-1', '2026-12');");
    } catch {
      rejected = true;
    }
    assert(rejected, "0046 digging_day_acks는 10자가 아닌 날짜를 받지 않아야 합니다.");
    database.exec("INSERT INTO digging_day_acks (student_id, dug_on) VALUES ('da-student-2', '2026-12-03');");
    assert(
      Number(database.all("SELECT acked_at FROM digging_day_acks WHERE dug_on = '2026-12-03';")[0]?.acked_at) > 0,
      "0046 acked_at 기본값은 지금(초)이어야 합니다.",
    );
    // 계정 삭제(cascade) 경로는 위 외래키 목록으로 확인한다. profiles 삭제는 문서 기록 trigger가 막으므로 실제 삭제는 앱 경로 테스트가 맡는다.
    assertRowsEqual("0046 populated upgrade FK 무결성", database.all("PRAGMA foreign_key_check;"), []);
    assertRowsEqual("0046 populated upgrade SQLite 무결성", database.all("PRAGMA integrity_check;"), [{ integrity_check: "ok" }]);
  } finally {
    database.close();
  }
}
