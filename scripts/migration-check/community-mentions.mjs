import { applyMigration, applyMigrations, createMemoryDatabase } from "./runtime.mjs";
import { assertRowsEqual, assert, assertSqlFails } from "./assertions.mjs";

export const communityMentionsMigrationFile = "0045_community_mentions.sql";
const previousMigrationFile = "0044_note_views.sql";

/**
 * 0044 → 0045: 커뮤니티 멘션 표 community_mentions를 새로 만들고, push_muted_categories를 다시 만들어 종류 CHECK에 'mention'을 더한다.
 * 기존 table·trigger·row(끈 알림 종류 포함)는 그대로이고, 글 본문·댓글마다 사람당 한 줄(부분 unique 두 개), 나 자신 금지,
 * 글·댓글·계정 삭제와 함께 지워지는지(cascade) 확인한다.
 */
export async function validateCommunityMentionsUpgrade(migrationFiles) {
  const migrationIndex = migrationFiles.indexOf(communityMentionsMigrationFile);
  assert(
    migrationIndex > 0 && migrationFiles[migrationIndex - 1] === previousMigrationFile,
    "0044 → 0045 community mentions migration 순서를 찾지 못했습니다.",
  );
  const database = await createMemoryDatabase();
  try {
    applyMigrations(database, migrationFiles.slice(0, migrationIndex));
    database.exec(`
      INSERT INTO profiles (id, email, display_name, role) VALUES
        ('cm-admin', 'cm-admin@example.com', 'Stann', 'admin'),
        ('cm-student-1', 'cm-1@example.com', 'One', 'student'),
        ('cm-student-2', 'cm-2@example.com', 'Two', 'student');
      INSERT INTO posts (id, author_id, category, title, content_html, board_type) VALUES
        ('cm-post', 'cm-student-1', 'general', '글', '<p>본문</p>', 'GENERAL');
      INSERT INTO comments (id, post_id, author_id, content_html) VALUES
        ('cm-comment', 'cm-post', 'cm-student-2', '<p>댓글</p>');
      INSERT INTO push_muted_categories (profile_id, category) VALUES
        ('cm-student-1', 'community_post'), ('cm-student-2', 'community_comment');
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

    applyMigration(database, communityMentionsMigrationFile);

    const changedTables = new Set(["community_mentions", "push_muted_categories"]);
    assertRowsEqual(
      "0045 upgrade 기존 table·index·trigger 보존",
      readSchema().filter((entry) => !changedTables.has(entry.tbl_name)),
      existingSchema.filter((entry) => !changedTables.has(entry.tbl_name)),
    );
    for (const [tableName, rows] of existingRows) {
      assertRowsEqual(`0045 upgrade 기존 ${tableName} row 보존`, readRows(tableName), rows);
    }
    assertRowsEqual(
      "0045 push_muted_categories 계정 FK는 cascade",
      database.all("SELECT \"table\", \"from\", \"to\", on_delete FROM pragma_foreign_key_list('push_muted_categories');"),
      [{ table: "profiles", from: "profile_id", to: "id", on_delete: "CASCADE" }],
    );
    database.exec("INSERT INTO push_muted_categories (profile_id, category) VALUES ('cm-student-1', 'mention');");
    assertSqlFails(
      database,
      "INSERT INTO push_muted_categories (profile_id, category) VALUES ('cm-student-1', 'test');",
      "0045 정해지지 않은 종류",
      "push_muted_categories_category_check",
    );
    assertSqlFails(
      database,
      "INSERT INTO push_muted_categories (profile_id, category) VALUES ('cm-student-1', 'mention');",
      "0045 같은 종류 두 번",
      "UNIQUE",
    );

    assertRowsEqual(
      "0045 community_mentions 외래키는 계정·글·댓글 삭제와 함께 지운다",
      database.all(`
        SELECT "table" AS target, "from" AS column_name, on_delete
        FROM pragma_foreign_key_list('community_mentions') ORDER BY "from";
      `),
      [
        { target: "profiles", column_name: "author_id", on_delete: "CASCADE" },
        { target: "comments", column_name: "comment_id", on_delete: "CASCADE" },
        { target: "profiles", column_name: "mentioned_id", on_delete: "CASCADE" },
        { target: "posts", column_name: "post_id", on_delete: "CASCADE" },
      ],
    );
    database.exec(`
      INSERT INTO community_mentions (id, mentioned_id, author_id, post_id, comment_id, created_at) VALUES
        ('m-post', 'cm-student-2', 'cm-student-1', 'cm-post', NULL, 1800000000),
        ('m-comment', 'cm-student-1', 'cm-student-2', 'cm-post', 'cm-comment', 1800000001),
        ('m-comment-admin', 'cm-admin', 'cm-student-2', 'cm-post', 'cm-comment', 1800000002);
      INSERT OR IGNORE INTO community_mentions (id, mentioned_id, author_id, post_id, comment_id, created_at) VALUES
        ('m-post-dup', 'cm-student-2', 'cm-student-1', 'cm-post', NULL, 1800000003),
        ('m-comment-dup', 'cm-student-1', 'cm-student-2', 'cm-post', 'cm-comment', 1800000004);
    `);
    assertRowsEqual(
      "0045 글 본문·댓글마다 사람당 한 줄(comment_id가 NULL이어도)",
      database.all("SELECT id FROM community_mentions ORDER BY id;"),
      [{ id: "m-comment" }, { id: "m-comment-admin" }, { id: "m-post" }],
    );
    assertSqlFails(
      database,
      "INSERT INTO community_mentions (id, mentioned_id, author_id, post_id, created_at) VALUES ('m-self', 'cm-student-1', 'cm-student-1', 'cm-post', 1);",
      "0045 나 자신",
      "community_mentions_self_check",
    );
    const plan = database.all("EXPLAIN QUERY PLAN SELECT id FROM community_mentions WHERE mentioned_id = 'cm-student-1' AND read_at IS NULL;");
    assert(
      plan.some((row) => String(row.detail).includes("community_mentions_mentioned_idx")),
      `0045 받은 사람별 조회가 community_mentions_mentioned_idx를 쓰지 않습니다: ${JSON.stringify(plan)}`,
    );

    database.exec("DELETE FROM comments WHERE id = 'cm-comment';");
    assertRowsEqual("0045 댓글 삭제 뒤 남은 멘션", database.all("SELECT id FROM community_mentions;"), [{ id: "m-post" }]);
    database.exec("DELETE FROM posts WHERE id = 'cm-post';");
    assertRowsEqual("0045 글 삭제 뒤 남은 멘션", database.all("SELECT id FROM community_mentions;"), []);
    assertRowsEqual("0045 populated upgrade FK 무결성", database.all("PRAGMA foreign_key_check;"), []);
    assertRowsEqual("0045 populated upgrade SQLite 무결성", database.all("PRAGMA integrity_check;"), [{ integrity_check: "ok" }]);
  } finally {
    database.close();
  }
}
