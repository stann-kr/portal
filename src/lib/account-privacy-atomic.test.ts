import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import Database, { type Database as SqliteDatabase } from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import type { DbContext } from "@/db/client";
import * as schema from "@/db/schema";
import {
  ACCOUNT_CLEANUP_TOKEN_LIMIT,
  deleteStudentAccountAtomically,
  findAccountDeletionByCleanupTokenDigest,
  processDueAccountRawIdErasures,
  registerAccountCleanupTokenAtomically,
} from "./account-privacy-atomic";
import {
  MEDIA_SEAL_RECOVERY_GRACE_SECONDS,
  MEDIA_UPLOAD_STAGING_GRACE_SECONDS,
} from "./media-lifecycle";

type LocalDbContext = Extract<DbContext, { kind: "local" }>;

function setupDatabase(context: TestContext): {
  sqlite: SqliteDatabase;
  dbContext: LocalDbContext;
} {
  const sqlite = new Database(":memory:");
  context.after(() => sqlite.close());
  sqlite.pragma("foreign_keys = ON");
  const migrationDirectory = join(process.cwd(), "drizzle");
  for (const migrationFile of readdirSync(migrationDirectory)
    .filter((fileName) => /^\d{4}_.+\.sql$/u.test(fileName))
    .sort()) {
    sqlite.exec(readFileSync(join(migrationDirectory, migrationFile), "utf8"));
  }
  return {
    sqlite,
    dbContext: { kind: "local", db: drizzle(sqlite, { schema }) },
  };
}

function seedProfile(
  sqlite: SqliteDatabase,
  id: string,
  role: "student" | "admin" = "student",
): void {
  sqlite
    .prepare("INSERT INTO profiles (id, email, role) VALUES (?, ?, ?)")
    .run(id, `${id}@example.com`, role);
}

function digest(character: string): string {
  return character.repeat(64);
}

function operationId(value: number): string {
  return `00000000-0000-4000-8000-${String(value).padStart(12, "0")}`;
}

function countRows(
  sqlite: SqliteDatabase,
  query: string,
  ...params: unknown[]
): number {
  return (
    sqlite
      .prepare<unknown[], { value: number }>(query)
      .get(...params)?.value ?? 0
  );
}

async function createDeletedAccountReceipt(
  sqlite: SqliteDatabase,
  dbContext: LocalDbContext,
  input: {
    studentId: string;
    tokenDigest: string;
    operationNumber: number;
    deletedAt: Date;
  },
): Promise<string> {
  seedProfile(sqlite, input.studentId);
  assert.deepEqual(
    await registerAccountCleanupTokenAtomically(dbContext, {
      ownerId: input.studentId,
      tokenDigest: input.tokenDigest,
      now: input.deletedAt,
    }),
    { ok: true, status: "REGISTERED" },
  );
  const deletion = await deleteStudentAccountAtomically(dbContext, {
    actorId: input.studentId,
    operationId: operationId(input.operationNumber),
    initiatingCleanupTokenDigest: input.tokenDigest,
    now: input.deletedAt,
  });
  assert.equal(deletion.ok, true);
  if (!deletion.ok) throw new Error("계정 삭제 receipt 생성에 실패했습니다.");
  assert.equal(deletion.status, "DELETED");
  return deletion.deletionJobId;
}

test("cleanup token은 무기한 ACTIVE로 등록되고 exact replay와 quota를 지킨다", async (context) => {
  const { sqlite, dbContext } = setupDatabase(context);
  seedProfile(sqlite, "student-token");
  seedProfile(sqlite, "admin-token", "admin");
  const now = new Date("2026-01-01T00:00:00.000Z");

  assert.deepEqual(
    await registerAccountCleanupTokenAtomically(dbContext, {
      ownerId: "student-token",
      tokenDigest: digest("a"),
      now,
    }),
    { ok: true, status: "REGISTERED" },
  );
  assert.deepEqual(
    await registerAccountCleanupTokenAtomically(dbContext, {
      ownerId: "student-token",
      tokenDigest: digest("a"),
      now: new Date("2036-01-01T00:00:00.000Z"),
    }),
    { ok: true, status: "REPLAYED" },
  );
  assert.deepEqual(
    await registerAccountCleanupTokenAtomically(dbContext, {
      ownerId: "admin-token",
      tokenDigest: digest("b"),
      now,
    }),
    { ok: false, reason: "STUDENT_NOT_FOUND" },
  );
  assert.deepEqual(
    await registerAccountCleanupTokenAtomically(dbContext, {
      ownerId: "student-token",
      tokenDigest: "not-a-digest",
      now,
    }),
    { ok: false, reason: "INVALID_TOKEN_DIGEST" },
  );

  const insertToken = sqlite.prepare(`
    INSERT INTO account_cleanup_tokens (
      token_digest, subject_id, status, created_at, updated_at
    ) VALUES (?, 'student-token', 'ACTIVE', 1704067200, 1704067200)
  `);
  for (let index = 1; index < ACCOUNT_CLEANUP_TOKEN_LIMIT; index += 1) {
    insertToken.run(index.toString(16).padStart(64, "0"));
  }
  assert.deepEqual(
    await registerAccountCleanupTokenAtomically(dbContext, {
      ownerId: "student-token",
      tokenDigest: digest("f"),
      now,
    }),
    { ok: false, reason: "TOKEN_QUOTA_EXCEEDED" },
  );
});

test("student-only 삭제는 initiating token을 요구하고 admin/profile을 보존한다", async (context) => {
  const { sqlite, dbContext } = setupDatabase(context);
  seedProfile(sqlite, "student-precondition");
  seedProfile(sqlite, "admin-precondition", "admin");
  const now = new Date("2026-01-01T00:00:00.000Z");

  assert.deepEqual(
    await deleteStudentAccountAtomically(dbContext, {
      actorId: "student-precondition",
      operationId: operationId(1),
      initiatingCleanupTokenDigest: digest("a"),
      now,
    }),
    { ok: false, reason: "CLEANUP_TOKEN_NOT_ACTIVE" },
  );
  assert.deepEqual(
    await deleteStudentAccountAtomically(dbContext, {
      actorId: "admin-precondition",
      operationId: operationId(2),
      initiatingCleanupTokenDigest: digest("b"),
      now,
    }),
    { ok: false, reason: "ADMIN_FORBIDDEN" },
  );
  sqlite.exec(`
    INSERT INTO media_objects (
      id, owner_id, purpose, object_key, upload_object_key, state,
      expected_content_type, expected_size_bytes, draft_operation_id,
      upload_expires_at, created_at, updated_at
    ) VALUES (
      '10000000-0000-4000-8000-000000000099', 'student-precondition',
      'COMMUNITY_POST_AUDIO',
      'media/community-post-audio/11000000-0000-4000-8000-000000000099',
      'media-upload/community-post-audio/10000000-0000-4000-8000-000000000099',
      'PENDING_UPLOAD', 'audio/mpeg', 1024,
      '${operationId(99)}', 1767229200, 1767225600, 1767225600
    );
    UPDATE media_objects
    SET state = 'SEALING', seal_lease_id = 'active-account-seal',
        seal_lease_expires_at = 1767226500, updated_at = 1767225601
    WHERE id = '10000000-0000-4000-8000-000000000099';
  `);
  assert.deepEqual(
    await deleteStudentAccountAtomically(dbContext, {
      actorId: "student-precondition",
      operationId: operationId(3),
      initiatingCleanupTokenDigest: digest("c"),
      useEphemeralCleanupDigest: true,
      now: new Date("2026-01-01T00:00:10.000Z"),
    }),
    { ok: false, reason: "ACTIVE_MEDIA_SEAL" },
  );
  assert.equal(
    countRows(
      sqlite,
      "SELECT count(*) AS value FROM account_cleanup_tokens WHERE token_digest = ?",
      digest("c"),
    ),
    0,
  );
  assert.equal(countRows(sqlite, "SELECT count(*) AS value FROM profiles"), 2);
  assert.throws(
    () => sqlite.prepare("DELETE FROM profiles WHERE id = ?").run("student-precondition"),
    /DOCUMENT_HISTORY_ACCOUNT_DELETE_RESTRICTED/u,
  );
});

test("계정 삭제는 암호화된 외부 캘린더 구독을 profile보다 먼저 명시적으로 제거한다", async (context) => {
  const { sqlite, dbContext } = setupDatabase(context);
  seedProfile(sqlite, "external-calendar-student");
  sqlite.prepare(`
    INSERT INTO external_calendar_subscriptions (
      id, student_id, provider, label, encrypted_url, url_iv, created_at, updated_at
    ) VALUES (?, ?, 'GOOGLE', 'Google 공개 레슨 캘린더', 'ciphertext', 'iv', 1767225600, 1767225600)
  `).run("external-calendar-subscription", "external-calendar-student");
  const result = await deleteStudentAccountAtomically(dbContext, {
    actorId: "external-calendar-student",
    operationId: operationId(130),
    initiatingCleanupTokenDigest: digest("e"),
    useEphemeralCleanupDigest: true,
    now: new Date("2026-01-01T00:00:00.000Z"),
  });
  assert.equal(result.ok, true);
  assert.equal(countRows(sqlite, "SELECT count(*) AS value FROM external_calendar_subscriptions"), 0);
});

test("계정 삭제는 owned/cross-resource payload와 media를 한 transaction에서 정리한다", async (context) => {
  const { sqlite, dbContext } = setupDatabase(context);
  seedProfile(sqlite, "delete-student");
  seedProfile(sqlite, "other-student");
  seedProfile(sqlite, "admin-owner", "admin");
  const now = new Date("2026-01-01T00:00:00.000Z");
  const deletionNow = new Date("2026-01-01T00:00:10.000Z");
  const hash = digest("c");
  const snapshotHash = digest("d");
  const mediaId = "10000000-0000-4000-8000-000000000001";
  const expiredSealingMediaId = "10000000-0000-4000-8000-000000000002";
  const crossOwnerMediaId = "10000000-0000-4000-8000-000000000003";
  const noteImageMediaId = "10000000-0000-4000-8000-000000000004";

  assert.equal(
    (
      await registerAccountCleanupTokenAtomically(dbContext, {
        ownerId: "delete-student",
        tokenDigest: digest("a"),
        now,
      })
    ).ok,
    true,
  );
  assert.equal(
    (
      await registerAccountCleanupTokenAtomically(dbContext, {
        ownerId: "delete-student",
        tokenDigest: digest("b"),
        now,
      })
    ).ok,
    true,
  );

  sqlite.exec(`
    INSERT INTO calendar_feed_tokens (owner_id, token_digest, created_at, updated_at)
    VALUES ('delete-student', '${digest("e")}', 1767225600, 1767225600);
    INSERT INTO curriculums (id, student_id, week_num, title)
    VALUES ('delete-curriculum', 'delete-student', 1, 'Delete');
    INSERT INTO lessons (id, student_id, scheduled_at)
    VALUES ('delete-lesson', 'delete-student', 1767225600);
    INSERT INTO assignments (id, student_id, media_url)
    VALUES ('delete-assignment', 'delete-student', 'https://legacy.example/a.mp3');
    INSERT INTO feedbacks (id, assignment_id, time_marker, content)
    VALUES ('delete-feedback', 'delete-assignment', 1, 'feedback');
    INSERT INTO digging_columns (id, user_id, name, column_type)
    VALUES ('delete-column', 'delete-student', 'Title', 'text');
    INSERT INTO digging_tracks (id, user_id, "values")
    VALUES ('delete-track', 'delete-student', '{}');
    INSERT INTO digging_names (id, user_id, kind, name, name_key)
    VALUES ('delete-artist', 'delete-student', 'artist', 'Test', 'test');
    INSERT INTO digging_playlists (id, user_id, provider, url, dug_on)
    VALUES ('delete-playlist', 'delete-student', 'beatport', 'https://www.beatport.com/playlists/share/11018932', '2026-11-20');
    INSERT INTO calendar_events (id, user_id, title, start_time)
    VALUES ('delete-event', 'delete-student', 'Delete', 1767225600);

    INSERT INTO document_operation_ledger (
      id, operation_id, actor_id, subject_id, resource_type, operation_type,
      resource_id, request_hash, request_hash_version, result_revision, created_at
    ) VALUES (
      'delete-note-ledger', '${operationId(10)}', 'delete-student', 'delete-student',
      'PRIVATE_NOTE', 'CREATE', 'delete-note', '${hash}', 1, 1, 1767225600
    );
    INSERT INTO private_notes (
      id, student_id, author_id, title, content_html, created_at, updated_at, version
    ) VALUES (
      'delete-note', 'delete-student', 'delete-student', 'Delete', '<p>Delete</p>',
      1767225600, 1767225600, 1
    );
    INSERT INTO private_note_revisions (
      id, note_id, revision_number, change_type, title, content_html,
      snapshot_hash, snapshot_hash_version, actor_id, operation_record_id, created_at
    ) VALUES (
      'delete-note-revision', 'delete-note', 1, 'CREATE', 'Delete', '<p>Delete</p>',
      '${snapshotHash}', 1, 'delete-student', 'delete-note-ledger', 1767225600
    );
    INSERT INTO instructor_memos (id, student_id, note_id, content_html)
    VALUES ('delete-memo-student', 'delete-student', NULL, '<p>memo</p>'),
      ('delete-memo-note', 'delete-student', 'delete-note', '<p>memo</p>');
    INSERT INTO instructor_memo_revisions (id, memo_id, revision_number, content_html, created_at, updated_at)
    VALUES ('delete-memo-revision', 'delete-memo-student', 1, '<p>memo</p>', 1767225600, 1767225600);
    INSERT INTO push_subscriptions (id, profile_id, endpoint, p256dh, auth)
    VALUES ('delete-push', 'delete-student', 'https://push.example.com/send/delete', '${"B".repeat(87)}', '${"a".repeat(22)}');
    INSERT INTO push_muted_categories (profile_id, category) VALUES ('delete-student', 'community_post');
    INSERT INTO document_tombstones (
      resource_type, resource_id, subject_id, owner_id,
      source_version, purged_at, purged_by_id
    ) VALUES (
      'PRIVATE_NOTE', 'delete-standalone-tombstone', 'delete-student',
      'delete-student', 1, 1767225600, 'delete-student'
    );

    INSERT INTO posts (
      id, author_id, category, board_type, title, content_html,
      created_at, updated_at, version
    ) VALUES
      ('delete-own-post', 'delete-student', 'general', 'GENERAL', 'Own', '<p>Own</p>', 1767225600, 1767225600, 1),
      ('delete-other-post', 'other-student', 'general', 'GENERAL', 'Other', '<p>Other</p>', 1767225600, 1767225600, 1);
    INSERT INTO comments (id, post_id, author_id, content_html, created_at)
    VALUES
      ('delete-own-comment', 'delete-other-post', 'delete-student', '<p>Mine</p>', 1767225600),
      ('delete-other-comment', 'delete-own-post', 'other-student', '<p>Other</p>', 1767225600);
    INSERT INTO post_reads (post_id, student_id, first_read_at)
    VALUES ('delete-other-post', 'delete-student', 1767225600),
      ('delete-own-post', 'other-student', 1767225600);
    INSERT INTO private_notes (id, student_id, author_id, title, content_html, created_at, updated_at, version)
    VALUES ('other-note', 'other-student', 'other-student', 'Other', '<p>Other</p>', 1767225600, 1767225600, 1);
    INSERT INTO surveys (id, request_id, title, status, created_by_id, created_at, updated_at)
    VALUES ('survey', 'survey-request', 'Survey', 'OPEN', 'admin-owner', 1767225600, 1767225600);
    INSERT INTO guide_practice_missions VALUES ('delete-student', 'cdj', 'bar', 1), ('other-student', 'cdj', 'bar', 1);
    INSERT INTO guide_practice_results VALUES ('a', 'delete-student', 'cdj', 'basic', 1, 10, '{}', 1),
      ('b', 'other-student', 'cdj', 'basic', 1, 10, '{}', 1);
    INSERT INTO survey_views (survey_id, profile_id, first_viewed_at)
    VALUES ('survey', 'delete-student', 1767225600), ('survey', 'other-student', 1767225600);
    INSERT INTO community_post_views (post_id, profile_id, last_viewed_at)
    VALUES ('delete-other-post', 'delete-student', 1767225600),
      ('delete-other-post', 'other-student', 1767225600);
    INSERT INTO note_views (note_id, student_id, last_viewed_at)
    VALUES ('other-note', 'delete-student', 1767225600),
      ('other-note', 'other-student', 1767225600),
      ('delete-note', 'delete-student', 1767225600);
    INSERT INTO push_notices (id, author_id, request_id, body, created_at)
    VALUES ('delete-notice', 'admin-owner', 'delete-notice-request', 'Notice', 1767225600);
    INSERT INTO push_notice_recipients (notice_id, student_id, read_at)
    VALUES ('delete-notice', 'delete-student', 1767225600),
      ('delete-notice', 'other-student', NULL);
    INSERT INTO assignment_drafts (owner_id, draft_key, task_id, payload_json, version, updated_at)
    VALUES ('delete-student', 'free-submission:new', NULL, '{"text":"쓰던 글"}', 1, 1767225600),
      ('other-student', 'free-submission:new', NULL, '{"text":"남의 글"}', 1, 1767225600);
    UPDATE posts SET deleted_at = 1767225601, deleted_by_id = 'other-student'
    WHERE id = 'delete-other-post';

    INSERT INTO qna_threads (
      id, student_id, title, status, created_at, updated_at, version
    ) VALUES
      ('delete-own-thread', 'delete-student', 'Own', 'OPEN', 1767225600, 1767225600, 1),
      ('delete-other-thread', 'other-student', 'Other', 'OPEN', 1767225600, 1767225600, 1);
    INSERT INTO document_operation_ledger (
      id, operation_id, actor_id, subject_id, resource_type, operation_type,
      resource_id, request_hash, request_hash_version, result_revision, created_at
    ) VALUES (
      'delete-cross-reply-ledger', '${operationId(11)}', 'delete-student', 'other-student',
      'QNA_THREAD', 'CREATE', 'delete-other-thread', '${hash}', 1, 1, 1767225600
    );
    INSERT INTO qna_replies (id, thread_id, author_id, content_html, created_at)
    VALUES ('delete-cross-reply', 'delete-other-thread', 'delete-student', '<p>Mine</p>', 1767225600);
    INSERT INTO qna_thread_events (
      id, thread_id, event_number, event_type, title, status, reply_id,
      event_hash, event_hash_version, actor_id, operation_record_id, created_at
    ) VALUES (
      'delete-cross-event', 'delete-other-thread', 1, 'CREATE', 'Other', 'OPEN',
      'delete-cross-reply', '${snapshotHash}', 1, 'delete-student',
      'delete-cross-reply-ledger', 1767225600
    );

    INSERT INTO media_objects (
      id, owner_id, purpose, object_key, upload_object_key, state,
      expected_content_type, expected_size_bytes, draft_operation_id,
      upload_expires_at, created_at, updated_at
    ) VALUES (
      '${crossOwnerMediaId}', 'admin-owner', 'QNA_ATTACHMENT',
      'media/qna-attachment/11000000-0000-4000-8000-000000000003',
      'media-upload/qna-attachment/${crossOwnerMediaId}', 'PENDING_UPLOAD',
      'image/jpeg', 1024, '${operationId(13)}',
      1767229200, 1767225600, 1767225600
    );
    UPDATE media_objects
    SET state = 'SEALING', seal_lease_id = 'cross-owner-seal',
        seal_lease_expires_at = 1767225700, updated_at = 1767225601
    WHERE id = '${crossOwnerMediaId}';
    INSERT INTO media_deletion_outbox (
      id, media_object_id, object_key, reason, not_before,
      attempt_count, next_attempt_at, created_at, updated_at
    ) VALUES (
      'cross-owner-staging', '${crossOwnerMediaId}',
      'media-upload/qna-attachment/${crossOwnerMediaId}',
      'UPLOAD_STAGING_EXPIRED', 1767225700, 0, 1767225700,
      1767225602, 1767225602
    );
    UPDATE media_objects
    SET state = 'READY', seal_lease_id = NULL, seal_lease_expires_at = NULL,
        actual_size_bytes = 1024, etag = 'cross-owner-etag',
        ready_at = 1767225602, updated_at = 1767225602
    WHERE id = '${crossOwnerMediaId}';
    UPDATE media_objects
    SET state = 'ATTACHED', resource_type = 'QNA_REPLY',
        resource_id = 'delete-admin-reply', attached_at = 1767225603,
        updated_at = 1767225603
    WHERE id = '${crossOwnerMediaId}';
    INSERT INTO document_operation_ledger (
      id, operation_id, actor_id, subject_id, resource_type, operation_type,
      resource_id, request_hash, request_hash_version, result_revision, created_at
    ) VALUES (
      'delete-admin-reply-ledger', '${operationId(14)}', 'admin-owner',
      'delete-student', 'QNA_THREAD', 'CREATE', 'delete-own-thread',
      '${hash}', 2, 1, 1767225603
    );
    INSERT INTO qna_replies (
      id, thread_id, author_id, content_html, attachment_url,
      attachment_object_id, created_at
    ) VALUES (
      'delete-admin-reply', 'delete-own-thread', 'admin-owner', '<p>Admin</p>',
      '/api/media/${crossOwnerMediaId}', '${crossOwnerMediaId}', 1767225603
    );
    INSERT INTO qna_thread_events (
      id, thread_id, event_number, event_type, title, status, reply_id,
      event_hash, event_hash_version, actor_id, operation_record_id, created_at
    ) VALUES (
      'delete-admin-event', 'delete-own-thread', 1, 'CREATE', 'Own', 'OPEN',
      'delete-admin-reply', '${snapshotHash}', 2, 'admin-owner',
      'delete-admin-reply-ledger', 1767225603
    );

    INSERT INTO media_objects (
      id, owner_id, purpose, object_key, upload_object_key, state,
      expected_content_type, expected_size_bytes, draft_operation_id,
      upload_expires_at, created_at, updated_at
    ) VALUES (
      '${noteImageMediaId}', 'admin-owner', 'DOCUMENT_IMAGE',
      'media/document-image/11000000-0000-4000-8000-000000000004',
      'media-upload/document-image/${noteImageMediaId}', 'PENDING_UPLOAD',
      'image/png', 1024, '${operationId(16)}',
      1767229200, 1767225600, 1767225600
    );
    UPDATE media_objects
    SET state = 'SEALING', seal_lease_id = 'note-image-seal',
        seal_lease_expires_at = 1767225700, updated_at = 1767225601
    WHERE id = '${noteImageMediaId}';
    INSERT INTO media_deletion_outbox (
      id, media_object_id, object_key, reason, not_before,
      attempt_count, next_attempt_at, created_at, updated_at
    ) VALUES (
      'note-image-staging', '${noteImageMediaId}',
      'media-upload/document-image/${noteImageMediaId}',
      'UPLOAD_STAGING_EXPIRED', 1767225700, 0, 1767225700,
      1767225602, 1767225602
    );
    UPDATE media_objects
    SET state = 'READY', seal_lease_id = NULL, seal_lease_expires_at = NULL,
        actual_size_bytes = 1024, etag = 'note-image-etag',
        ready_at = 1767225602, updated_at = 1767225602
    WHERE id = '${noteImageMediaId}';
    UPDATE media_objects
    SET state = 'ATTACHED', resource_type = 'PRIVATE_NOTE',
        resource_id = 'delete-note', attached_at = 1767225603,
        updated_at = 1767225603
    WHERE id = '${noteImageMediaId}';

    INSERT INTO media_objects (
      id, owner_id, purpose, object_key, upload_object_key, state,
      expected_content_type, expected_size_bytes, draft_operation_id,
      upload_expires_at, created_at, updated_at
    ) VALUES (
      '${mediaId}', 'delete-student', 'COMMUNITY_POST_AUDIO',
      'media/community-post-audio/11000000-0000-4000-8000-000000000001',
      'media-upload/community-post-audio/${mediaId}', 'PENDING_UPLOAD',
      'audio/mpeg', 1024, '${operationId(12)}', 1767229200, 1767225600, 1767225600
    );
    INSERT INTO media_objects (
      id, owner_id, purpose, object_key, upload_object_key, state,
      expected_content_type, expected_size_bytes, draft_operation_id,
      upload_expires_at, created_at, updated_at
    ) VALUES (
      '${expiredSealingMediaId}', 'delete-student', 'COMMUNITY_POST_AUDIO',
      'media/community-post-audio/11000000-0000-4000-8000-000000000002',
      'media-upload/community-post-audio/${expiredSealingMediaId}', 'PENDING_UPLOAD',
      'audio/mpeg', 1024, '${operationId(15)}', 1767229200, 1767225600, 1767225600
    );
    UPDATE media_objects
    SET state = 'SEALING', seal_lease_id = 'expired-account-seal',
        seal_lease_expires_at = 1767225605, updated_at = 1767225601
    WHERE id = '${expiredSealingMediaId}';
  `);

  const result = await deleteStudentAccountAtomically(dbContext, {
    actorId: "delete-student",
    operationId: operationId(20),
    initiatingCleanupTokenDigest: digest("a"),
    now: deletionNow,
  });
  assert.equal(result.ok, true, JSON.stringify(result));
  if (!result.ok) return;
  assert.equal(result.status, "DELETED");

  assert.equal(
    countRows(
      sqlite,
      "SELECT count(*) AS value FROM profiles WHERE id = 'delete-student'",
    ),
    0,
  );
  for (const table of [
    "curriculums",
    "lessons",
    "assignments",
    "feedbacks",
    "digging_columns",
    "digging_tracks",
    "digging_names",
    "digging_playlists",
    "calendar_events",
    "private_notes",
    "instructor_memos",
    "instructor_memo_revisions",
    "push_subscriptions",
  ]) {
    assert.equal(
      countRows(
        sqlite,
        `SELECT count(*) AS value FROM ${table} WHERE id LIKE 'delete-%'`,
      ),
      0,
      table,
    );
  }
  assert.equal(
    countRows(
      sqlite,
      "SELECT count(*) AS value FROM calendar_feed_tokens WHERE owner_id = 'delete-student'",
    ),
    0,
  );
  assert.equal(
    countRows(
      sqlite,
      "SELECT count(*) AS value FROM push_muted_categories WHERE profile_id = 'delete-student'",
    ),
    0,
  );
  // 지운 학생이 남의 글을 연 기록과, 남이 지운 학생의 글을 연 기록이 모두 사라진다.
  assert.equal(countRows(sqlite, "SELECT count(*) AS value FROM post_reads"), 0);
  assert.equal(countRows(sqlite, "SELECT count(*) AS value FROM community_post_views WHERE profile_id = 'delete-student'"), 0);
  assert.equal(countRows(sqlite, "SELECT count(*) AS value FROM community_post_views WHERE profile_id = 'other-student'"), 1);
  assert.deepEqual(sqlite.prepare("SELECT profile_id FROM guide_practice_results").all(), [{ profile_id: "other-student" }]);
  assert.deepEqual(sqlite.prepare("SELECT profile_id FROM guide_practice_missions").all(), [{ profile_id: "other-student" }]);
  assert.deepEqual(sqlite.prepare("SELECT profile_id FROM survey_views").all(), [{ profile_id: "other-student" }]);
  // 지운 학생이 노트를 연 기록(0044)은 남는 노트에 붙은 것까지 사라지고, 다른 학생 기록은 남는다.
  assert.equal(countRows(sqlite, "SELECT count(*) AS value FROM note_views WHERE student_id = 'delete-student'"), 0);
  assert.equal(countRows(sqlite, "SELECT count(*) AS value FROM note_views WHERE student_id = 'other-student'"), 1);
  // 지운 학생이 받은 알림 기록만 사라지고, 같은 알림을 받은 다른 학생 기록과 알림은 남는다.
  assert.equal(countRows(sqlite, "SELECT count(*) AS value FROM push_notice_recipients WHERE student_id = 'delete-student'"), 0);
  assert.equal(countRows(sqlite, "SELECT count(*) AS value FROM push_notice_recipients WHERE student_id = 'other-student'"), 1);
  // 지운 학생의 과제 글 계정 임시 저장만 사라진다.
  assert.equal(countRows(sqlite, "SELECT count(*) AS value FROM assignment_drafts WHERE owner_id = 'delete-student'"), 0);
  assert.equal(countRows(sqlite, "SELECT count(*) AS value FROM assignment_drafts WHERE owner_id = 'other-student'"), 1);
  assert.equal(
    countRows(
      sqlite,
      "SELECT count(*) AS value FROM comments WHERE author_id = 'delete-student'",
    ),
    0,
  );
  assert.equal(
    countRows(
      sqlite,
      "SELECT count(*) AS value FROM qna_replies WHERE author_id = 'delete-student'",
    ),
    0,
  );
  assert.equal(
    countRows(
      sqlite,
      "SELECT count(*) AS value FROM posts WHERE id = 'delete-other-post'",
    ),
    1,
  );
  assert.equal(
    countRows(
      sqlite,
      "SELECT count(*) AS value FROM qna_threads WHERE id = 'delete-other-thread'",
    ),
    1,
  );
  assert.deepEqual(
    sqlite
      .prepare<[string], { owner_id: string | null; state: string }>(
        "SELECT owner_id, state FROM media_objects WHERE id = ?",
      )
      .get(mediaId),
    { owner_id: null, state: "PENDING_DELETE" },
  );
  assert.deepEqual(
    sqlite
      .prepare<[string], { owner_id: string | null; state: string }>(
        "SELECT owner_id, state FROM media_objects WHERE id = ?",
      )
      .get(crossOwnerMediaId),
    { owner_id: "admin-owner", state: "PENDING_DELETE" },
  );
  // 관리자가 학생 노트에 넣은 본문 이미지도 노트와 함께 삭제 대상이 된다.
  assert.deepEqual(
    sqlite
      .prepare<[string], { owner_id: string | null; state: string }>(
        "SELECT owner_id, state FROM media_objects WHERE id = ?",
      )
      .get(noteImageMediaId),
    { owner_id: "admin-owner", state: "PENDING_DELETE" },
  );
  assert.equal(
    countRows(
      sqlite,
      "SELECT count(*) AS value FROM media_deletion_outbox WHERE media_object_id = ?",
      mediaId,
    ),
    2,
  );
  assert.deepEqual(
    sqlite
      .prepare<
        [string],
        { reason: string; not_before: number; next_attempt_at: number }
      >(`
        SELECT reason, not_before, next_attempt_at
        FROM media_deletion_outbox
        WHERE media_object_id = ? AND object_key LIKE 'media-upload/%'
      `)
      .get(mediaId),
    {
      reason: "UPLOAD_STAGING_EXPIRED",
      not_before: 1767229200 + MEDIA_UPLOAD_STAGING_GRACE_SECONDS,
      next_attempt_at: 1767229200 + MEDIA_UPLOAD_STAGING_GRACE_SECONDS,
    },
  );
  assert.deepEqual(
    sqlite
      .prepare<
        [string],
        { reason: string; not_before: number; next_attempt_at: number }
      >(`
        SELECT reason, not_before, next_attempt_at
        FROM media_deletion_outbox
        WHERE media_object_id = ? AND object_key LIKE 'media/%'
      `)
      .get(expiredSealingMediaId),
    {
      reason: "ACCOUNT_DELETION",
      not_before: 1767225605 + MEDIA_SEAL_RECOVERY_GRACE_SECONDS,
      next_attempt_at: 1767225605 + MEDIA_SEAL_RECOVERY_GRACE_SECONDS,
    },
  );
  assert.equal(
    countRows(
      sqlite,
      "SELECT count(*) AS value FROM media_deletion_outbox WHERE media_object_id = ?",
      crossOwnerMediaId,
    ),
    2,
  );
  assert.equal(
    countRows(
      sqlite,
      "SELECT count(*) AS value FROM account_cleanup_tokens WHERE status = 'BOUND'",
    ),
    2,
  );
  assert.equal(
    sqlite
      .prepare<[string], { status: string }>(
        "SELECT status FROM account_deletion_jobs WHERE id = ?",
      )
      .get(result.deletionJobId)?.status,
    "ERASED",
  );
  assert.deepEqual(
    await findAccountDeletionByCleanupTokenDigest(dbContext, digest("a")),
    {
      tokenStatus: "BOUND",
      deletionStatus: "ERASED",
      requestedAt: deletionNow,
      erasedAt: deletionNow,
      aliasedAt: null,
    },
  );

  const replay = await deleteStudentAccountAtomically(dbContext, {
    actorId: "delete-student",
    operationId: operationId(20),
    initiatingCleanupTokenDigest: digest("a"),
    now: new Date(deletionNow.getTime() + 10_000),
  });
  assert.equal(replay.ok, true);
  if (replay.ok) assert.equal(replay.status, "REPLAYED");
  assert.deepEqual(
    await deleteStudentAccountAtomically(dbContext, {
      actorId: "delete-student",
      operationId: operationId(20),
      initiatingCleanupTokenDigest: digest("b"),
      now,
    }),
    { ok: false, reason: "OPERATION_PAYLOAD_CONFLICT" },
  );

  assert.deepEqual(
    await processDueAccountRawIdErasures(dbContext, {
      now: new Date("2026-01-30T00:00:00.000Z"),
      limit: 10,
    }),
    { processed: 0, skipped: 0, failed: 0 },
  );
  assert.deepEqual(
    await processDueAccountRawIdErasures(dbContext, {
      now: new Date("2026-02-01T00:00:01.000Z"),
      limit: 10,
    }),
    { processed: 1, skipped: 0, failed: 0 },
  );

  const aliasedJob = sqlite
    .prepare<
      [string],
      { subject_id: string | null; erasure_alias: string; status: string }
    >(
      "SELECT subject_id, erasure_alias, status FROM account_deletion_jobs WHERE id = ?",
    )
    .get(result.deletionJobId);
  assert.ok(aliasedJob);
  assert.equal(aliasedJob.subject_id, null);
  assert.equal(aliasedJob.status, "ALIASED");
  assert.match(aliasedJob.erasure_alias, /^erased:[0-9a-f-]{36}$/u);
  assert.deepEqual(
    sqlite
      .prepare<
        [],
        { subject_id: string; owner_id: string; purged_by_id: string }
      >(`
        SELECT subject_id, owner_id, purged_by_id
        FROM document_tombstones
        WHERE resource_id = 'delete-standalone-tombstone'
      `)
      .get(),
    {
      subject_id: aliasedJob.erasure_alias,
      owner_id: aliasedJob.erasure_alias,
      purged_by_id: aliasedJob.erasure_alias,
    },
  );
  assert.equal(
    countRows(
      sqlite,
      "SELECT count(*) AS value FROM document_operation_ledger WHERE actor_id = 'delete-student' OR subject_id = 'delete-student'",
    ),
    0,
  );
  assert.equal(
    countRows(
      sqlite,
      "SELECT count(*) AS value FROM document_tombstones WHERE subject_id = 'delete-student' OR owner_id = 'delete-student' OR purged_by_id = 'delete-student'",
    ),
    0,
  );
  assert.equal(
    countRows(
      sqlite,
      "SELECT count(*) AS value FROM account_cleanup_tokens WHERE subject_id IS NOT NULL OR status <> 'ERASED'",
    ),
    0,
  );
  assert.equal(
    countRows(sqlite, "SELECT count(*) AS value FROM pragma_foreign_key_check"),
    0,
  );
});

test("raw ID erasure는 unexpected failure를 격리하고 다음 due job을 계속 처리한다", async (context) => {
  const { sqlite, dbContext } = setupDatabase(context);
  const firstJobId = await createDeletedAccountReceipt(sqlite, dbContext, {
    studentId: "raw-poison-first",
    tokenDigest: digest("1"),
    operationNumber: 80,
    deletedAt: new Date("2026-01-01T00:00:00.000Z"),
  });
  const secondJobId = await createDeletedAccountReceipt(sqlite, dbContext, {
    studentId: "raw-poison-next",
    tokenDigest: digest("2"),
    operationNumber: 81,
    deletedAt: new Date("2026-01-01T00:00:01.000Z"),
  });
  sqlite.exec(`
    CREATE TRIGGER force_first_raw_id_erasure_abort
    BEFORE UPDATE OF status ON account_deletion_jobs
    WHEN OLD.subject_id = 'raw-poison-first' AND NEW.status = 'ALIASED'
    BEGIN
      SELECT RAISE(ABORT, 'FORCED_UNEXPECTED_RAW_ID_ERASURE_FAILURE');
    END;
  `);

  assert.deepEqual(
    await processDueAccountRawIdErasures(dbContext, {
      now: new Date("2026-02-01T00:01:00.000Z"),
      limit: 1,
      shouldContinue: () => true,
    }),
    { processed: 1, skipped: 0, failed: 1 },
  );

  const readJob = sqlite.prepare<
    [string],
    { subject_id: string | null; status: string }
  >("SELECT subject_id, status FROM account_deletion_jobs WHERE id = ?");
  assert.deepEqual(readJob.get(firstJobId), {
    subject_id: "raw-poison-first",
    status: "ERASED",
  });
  assert.deepEqual(readJob.get(secondJobId), {
    subject_id: null,
    status: "ALIASED",
  });
  assert.deepEqual(
    sqlite
      .prepare<
        [string],
        { subject_id: string | null; status: string }
      >(
        "SELECT subject_id, status FROM account_cleanup_tokens WHERE token_digest = ?",
      )
      .get(digest("1")),
    { subject_id: "raw-poison-first", status: "BOUND" },
  );
});

test("raw ID erasure는 shouldContinue 중단 뒤 남은 due job을 변경하지 않는다", async (context) => {
  const { sqlite, dbContext } = setupDatabase(context);
  const firstJobId = await createDeletedAccountReceipt(sqlite, dbContext, {
    studentId: "raw-budget-first",
    tokenDigest: digest("3"),
    operationNumber: 82,
    deletedAt: new Date("2026-03-01T00:00:00.000Z"),
  });
  const secondJobId = await createDeletedAccountReceipt(sqlite, dbContext, {
    studentId: "raw-budget-next",
    tokenDigest: digest("4"),
    operationNumber: 83,
    deletedAt: new Date("2026-03-01T00:00:01.000Z"),
  });
  const processAt = new Date("2026-04-01T00:01:00.000Z");

  assert.deepEqual(
    await processDueAccountRawIdErasures(dbContext, {
      now: processAt,
      limit: 10,
      shouldContinue: () => false,
    }),
    { processed: 0, skipped: 0, failed: 0 },
  );
  assert.equal(
    countRows(
      sqlite,
      "SELECT count(*) AS value FROM account_deletion_jobs WHERE status = 'ERASED' AND subject_id IS NOT NULL",
    ),
    2,
  );

  let budgetChecks = 0;
  assert.deepEqual(
    await processDueAccountRawIdErasures(dbContext, {
      now: processAt,
      limit: 10,
      shouldContinue: () => {
        budgetChecks += 1;
        return budgetChecks === 1;
      },
    }),
    { processed: 1, skipped: 0, failed: 0 },
  );
  assert.equal(budgetChecks, 2);

  const readJob = sqlite.prepare<
    [string],
    { subject_id: string | null; status: string }
  >("SELECT subject_id, status FROM account_deletion_jobs WHERE id = ?");
  assert.deepEqual(readJob.get(firstJobId), {
    subject_id: null,
    status: "ALIASED",
  });
  assert.deepEqual(readJob.get(secondJobId), {
    subject_id: "raw-budget-next",
    status: "ERASED",
  });
  assert.deepEqual(
    sqlite
      .prepare<
        [string],
        { subject_id: string | null; status: string }
      >(
        "SELECT subject_id, status FROM account_cleanup_tokens WHERE token_digest = ?",
      )
      .get(digest("4")),
    { subject_id: "raw-budget-next", status: "BOUND" },
  );
});

test("quota가 가득 차도 ephemeral job digest로 삭제·상태 조회·exact replay가 수렴한다", async (context) => {
  const { sqlite, dbContext } = setupDatabase(context);
  seedProfile(sqlite, "ephemeral-student");
  const insertToken = sqlite.prepare(`
    INSERT INTO account_cleanup_tokens (
      token_digest, subject_id, status, created_at, updated_at
    ) VALUES (?, 'ephemeral-student', 'ACTIVE', 1767225600, 1767225600)
  `);
  const registeredDigests: string[] = [];
  for (let index = 0; index < ACCOUNT_CLEANUP_TOKEN_LIMIT; index += 1) {
    const tokenDigest = index.toString(16).padStart(64, "0");
    registeredDigests.push(tokenDigest);
    insertToken.run(tokenDigest);
  }
  const deletionNow = new Date("2026-01-01T00:00:00.000Z");
  const result = await deleteStudentAccountAtomically(dbContext, {
    actorId: "ephemeral-student",
    operationId: operationId(30),
    initiatingCleanupTokenDigest: digest("e"),
    useEphemeralCleanupDigest: true,
    now: deletionNow,
  });
  assert.equal(result.ok, true, JSON.stringify(result));
  if (!result.ok) return;
  assert.equal(result.status, "DELETED");
  assert.equal(
    countRows(
      sqlite,
      "SELECT count(*) AS value FROM profiles WHERE id = 'ephemeral-student'",
    ),
    0,
  );
  assert.deepEqual(
    sqlite
      .prepare<
        [string],
        {
          initiating_token_digest: string;
          initiating_token_mode: string;
          status: string;
        }
      >(`
        SELECT initiating_token_digest, initiating_token_mode, status
        FROM account_deletion_jobs WHERE id = ?
      `)
      .get(result.deletionJobId),
    {
      initiating_token_digest: digest("e"),
      initiating_token_mode: "EPHEMERAL",
      status: "ERASED",
    },
  );
  assert.equal(
    countRows(
      sqlite,
      "SELECT count(*) AS value FROM account_cleanup_tokens WHERE token_digest = ?",
      digest("e"),
    ),
    0,
  );
  assert.equal(
    countRows(
      sqlite,
      `SELECT count(*) AS value FROM account_cleanup_tokens
       WHERE deletion_job_id = ? AND status = 'BOUND'`,
      result.deletionJobId,
    ),
    ACCOUNT_CLEANUP_TOKEN_LIMIT,
  );
  assert.deepEqual(
    await findAccountDeletionByCleanupTokenDigest(dbContext, digest("e")),
    {
      tokenStatus: null,
      deletionStatus: "ERASED",
      requestedAt: deletionNow,
      erasedAt: deletionNow,
      aliasedAt: null,
    },
  );
  assert.equal(
    (await findAccountDeletionByCleanupTokenDigest(
      dbContext,
      registeredDigests[0]!,
    ))?.tokenStatus,
    "BOUND",
  );
  const replay = await deleteStudentAccountAtomically(dbContext, {
    actorId: "ephemeral-student",
    operationId: operationId(30),
    initiatingCleanupTokenDigest: digest("e"),
    useEphemeralCleanupDigest: true,
    now: new Date("2026-01-01T00:00:01.000Z"),
  });
  assert.equal(replay.ok, true);
  if (replay.ok) assert.equal(replay.status, "REPLAYED");

  for (const recursiveTriggers of ["OFF", "ON"] as const) {
    sqlite.pragma(`recursive_triggers = ${recursiveTriggers}`);
    assert.throws(
      () => sqlite.exec(`
        INSERT OR REPLACE INTO profiles (id, email, role)
        VALUES ('ephemeral-student', 'ephemeral-student@example.com', 'student');
      `),
      /PROFILE_ERASED_ID_REUSE_BLOCKED/u,
    );
  }
  sqlite.pragma("recursive_triggers = OFF");
  assert.deepEqual(
    await processDueAccountRawIdErasures(dbContext, {
      now: new Date("2026-02-01T00:00:01.000Z"),
      limit: 10,
    }),
    { processed: 1, skipped: 0, failed: 0 },
  );
  seedProfile(sqlite, "ephemeral-student");
  assert.equal(
    countRows(
      sqlite,
      "SELECT count(*) AS value FROM profiles WHERE id = 'ephemeral-student'",
    ),
    1,
  );
  const aliasedReplay = await deleteStudentAccountAtomically(dbContext, {
    actorId: "ephemeral-student",
    operationId: operationId(30),
    initiatingCleanupTokenDigest: digest("e"),
    useEphemeralCleanupDigest: true,
    now: new Date("2026-02-01T00:00:02.000Z"),
  });
  assert.equal(aliasedReplay.ok, true);
  if (aliasedReplay.ok) assert.equal(aliasedReplay.status, "REPLAYED");
  assert.deepEqual(
    await registerAccountCleanupTokenAtomically(dbContext, {
      ownerId: "ephemeral-student",
      tokenDigest: digest("e"),
      now: new Date("2026-02-01T00:00:03.000Z"),
    }),
    { ok: false, reason: "TOKEN_DIGEST_CONFLICT" },
  );
});

test("ephemeral receipt의 job batch 실패는 profile과 digest namespace를 보존한다", async (context) => {
  const { sqlite, dbContext } = setupDatabase(context);
  seedProfile(sqlite, "ephemeral-rollback");
  sqlite.exec(`
    CREATE TRIGGER force_ephemeral_job_abort
    BEFORE INSERT ON account_deletion_jobs
    BEGIN
      SELECT RAISE(ABORT, 'FORCED_EPHEMERAL_JOB_ABORT');
    END;
  `);
  await assert.rejects(
    () => deleteStudentAccountAtomically(dbContext, {
      actorId: "ephemeral-rollback",
      operationId: operationId(31),
      initiatingCleanupTokenDigest: digest("f"),
      useEphemeralCleanupDigest: true,
      now: new Date("2026-01-01T00:00:00.000Z"),
    }),
    /FORCED_EPHEMERAL_JOB_ABORT/u,
  );
  assert.equal(
    countRows(
      sqlite,
      "SELECT count(*) AS value FROM account_cleanup_tokens WHERE token_digest = ?",
      digest("f"),
    ),
    0,
  );
  assert.equal(
    countRows(
      sqlite,
      "SELECT count(*) AS value FROM account_deletion_jobs WHERE operation_id = ?",
      operationId(31),
    ),
    0,
  );
  assert.equal(
    countRows(
      sqlite,
      "SELECT count(*) AS value FROM profiles WHERE id = 'ephemeral-rollback'",
    ),
    1,
  );
});

test("privacy receipt의 early mutation과 INSERT OR REPLACE는 recursive trigger 설정과 무관하게 막힌다", async (context) => {
  const { sqlite, dbContext } = setupDatabase(context);
  seedProfile(sqlite, "guard-student");
  const now = new Date("2026-01-01T00:00:00.000Z");
  await registerAccountCleanupTokenAtomically(dbContext, {
    ownerId: "guard-student",
    tokenDigest: digest("a"),
    now,
  });

  for (const recursiveTriggers of ["OFF", "ON"] as const) {
    sqlite.pragma(`recursive_triggers = ${recursiveTriggers}`);
    assert.throws(
      () =>
        sqlite.exec(`
          INSERT OR REPLACE INTO account_cleanup_tokens (
            token_digest, subject_id, status, created_at, updated_at
          ) VALUES (
            '${digest("a")}', 'guard-student', 'ACTIVE', 1767225600, 1767225600
          );
        `),
      /ACCOUNT_CLEANUP_TOKEN_DUPLICATE/u,
    );
  }
  sqlite.pragma("recursive_triggers = OFF");
  assert.throws(
    () =>
      sqlite.exec(`
        UPDATE account_cleanup_tokens
        SET status = 'ERASED', subject_id = NULL,
            erased_at = 1767225601, updated_at = 1767225601
        WHERE token_digest = '${digest("a")}';
      `),
    /ACCOUNT_CLEANUP_TOKEN_TRANSITION_INVALID/u,
  );
});
