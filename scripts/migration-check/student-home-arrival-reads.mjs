import { applyMigration, applyMigrations, createMemoryDatabase } from "./runtime.mjs";
import { assertRowsEqual, assert } from "./assertions.mjs";

export const studentHomeArrivalReadsMigrationFile = "0047_student_home_arrival_reads.sql";
const previousMigrationFile = "0046_digging_day_acks.sql";

/**
 * 0046 → 0047: 학생 홈 "오늘 할 것"의 도착한 것 확인 표 student_home_arrival_reads(학생·종류·항목 복합 기본키, 확인 시각)만 새로 만든다.
 * 기존 table·trigger·row는 그대로이고, 같은 항목은 한 줄(다시 확인하면 시각만 바뀜), 종류는 셋만, 외래키는 계정 삭제와 함께 지운다(cascade).
 */
export async function validateStudentHomeArrivalReadsUpgrade(migrationFiles) {
  const migrationIndex = migrationFiles.indexOf(studentHomeArrivalReadsMigrationFile);
  assert(
    migrationIndex > 0 && migrationFiles[migrationIndex - 1] === previousMigrationFile,
    "0046 → 0047 student home arrival reads migration 순서를 찾지 못했습니다.",
  );
  const database = await createMemoryDatabase();
  try {
    applyMigrations(database, migrationFiles.slice(0, migrationIndex));
    database.exec(`
      INSERT INTO profiles (id, email, display_name, role) VALUES
        ('ha-admin', 'ha-admin@example.com', 'Admin', 'admin'),
        ('ha-student-1', 'ha-student-1@example.com', 'One', 'student'),
        ('ha-student-2', 'ha-student-2@example.com', 'Two', 'student');
      INSERT INTO digging_day_acks (student_id, dug_on, acked_at) VALUES ('ha-student-1', '2026-12-01', 1800000000);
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

    applyMigration(database, studentHomeArrivalReadsMigrationFile);

    assertRowsEqual(
      "0047 upgrade 기존 table·index·trigger 보존",
      readSchema().filter((entry) => entry.tbl_name !== "student_home_arrival_reads"),
      existingSchema,
    );
    for (const [tableName, rows] of existingRows) {
      assertRowsEqual(`0047 upgrade 기존 ${tableName} row 보존`, readRows(tableName), rows);
    }
    assertRowsEqual(
      "0047 student_home_arrival_reads columns",
      database.all(`
        SELECT name, lower(type) AS type, "notnull" AS not_null, pk
        FROM pragma_table_info('student_home_arrival_reads') ORDER BY cid;
      `),
      [
        { name: "student_id", type: "text", not_null: 1, pk: 1 },
        { name: "kind", type: "text", not_null: 1, pk: 2 },
        { name: "item_id", type: "text", not_null: 1, pk: 3 },
        { name: "seen_at", type: "integer", not_null: 1, pk: 0 },
      ],
    );
    assertRowsEqual(
      "0047 student_home_arrival_reads 외래키는 계정 삭제와 함께 지운다",
      database.all(`
        SELECT "table" AS target, "from" AS column_name, on_delete
        FROM pragma_foreign_key_list('student_home_arrival_reads') ORDER BY "from";
      `),
      [{ target: "profiles", column_name: "student_id", on_delete: "CASCADE" }],
    );

    // 같은 학생·종류·항목은 한 줄이고 다시 확인하면 시각만 바뀐다. 다른 종류의 같은 id는 따로 남는다.
    database.exec(`
      INSERT INTO student_home_arrival_reads (student_id, kind, item_id, seen_at) VALUES
        ('ha-student-1', 'assignmentFeedback', 'a-1', 1800000000),
        ('ha-student-1', 'qnaAnswer', 'a-1', 1800000050),
        ('ha-student-2', 'diggingFeedback', '2026-12-02', 1800000100);
      INSERT INTO student_home_arrival_reads (student_id, kind, item_id, seen_at) VALUES ('ha-student-1', 'assignmentFeedback', 'a-1', 1800009999)
        ON CONFLICT (student_id, kind, item_id) DO UPDATE SET seen_at = excluded.seen_at;
    `);
    assertRowsEqual(
      "0047 같은 학생·종류·항목은 마지막 확인 시각 한 줄",
      database.all("SELECT kind, seen_at FROM student_home_arrival_reads WHERE student_id = 'ha-student-1' AND item_id = 'a-1' ORDER BY kind;"),
      [{ kind: "assignmentFeedback", seen_at: 1800009999 }, { kind: "qnaAnswer", seen_at: 1800000050 }],
    );
    for (const [label, values] of [
      ["모르는 종류", "('ha-student-1', 'post', 'p-1')"],
      ["빈 항목 id", "('ha-student-1', 'qnaAnswer', '')"],
      ["200자 넘는 항목 id", `('ha-student-1', 'qnaAnswer', '${"x".repeat(201)}')`],
    ]) {
      let rejected = false;
      try {
        database.exec(`INSERT INTO student_home_arrival_reads (student_id, kind, item_id) VALUES ${values};`);
      } catch {
        rejected = true;
      }
      assert(rejected, `0047 student_home_arrival_reads는 ${label}를 받지 않아야 합니다.`);
    }
    database.exec("INSERT INTO student_home_arrival_reads (student_id, kind, item_id) VALUES ('ha-student-2', 'qnaAnswer', 'q-1');");
    assert(
      Number(database.all("SELECT seen_at FROM student_home_arrival_reads WHERE item_id = 'q-1';")[0]?.seen_at) > 0,
      "0047 seen_at 기본값은 지금(초)이어야 합니다.",
    );
    // 계정 삭제(cascade) 경로는 위 외래키 목록으로 확인한다. profiles 삭제는 문서 기록 trigger가 막으므로 실제 삭제는 앱 경로 테스트가 맡는다.
    assertRowsEqual("0047 populated upgrade FK 무결성", database.all("PRAGMA foreign_key_check;"), []);
    assertRowsEqual("0047 populated upgrade SQLite 무결성", database.all("PRAGMA integrity_check;"), [{ integrity_check: "ok" }]);
  } finally {
    database.close();
  }
}
