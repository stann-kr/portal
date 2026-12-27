import assert from "node:assert/strict";
import test from "node:test";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import type { DrizzleDb } from "@/db/client";
import * as schema from "@/db/schema";
import { resolveUnifiedItemsQuery } from "./unified-items-query";
import { queryInternalUnifiedItems, queryStudentCalendarPage } from "./unified-items-store";

test("통합 일정 store는 source query와 최종 결과 모두에 기간·개수 상한을 적용한다", async (context) => {
  const selectStatements: string[] = [];
  const sqlite = new Database(":memory:", {
    verbose: (statement) => {
      if (typeof statement === "string" && /^select\b/iu.test(statement.trim())) {
        selectStatements.push(statement);
      }
    },
  });
  context.after(() => sqlite.close());
  sqlite.exec(`
    CREATE TABLE profiles (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      display_name TEXT,
      role TEXT NOT NULL,
      created_at INTEGER
    );
    CREATE TABLE calendar_events (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      title TEXT NOT NULL,
      start_time INTEGER NOT NULL,
      end_time INTEGER,
      description TEXT,
      group_event_id TEXT,
      created_at INTEGER
    );
    CREATE TABLE lessons (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL,
      scheduled_at INTEGER NOT NULL,
      google_event_id TEXT,
      created_at INTEGER
    );
  `);
  sqlite.prepare("INSERT INTO profiles (id, email, display_name, role) VALUES (?, ?, ?, 'student')")
    .run("student-1", "student@example.com", "학생");
  const insertEvent = sqlite.prepare(
    "INSERT INTO calendar_events (id, user_id, event_type, title, start_time) VALUES (?, 'student-1', 'PRACTICE', ?, ?)",
  );
  const insertLesson = sqlite.prepare(
    "INSERT INTO lessons (id, student_id, scheduled_at) VALUES (?, 'student-1', ?)",
  );
  sqlite.transaction(() => {
    for (let index = 0; index < 80; index += 1) {
      insertEvent.run(`event-${index}`, `연습 ${index}`, 1_775_000_000 + index);
    }
    for (let index = 0; index < 10; index += 1) {
      insertLesson.run(`lesson-${index}`, 1_775_100_000 + index);
    }
    insertEvent.run("outside", "기간 밖", 1_600_000_000);
  })();
  selectStatements.length = 0;

  const query = resolveUnifiedItemsQuery({
    start: "2026-03-01T00:00:00.000Z",
    end: "2026-05-01T00:00:00.000Z",
    types: ["EVENT"],
    limit: 25,
  });
  const items = await queryInternalUnifiedItems(
    drizzle(sqlite, { schema }) as unknown as DrizzleDb,
    "student-1",
    query,
  );

  assert.equal(items.length, 25);
  assert.ok(items.every((entry) => entry.type === "EVENT"));
  assert.ok(items.every((entry) => entry.date >= query.start && entry.date <= query.end));
  assert.ok(!items.some((entry) => entry.id === "outside"));
  assert.equal(selectStatements.length, 3, "학생 수·이력 크기와 무관하게 profile/event/lesson만 조회해야 한다");
  const db = drizzle(sqlite, { schema }) as unknown as DrizzleDb;
  for (let i = 0; i < 121; i++) insertEvent.run(`same-${i}`, "같은 시각", 1_775_000_000);
  const keys = new Set<string>();
  for (let page = 0; page < 6; page++) {
    const result = await queryStudentCalendarPage(db, "student-1", { ...query, limit: 300 }, page);
    for (const entry of result.items) keys.add(entry.id);
    if (!result.truncated) break;
  }
  assert.equal(keys.size, 211);
});

test("과제 피드백 개수는 학생·기간 범위를 유지하고 과제 수 이내의 행으로 조회한다", async (context) => {
  let feedbackSelect = "";
  const sqlite = new Database(":memory:", {
    verbose: (statement) => {
      // 피드백 개수는 과제 조회에 join해 함께 센다(따로 읽는 왕복 없음).
      if (typeof statement === "string" && /^select\b[\s\S]*\b(?:from|join) "feedbacks"/iu.test(statement)) {
        feedbackSelect = statement;
      }
    },
  });
  context.after(() => sqlite.close());
  sqlite.exec(`
    CREATE TABLE profiles (id TEXT PRIMARY KEY, email TEXT NOT NULL, display_name TEXT);
    CREATE TABLE assignment_tasks (id TEXT PRIMARY KEY, student_id TEXT NOT NULL, title TEXT NOT NULL, submission_format TEXT NOT NULL, due_at INTEGER, created_at INTEGER NOT NULL, analysis_form INTEGER NOT NULL DEFAULT 0, closed_at INTEGER);
    CREATE TABLE assignments (id TEXT PRIMARY KEY, student_id TEXT NOT NULL, task_id TEXT, media_url TEXT, text_html TEXT, submitted_at INTEGER, reviewed_at INTEGER);
    CREATE TABLE feedbacks (id TEXT PRIMARY KEY, assignment_id TEXT NOT NULL, time_marker INTEGER, content TEXT NOT NULL);
    INSERT INTO profiles VALUES ('student-1', 'student@example.com', '학생');
    INSERT INTO assignment_tasks (id, student_id, title, submission_format, due_at, created_at) VALUES
      ('task-open', 'student-1', '연습 일지', 'TEXT', 1778100000, 1777000000),
      ('task-submitted', 'student-1', '믹스셋 과제', 'MIX', 1778100000, 1777000000),
      ('task-outside', 'student-1', '지난 과제', 'MIX', 1600000000, 1600000000),
      ('task-other', 'student-2', '다른 학생 과제', 'MIX', 1778100000, 1777000000);
    INSERT INTO assignment_tasks (id, student_id, title, submission_format, due_at, created_at, closed_at) VALUES
      ('task-closed', 'student-1', 'Stann이 완료한 과제', 'TEXT', 1778100000, 1777000000, 1778050000);
    INSERT INTO assignments (id, student_id, task_id, media_url, text_html, submitted_at) VALUES
      ('first', 'student-1', NULL, 'first.mp3', NULL, 1778000000),
      ('second', 'student-1', 'task-submitted', 'second.mp3', NULL, 1778000100),
      ('no-feedback', 'student-1', NULL, NULL, '<p>글</p>', 1778000200),
      ('outside-period', 'student-1', NULL, 'old.mp3', NULL, 1600000000),
      ('other-student', 'student-2', NULL, 'other.mp3', NULL, 1778000000);
  `);
  const insertFeedback = sqlite.prepare(
    "INSERT INTO feedbacks (id, assignment_id, time_marker, content) VALUES (?, ?, 0, '피드백')",
  );
  sqlite.transaction(() => {
    for (const [assignmentId, count] of [
      ["first", 700], ["second", 300], ["outside-period", 5], ["other-student", 5],
    ] as const) {
      for (let index = 0; index < count; index += 1) {
        insertFeedback.run(`${assignmentId}-${index}`, assignmentId);
      }
    }
  })();

  const items = await queryInternalUnifiedItems(
    drizzle(sqlite, { schema }) as unknown as DrizzleDb,
    "student-1",
    resolveUnifiedItemsQuery({ start: "2026-05-01", end: "2026-05-31", types: ["ASSIGNMENT"] }),
  );

  const submissions = items.filter((item) => item.source.entity === "ASSIGNMENT");
  assert.deepEqual(
    Object.fromEntries(submissions.map((item) => [item.id, item.metadata.feedbackCount])),
    { first: 700, second: 300, "no-feedback": 0 },
  );
  // 과제 제출은 과제 제목, 글만 낸 자유 제출은 "글 제출"로 보인다.
  assert.equal(submissions.find((item) => item.id === "second")?.title, "믹스셋 과제");
  assert.equal(submissions.find((item) => item.id === "no-feedback")?.title, "글 제출");
  // 아직 내지 않은 본인 과제만 마감 시각에 놓인다(Stann이 완료한 과제는 일정에 남기지 않는다).
  const openTasks = items.filter((item) => item.source.entity === "ASSIGNMENT_TASK");
  assert.deepEqual(openTasks.map((item) => [item.id, item.subType, item.date.getTime()]), [["task-open", "TASK", 1778100000 * 1000]]);
  assert.ok(feedbackSelect, "피드백 조회가 실행되어야 한다");
  const returnedRows = sqlite.prepare(feedbackSelect).all();
  assert.ok(
    returnedRows.length <= submissions.length,
    `피드백 ${returnedRows.length}행을 전송하지 않고 조회 과제 ${submissions.length}개 이내로 집계해야 한다`,
  );
});

test("통합 일정의 노트는 본문 앞부분만 읽고 HTML 대신 평문 미리보기를 전달한다", async (context) => {
  let noteSelect = "";
  const sqlite = new Database(":memory:", {
    verbose: (statement) => {
      if (typeof statement === "string" && /^select\b[\s\S]*\bfrom "private_notes"/iu.test(statement)) {
        noteSelect = statement;
      }
    },
  });
  context.after(() => sqlite.close());
  sqlite.exec(`
    CREATE TABLE profiles (id TEXT PRIMARY KEY, email TEXT NOT NULL, display_name TEXT);
    CREATE TABLE private_notes (
      id TEXT PRIMARY KEY, student_id TEXT NOT NULL, author_id TEXT NOT NULL, title TEXT NOT NULL,
      content_html TEXT NOT NULL, note_date INTEGER, created_at INTEGER NOT NULL, deleted_at INTEGER, group_id TEXT,
      student_read_only INTEGER NOT NULL DEFAULT 0
    );
    INSERT INTO profiles VALUES ('student-1', 'student@example.com', '학생');
  `);
  const longBody = `<p>첫 문단 &amp; 핵심</p><p>${"긴 기록 ".repeat(5_000)}</p>`;
  sqlite.prepare(
    "INSERT INTO private_notes (id, student_id, author_id, title, content_html, created_at) VALUES ('note-1', 'student-1', 'student-1', '레슨 메모', ?, 1778000000)",
  ).run(longBody);

  const [note] = await queryInternalUnifiedItems(
    drizzle(sqlite, { schema }) as unknown as DrizzleDb,
    "student-1",
    resolveUnifiedItemsQuery({ start: "2026-05-01", end: "2026-05-31", types: ["NOTE"] }),
  );

  assert.equal(note?.type, "NOTE");
  assert.equal("contentHtml" in (note?.metadata ?? {}), false, "노트 HTML 원문을 클라이언트 payload에 싣지 않는다");
  const preview = String(note?.metadata.preview ?? "");
  assert.match(preview, /^첫 문단 & 핵심/u);
  assert.ok(Array.from(preview).length <= 241);
  assert.match(noteSelect, /substr\("(?:private_notes"\.")?content_html", 1, 4096/u, "본문 전체가 아닌 앞부분만 읽는다");
});
