import {
  check,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import {
  DOCUMENT_SERVER_DRAFT_MAX_PAYLOAD_BYTES,
  DOCUMENT_SERVER_DRAFT_RETENTION_SECONDS,
  type DocumentServerDraftOperationType,
  type DocumentServerDraftResultState,
} from "@/lib/document-server-draft-constants";

export const profiles = sqliteTable("profiles", {
  id: text("id").primaryKey(),
  email: text("email").unique().notNull(),
  passwordHash: text("password_hash"),
  displayName: text("display_name"),
  /**
   * 커뮤니티에서 실명 대신 보이는 활동명(디제이명, 0051). null이면 아직 고르지 않아 접속할 때 묻고,
   * 빈 글이면 실명을 그대로 쓰기로 한 것이다. 실명(display_name)은 본인과 관리자 화면에만 남는다.
   */
  nickname: text("nickname"),
  role: text("role").default("student").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).default(
    sql`(strftime('%s', 'now'))`,
  ),
  /**
   * 계정 상태(0032). ACTIVE만 로그인·session·목록에 쓰인다. ARCHIVED는 관리자가 학생 수강을 종료(보관)한 상태로,
   * 기록은 그대로 두고 로그인과 목록·선택지에서만 빠진다(2026-11-18 사용자 결정). 복원하면 ACTIVE로 돌아간다.
   * COMMUNITY는 수강은 끝났지만 커뮤니티에 남은 멤버다(2026-12-31 사용자 결정). 학생 대상 기능에서는 ARCHIVED처럼 빠지고
   * 로그인과 커뮤니티, 본인 지난 기록 읽기만 된다(`requirePortalAuth`를 쓰는 곳만 연다).
   */
  accountStatus: text("account_status", { enum: ["ACTIVE", "COMMUNITY", "ARCHIVED"] }).default("ACTIVE").notNull(),
  /** 수강이 끝난 시각(COMMUNITY·ARCHIVED). ACTIVE면 NULL이다. */
  archivedAt: integer("archived_at", { mode: "timestamp" }),
});

export type AccountDeletionStatus = "ERASING" | "ERASED" | "ALIASED";
export type AccountDeletionInitiatingTokenMode = "PERSISTENT" | "EPHEMERAL";

/**
 * 계정 원문 삭제의 durable receipt. subjectId는 30일 유예 뒤 erasureAlias로
 * 치환되고 NULL이 되며, operation receipt 자체는 exact replay를 위해 남긴다.
 */
export const accountDeletionJobs = sqliteTable(
  "account_deletion_jobs",
  {
    id: text("id").primaryKey(),
    operationId: text("operation_id").notNull(),
    subjectId: text("subject_id"),
    erasureAlias: text("erasure_alias").notNull(),
    initiatingTokenDigest: text("initiating_token_digest").notNull(),
    initiatingTokenMode: text("initiating_token_mode")
      .$type<AccountDeletionInitiatingTokenMode>()
      .notNull(),
    requestHash: text("request_hash").notNull(),
    requestHashVersion: integer("request_hash_version").notNull(),
    status: text("status").$type<AccountDeletionStatus>().notNull(),
    requestedAt: integer("requested_at", { mode: "timestamp" }).notNull(),
    erasedAt: integer("erased_at", { mode: "timestamp" }),
    aliasAfter: integer("alias_after", { mode: "timestamp" }).notNull(),
    aliasedAt: integer("aliased_at", { mode: "timestamp" }),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    uniqueIndex("account_deletion_jobs_operation_unique").on(table.operationId),
    uniqueIndex("account_deletion_jobs_subject_unique").on(table.subjectId),
    uniqueIndex("account_deletion_jobs_alias_unique").on(table.erasureAlias),
    uniqueIndex("account_deletion_jobs_initiating_token_unique").on(
      table.initiatingTokenDigest,
    ),
    index("account_deletion_jobs_due_idx").on(
      table.status,
      table.aliasAfter,
    ),
    check(
      "account_deletion_jobs_identity_check",
      sql`length(${table.id}) > 0 AND length(${table.operationId}) > 0 AND length(${table.erasureAlias}) = 43 AND substr(${table.erasureAlias}, 1, 7) = 'erased:' AND substr(${table.erasureAlias}, 16, 1) = '-' AND substr(${table.erasureAlias}, 21, 1) = '-' AND substr(${table.erasureAlias}, 26, 1) = '-' AND substr(${table.erasureAlias}, 31, 1) = '-' AND length(replace(substr(${table.erasureAlias}, 8), '-', '')) = 32 AND replace(substr(${table.erasureAlias}, 8), '-', '') NOT GLOB '*[^0-9a-f]*' AND substr(${table.erasureAlias}, 22, 1) = '4' AND substr(${table.erasureAlias}, 27, 1) GLOB '[89ab]'`,
    ),
    check(
      "account_deletion_jobs_hash_check",
      sql`length(${table.requestHash}) = 64 AND ${table.requestHash} NOT GLOB '*[^0-9a-f]*' AND ${table.requestHashVersion} = 1`,
    ),
    check(
      "account_deletion_jobs_initiator_check",
      sql`length(${table.initiatingTokenDigest}) = 64 AND ${table.initiatingTokenDigest} NOT GLOB '*[^0-9a-f]*' AND ${table.initiatingTokenMode} IN ('PERSISTENT', 'EPHEMERAL')`,
    ),
    check(
      "account_deletion_jobs_timestamp_check",
      sql`${table.aliasAfter} = ${table.requestedAt} + 2592000 AND ${table.requestedAt} <= ${table.updatedAt}`,
    ),
    check(
      "account_deletion_jobs_state_check",
      sql`(
        ${table.status} = 'ERASING'
        AND ${table.subjectId} IS NOT NULL
        AND length(${table.subjectId}) > 0
        AND ${table.erasedAt} IS NULL
        AND ${table.aliasedAt} IS NULL
        AND ${table.updatedAt} = ${table.requestedAt}
      ) OR (
        ${table.status} = 'ERASED'
        AND ${table.subjectId} IS NOT NULL
        AND length(${table.subjectId}) > 0
        AND ${table.erasedAt} IS NOT NULL
        AND ${table.erasedAt} >= ${table.requestedAt}
        AND ${table.aliasedAt} IS NULL
        AND ${table.updatedAt} = ${table.erasedAt}
      ) OR (
        ${table.status} = 'ALIASED'
        AND ${table.subjectId} IS NULL
        AND ${table.erasedAt} IS NOT NULL
        AND ${table.aliasedAt} IS NOT NULL
        AND ${table.aliasedAt} >= ${table.aliasAfter}
        AND ${table.updatedAt} = ${table.aliasedAt}
      )`,
    ),
  ],
);

export type AccountCleanupTokenStatus = "ACTIVE" | "BOUND" | "ERASED";

/** raw cleanup token은 저장하지 않고 SHA-256 digest만 보존한다. */
export const accountCleanupTokens = sqliteTable(
  "account_cleanup_tokens",
  {
    tokenDigest: text("token_digest").primaryKey(),
    subjectId: text("subject_id"),
    deletionJobId: text("deletion_job_id").references(
      () => accountDeletionJobs.id,
      { onDelete: "restrict" },
    ),
    status: text("status").$type<AccountCleanupTokenStatus>().notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    boundAt: integer("bound_at", { mode: "timestamp" }),
    erasedAt: integer("erased_at", { mode: "timestamp" }),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    index("account_cleanup_tokens_subject_status_idx").on(
      table.subjectId,
      table.status,
    ),
    index("account_cleanup_tokens_job_idx").on(table.deletionJobId),
    check(
      "account_cleanup_tokens_digest_check",
      sql`length(${table.tokenDigest}) = 64 AND ${table.tokenDigest} NOT GLOB '*[^0-9a-f]*'`,
    ),
    check(
      "account_cleanup_tokens_state_check",
      sql`(
        ${table.status} = 'ACTIVE'
        AND ${table.subjectId} IS NOT NULL
        AND length(${table.subjectId}) > 0
        AND ${table.deletionJobId} IS NULL
        AND ${table.boundAt} IS NULL
        AND ${table.erasedAt} IS NULL
        AND ${table.updatedAt} = ${table.createdAt}
      ) OR (
        ${table.status} = 'BOUND'
        AND ${table.subjectId} IS NOT NULL
        AND length(${table.subjectId}) > 0
        AND ${table.deletionJobId} IS NOT NULL
        AND ${table.boundAt} IS NOT NULL
        AND ${table.boundAt} >= ${table.createdAt}
        AND ${table.erasedAt} IS NULL
        AND ${table.updatedAt} = ${table.boundAt}
      ) OR (
        ${table.status} = 'ERASED'
        AND ${table.subjectId} IS NULL
        AND ${table.deletionJobId} IS NOT NULL
        AND ${table.boundAt} IS NOT NULL
        AND ${table.erasedAt} IS NOT NULL
        AND ${table.erasedAt} >= ${table.boundAt}
        AND ${table.updatedAt} = ${table.erasedAt}
      )`,
    ),
  ],
);

/** 공개 URL에는 opaque token만 노출하고 DB에는 digest만 둔다. */
export const calendarFeedTokens = sqliteTable(
  "calendar_feed_tokens",
  {
    ownerId: text("owner_id")
      .primaryKey()
      .references(() => profiles.id, { onDelete: "cascade" }),
    tokenDigest: text("token_digest").unique().notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    check(
      "calendar_feed_tokens_digest_check",
      sql`length(${table.tokenDigest}) = 64 AND ${table.tokenDigest} NOT GLOB '*[^0-9a-f]*'`,
    ),
    check(
      "calendar_feed_tokens_timestamp_check",
      sql`${table.createdAt} <= ${table.updatedAt}`,
    ),
  ],
);

/**
 * 그룹레슨(예: 2:1) 묶음. 과제·커리큘럼·레슨·제출·피드백은 학생별 행 그대로 두고,
 * 그룹은 묶어 보여 주기와 "한 번에 내기", 그룹 노트 공유에만 쓴다(2026-11-15 사용자 결정).
 */
export const lessonGroups = sqliteTable(
  "lesson_groups",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
    /**
     * 해제한 시각. 휴지통에 그룹 노트가 남은 그룹은 행을 지우지 못하므로(노트 FK restrict, 휴지통 30일 보존)
     * 멤버·그룹 캘린더를 풀고 이 칸만 채운다. 목록·새 노트·캘린더 연결에서 빠지고, 마지막 노트를 영구 삭제하면 행도 지운다.
     */
    dissolvedAt: integer("dissolved_at", { mode: "timestamp" }),
  },
  (table) => [
    check(
      "lesson_groups_payload_check",
      sql`length(${table.id}) > 0 AND length(trim(${table.name})) BETWEEN 1 AND 60 AND ${table.createdAt} <= ${table.updatedAt}`,
    ),
  ],
);

/** 학생은 그룹 하나에만 속한다. 학생 계정이 지워지면 멤버십도 함께 지운다. */
export const lessonGroupMembers = sqliteTable(
  "lesson_group_members",
  {
    studentId: text("student_id")
      .primaryKey()
      .references(() => profiles.id, { onDelete: "cascade" }),
    groupId: text("group_id")
      .references(() => lessonGroups.id, { onDelete: "cascade" })
      .notNull(),
    joinedAt: integer("joined_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
  },
  (table) => [index("lesson_group_members_group_idx").on(table.groupId)],
);

export const curriculums = sqliteTable(
  "curriculums",
  {
    id: text("id").primaryKey(),
    studentId: text("student_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    weekNum: integer("week_num").notNull(),
    title: text("title").notNull(),
    isCompleted: integer("is_completed", { mode: "boolean" })
      .default(false)
      .notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).default(
      sql`(strftime('%s', 'now'))`,
    ),
  },
  (table) => [
    index("curriculums_student_week_idx").on(table.studentId, table.weekNum),
  ],
);

export const lessons = sqliteTable(
  "lessons",
  {
    id: text("id").primaryKey(),
    studentId: text("student_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    scheduledAt: integer("scheduled_at", { mode: "timestamp" }).notNull(),
    googleEventId: text("google_event_id"),
    createdAt: integer("created_at", { mode: "timestamp" }).default(
      sql`(strftime('%s', 'now'))`,
    ),
  },
  (table) => [
    index("lessons_student_scheduled_idx").on(
      table.studentId,
      table.scheduledAt,
    ),
  ],
);

export type ExternalCalendarProvider = "GOOGLE" | "ICLOUD";

/** 학생이 직접 연결한 공개 iCal 레슨 캘린더. URL 원문은 AES-GCM으로만 보관한다. */
export const externalCalendarSubscriptions = sqliteTable(
  "external_calendar_subscriptions",
  {
    id: text("id").primaryKey(),
    studentId: text("student_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    provider: text("provider").$type<ExternalCalendarProvider>().notNull(),
    label: text("label").notNull(),
    encryptedUrl: text("encrypted_url").notNull(),
    urlIv: text("url_iv").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
  },
  (table) => [
    uniqueIndex("external_calendar_subscriptions_student_unique").on(table.studentId),
    check(
      "external_calendar_subscriptions_provider_check",
      sql`${table.provider} IN ('GOOGLE', 'ICLOUD')`,
    ),
    check(
      "external_calendar_subscriptions_payload_check",
      sql`length(${table.id}) > 0 AND length(${table.studentId}) > 0 AND length(${table.label}) > 0 AND length(${table.encryptedUrl}) > 0 AND length(${table.urlIv}) > 0`,
    ),
    check(
      "external_calendar_subscriptions_timestamp_check",
      sql`${table.createdAt} <= ${table.updatedAt}`,
    ),
  ],
);

/** 과제 제출 형식. MIX는 믹스셋 링크, TEXT는 글, BOTH는 둘 다 받는다. */
export type AssignmentSubmissionFormat = "MIX" | "TEXT" | "BOTH";

/**
 * 관리자가 학생 한 명에게 지정한 정기 과제 규칙.
 * 회차(assignment_tasks)는 예약 작업 없이 조회할 때 만들어진다.
 * 날짜·시각은 KST 기준 문자열(YYYY-MM-DD, HH:MM)로 보관한다.
 */
export const assignmentRecurrences = sqliteTable(
  "assignment_recurrences",
  {
    id: text("id").primaryKey(),
    studentId: text("student_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    title: text("title").notNull(),
    descriptionHtml: text("description_html").default("").notNull(),
    submissionFormat: text("submission_format")
      .$type<AssignmentSubmissionFormat>()
      .notNull(),
    /** 믹스셋 분석 양식(평점·추천·한줄평·시점 메모). 형식은 MIX로 두고 이 표시만 더한다. */
    analysisForm: integer("analysis_form", { mode: "boolean" }).default(false).notNull(),
    startDate: text("start_date").notNull(),
    intervalWeeks: integer("interval_weeks").default(1).notNull(),
    /** 요일 bit mask. bit 0이 일요일, bit 6이 토요일이다. */
    weekdays: integer("weekdays").notNull(),
    /** 회차 날짜의 마감 시각(KST). 마감 없는 규칙(has_due = 0)에서는 회차 생성 경계로만 쓰고 23:59를 둔다. */
    dueTime: text("due_time").notNull(),
    /** 0이면 마감 없는 정기 과제: 회차의 due_at을 비운다(0042, 2026-11-27 사용자 요청). */
    hasDue: integer("has_due", { mode: "boolean" }).default(true).notNull(),
    endDate: text("end_date"),
    maxOccurrences: integer("max_occurrences"),
    pausedAt: integer("paused_at", { mode: "timestamp" }),
    createdById: text("created_by_id").references(() => profiles.id, {
      onDelete: "set null",
    }),
    version: integer("version").default(1).notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
  },
  (table) => [
    index("assignment_recurrences_student_idx").on(table.studentId),
    check(
      "assignment_recurrences_format_check",
      sql`${table.submissionFormat} IN ('MIX', 'TEXT', 'BOTH')`,
    ),
    check(
      "assignment_recurrences_analysis_form_check",
      sql`${table.analysisForm} IN (0, 1) AND (${table.analysisForm} = 0 OR ${table.submissionFormat} = 'MIX')`,
    ),
    check(
      "assignment_recurrences_has_due_check",
      sql`${table.hasDue} IN (0, 1) AND (${table.hasDue} = 1 OR ${table.dueTime} = '23:59')`,
    ),
    check(
      "assignment_recurrences_schedule_check",
      sql`length(${table.title}) > 0 AND length(${table.startDate}) = 10 AND length(${table.dueTime}) = 5 AND ${table.intervalWeeks} BETWEEN 1 AND 12 AND ${table.weekdays} BETWEEN 1 AND 127 AND (${table.endDate} IS NULL OR (length(${table.endDate}) = 10 AND ${table.endDate} >= ${table.startDate})) AND (${table.maxOccurrences} IS NULL OR ${table.maxOccurrences} BETWEEN 1 AND 520) AND ${table.version} >= 1`,
    ),
  ],
);

/** 관리자가 낸 과제. 정기 과제 회차는 recurrence_id와 occurrence_date로 한 번만 만든다. */
export const assignmentTasks = sqliteTable(
  "assignment_tasks",
  {
    id: text("id").primaryKey(),
    studentId: text("student_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    recurrenceId: text("recurrence_id").references(
      () => assignmentRecurrences.id,
      { onDelete: "set null" },
    ),
    occurrenceDate: text("occurrence_date"),
    title: text("title").notNull(),
    descriptionHtml: text("description_html").default("").notNull(),
    submissionFormat: text("submission_format")
      .$type<AssignmentSubmissionFormat>()
      .notNull(),
    /** 믹스셋 분석 양식. 정기 과제 회차는 규칙의 값을 그대로 받는다. */
    analysisForm: integer("analysis_form", { mode: "boolean" }).default(false).notNull(),
    dueAt: integer("due_at", { mode: "timestamp" }),
    /**
     * 관리자가 제출 없이 끝낸 시각(완료 처리). 완료된 과제는 학생이 제출할 수 없고,
     * 마감 지남·아직 안 냄·홈 할 일·캘린더에서 빠진다. 다시 열면 NULL로 돌아간다.
     */
    closedAt: integer("closed_at", { mode: "timestamp" }),
    createdById: text("created_by_id").references(() => profiles.id, {
      onDelete: "set null",
    }),
    version: integer("version").default(1).notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
  },
  (table) => [
    index("assignment_tasks_student_due_idx").on(table.studentId, table.dueAt),
    uniqueIndex("assignment_tasks_occurrence_unique").on(
      table.recurrenceId,
      table.occurrenceDate,
    ),
    check(
      "assignment_tasks_format_check",
      sql`${table.submissionFormat} IN ('MIX', 'TEXT', 'BOTH')`,
    ),
    check(
      "assignment_tasks_analysis_form_check",
      sql`${table.analysisForm} IN (0, 1) AND (${table.analysisForm} = 0 OR ${table.submissionFormat} = 'MIX')`,
    ),
    check(
      "assignment_tasks_payload_check",
      sql`length(${table.title}) > 0 AND ${table.version} >= 1 AND (${table.occurrenceDate} IS NULL OR length(${table.occurrenceDate}) = 10)`,
    ),
  ],
);

/**
 * 관리자가 지운 정기 과제 회차의 날짜. 회차는 조회 때 만들어지므로, 지운 날짜를 남겨
 * 같은 회차가 다시 만들어지지 않게 한다. 규칙을 지우면 함께 지워진다.
 */
export const assignmentOccurrenceSkips = sqliteTable(
  "assignment_occurrence_skips",
  {
    recurrenceId: text("recurrence_id")
      .references(() => assignmentRecurrences.id, { onDelete: "cascade" })
      .notNull(),
    occurrenceDate: text("occurrence_date").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.recurrenceId, table.occurrenceDate] }),
    check("assignment_occurrence_skips_date_check", sql`length(${table.occurrenceDate}) = 10`),
  ],
);

/**
 * 학생 제출. task_id가 없으면 기존 자유 제출이다.
 * 믹스셋 링크(media_url)와 글(text_html) 중 하나 이상이 있어야 한다.
 */
export const assignments = sqliteTable(
  "assignments",
  {
    id: text("id").primaryKey(),
    studentId: text("student_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    taskId: text("task_id").references(() => assignmentTasks.id, {
      onDelete: "set null",
    }),
    mediaUrl: text("media_url"),
    textHtml: text("text_html"),
    /** 믹스셋 분석 양식 제출(JSON: 평점·추천·한줄평·시점 메모). 분석 과제가 아니면 null. */
    analysisJson: text("analysis_json"),
    submittedAt: integer("submitted_at", { mode: "timestamp" }).default(
      sql`(strftime('%s', 'now'))`,
    ),
    updatedAt: integer("updated_at", { mode: "timestamp" }),
    /** Stann이 피드백 없이 "확인함"으로 표시한 시각. 표시되면 학생은 수정·삭제할 수 없다. */
    reviewedAt: integer("reviewed_at", { mode: "timestamp" }),
  },
  (table) => [
    uniqueIndex("assignments_task_unique").on(table.taskId),
    index("assignments_student_submitted_idx").on(
      table.studentId,
      table.submittedAt,
    ),
    check(
      "assignments_content_check",
      sql`(${table.mediaUrl} IS NOT NULL AND length(${table.mediaUrl}) > 0) OR (${table.textHtml} IS NOT NULL AND length(${table.textHtml}) > 0)`,
    ),
    check(
      "assignments_analysis_json_check",
      sql`${table.analysisJson} IS NULL OR (json_valid(${table.analysisJson}) AND length(${table.analysisJson}) <= 100000)`,
    ),
  ],
);

/** time_marker가 없으면 글 제출이나 과제 전체에 대한 피드백이다. time_marker_end가 있으면 시작~끝 구간 피드백이다(0041). */
export const feedbacks = sqliteTable(
  "feedbacks",
  {
    id: text("id").primaryKey(),
    assignmentId: text("assignment_id")
      .references(() => assignments.id, { onDelete: "cascade" })
      .notNull(),
    timeMarker: integer("time_marker"),
    /** 구간 끝(초). 시작(time_marker)이 있을 때만, 시작보다 뒤여야 한다(0041). */
    timeMarkerEnd: integer("time_marker_end"),
    content: text("content").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).default(
      sql`(strftime('%s', 'now'))`,
    ),
    /** 마지막으로 고친 시각. 고친 적이 없으면 NULL이고 학생 화면에 "수정됨"을 보이지 않는다. */
    updatedAt: integer("updated_at", { mode: "timestamp" }),
  },
  (table) => [
    index("feedbacks_assignment_idx").on(table.assignmentId),
    check(
      "feedbacks_time_marker_check",
      sql`${table.timeMarker} IS NULL OR ${table.timeMarker} >= 0`,
    ),
    check(
      "feedbacks_time_marker_end_check",
      sql`${table.timeMarkerEnd} IS NULL OR (typeof(${table.timeMarkerEnd}) = 'integer' AND ${table.timeMarker} IS NOT NULL AND ${table.timeMarkerEnd} > ${table.timeMarker})`,
    ),
  ],
);

export const categories = sqliteTable("categories", {
  id: text("id").primaryKey(),
  slug: text("slug").unique().notNull(),
  name: text("name").notNull(),
  description: text("description"),
  sortOrder: integer("sort_order").default(0).notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).default(
    sql`(strftime('%s', 'now'))`,
  ),
});

export type DocumentResourceType =
  | "PRIVATE_NOTE"
  | "COMMUNITY_POST"
  | "QNA_THREAD";
export type DocumentOperationType =
  | "CREATE"
  | "UPDATE"
  | "SET_PIN"
  | "APPEND_REPLY"
  | "SET_STATUS"
  | "TRASH"
  | "RESTORE_TRASH"
  | "RESTORE_REVISION"
  | "PURGE";

/** 원문과 분리된 문서 mutation receipt. row는 schema trigger로 불변이다. */
export const documentOperationLedger = sqliteTable(
  "document_operation_ledger",
  {
    id: text("id").primaryKey(),
    operationId: text("operation_id").notNull(),
    actorId: text("actor_id").notNull(),
    subjectId: text("subject_id").notNull(),
    resourceType: text("resource_type").$type<DocumentResourceType>().notNull(),
    operationType: text("operation_type").$type<DocumentOperationType>().notNull(),
    resourceId: text("resource_id").notNull(),
    requestHash: text("request_hash").notNull(),
    requestHashVersion: integer("request_hash_version").notNull(),
    resultRevision: integer("result_revision").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    uniqueIndex("document_operation_ledger_actor_operation_unique").on(
      table.actorId,
      table.operationId,
    ),
    index("document_operation_ledger_resource_created_idx").on(
      table.resourceType,
      table.resourceId,
      table.createdAt,
    ),
    check(
      "document_operation_ledger_resource_type_check",
      sql`${table.resourceType} IN ('PRIVATE_NOTE', 'COMMUNITY_POST', 'QNA_THREAD')`,
    ),
    check(
      "document_operation_ledger_operation_type_check",
      sql`${table.operationType} IN ('CREATE', 'UPDATE', 'SET_PIN', 'APPEND_REPLY', 'SET_STATUS', 'TRASH', 'RESTORE_TRASH', 'RESTORE_REVISION', 'PURGE')`,
    ),
    check(
      "document_operation_ledger_resource_operation_check",
      sql`(
        ${table.resourceType} = 'PRIVATE_NOTE'
        AND ${table.operationType} IN ('CREATE', 'UPDATE', 'TRASH', 'RESTORE_TRASH', 'RESTORE_REVISION', 'PURGE')
      ) OR (
        ${table.resourceType} = 'COMMUNITY_POST'
        AND ${table.operationType} IN ('CREATE', 'UPDATE', 'SET_PIN', 'TRASH', 'RESTORE_TRASH', 'RESTORE_REVISION', 'PURGE')
      ) OR (
        ${table.resourceType} = 'QNA_THREAD'
        AND ${table.operationType} IN ('CREATE', 'APPEND_REPLY', 'SET_STATUS', 'TRASH', 'RESTORE_TRASH', 'PURGE')
      )`,
    ),
    check(
      "document_operation_ledger_nonempty_ids_check",
      sql`length(${table.operationId}) > 0 AND length(${table.actorId}) > 0 AND length(${table.subjectId}) > 0 AND length(${table.resourceId}) > 0`,
    ),
    check(
      "document_operation_ledger_request_hash_check",
      sql`length(${table.requestHash}) = 64 AND ${table.requestHashVersion} >= 1`,
    ),
    check(
      "document_operation_ledger_result_revision_check",
      sql`${table.resultRevision} >= 1`,
    ),
  ],
);

/** 본문 purge 뒤에도 과거 resource ID 재점유를 막는 최소 tombstone. */
export const documentTombstones = sqliteTable(
  "document_tombstones",
  {
    resourceType: text("resource_type").$type<DocumentResourceType>().notNull(),
    resourceId: text("resource_id").notNull(),
    subjectId: text("subject_id").notNull(),
    ownerId: text("owner_id").notNull(),
    sourceCreatedAt: integer("source_created_at", { mode: "timestamp" }),
    sourceVersion: integer("source_version").notNull(),
    purgedAt: integer("purged_at", { mode: "timestamp" }).notNull(),
    purgedById: text("purged_by_id"),
    /** 지운 그룹 노트의 그룹(0030). PURGED 응답을 지금 멤버에게만 준다. 그룹 해제 뒤에도 남는 기록이라 FK는 두지 않는다. */
    groupId: text("group_id"),
  },
  (table) => [
    primaryKey({ columns: [table.resourceType, table.resourceId] }),
    index("document_tombstones_subject_purged_idx").on(
      table.resourceType,
      table.subjectId,
      table.purgedAt,
    ),
    check(
      "document_tombstones_resource_type_check",
      sql`${table.resourceType} IN ('PRIVATE_NOTE', 'COMMUNITY_POST', 'QNA_THREAD')`,
    ),
    check(
      "document_tombstones_nonempty_ids_check",
      sql`length(${table.resourceId}) > 0 AND length(${table.subjectId}) > 0 AND length(${table.ownerId}) > 0`,
    ),
    check(
      "document_tombstones_source_version_check",
      sql`${table.sourceVersion} >= 1`,
    ),
  ],
);

/** D1 batch에서 0-row conditional DML을 오류로 승격하는 fail-closed sentinel. */
export const documentBatchAbortGuard = sqliteTable(
  "document_batch_abort_guard",
  {
    reason: text("reason").notNull(),
  },
);

export type DocumentServerDraftKind =
  | "note"
  | "community-post"
  | "qna-thread"
  | "qna-reply"
  | "guide-page";

/** 계정·문서 namespace별 최신 서버 초안. 계정 삭제 시 원문을 즉시 cascade한다. */
export const documentServerDrafts = sqliteTable(
  "document_server_drafts",
  {
    ownerId: text("owner_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    sourceKey: text("source_key").notNull(),
    documentKind: text("document_kind").$type<DocumentServerDraftKind>().notNull(),
    contextId: text("context_id").notNull(),
    payloadJson: text("payload_json").notNull(),
    payloadHash: text("payload_hash").notNull(),
    draftVersion: integer("draft_version").notNull(),
    baseResourceVersion: integer("base_resource_version"),
    writerDeviceId: text("writer_device_id").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.ownerId, table.sourceKey] }),
    index("document_server_drafts_owner_updated_idx").on(
      table.ownerId,
      table.updatedAt,
    ),
    index("document_server_drafts_expires_idx").on(table.expiresAt),
    check(
      "document_server_drafts_kind_check",
      sql`${table.documentKind} IN ('note', 'community-post', 'qna-thread', 'qna-reply', 'guide-page')`,
    ),
    check(
      "document_server_drafts_identity_check",
      sql`length(${table.ownerId}) > 0 AND length(${table.sourceKey}) > 0 AND length(${table.contextId}) > 0 AND length(${table.writerDeviceId}) > 0`,
    ),
    check(
      "document_server_drafts_payload_check",
      sql`json_valid(${table.payloadJson}) AND json_type(${table.payloadJson}) = 'object' AND length(CAST(${table.payloadJson} AS BLOB)) <= ${sql.raw(String(DOCUMENT_SERVER_DRAFT_MAX_PAYLOAD_BYTES))} AND length(${table.payloadHash}) = 64`,
    ),
    check(
      "document_server_drafts_version_check",
      sql`${table.draftVersion} >= 1 AND (${table.baseResourceVersion} IS NULL OR ${table.baseResourceVersion} >= 1)`,
    ),
    check(
      "document_server_drafts_timestamp_check",
      sql`${table.createdAt} <= ${table.updatedAt} AND ${table.expiresAt} = ${table.updatedAt} + ${sql.raw(String(DOCUMENT_SERVER_DRAFT_RETENTION_SECONDS))}`,
    ),
  ],
);

/** 재전송 판정을 위한 원문 없는 30일 server-draft operation receipt. */
export const documentServerDraftOperations = sqliteTable(
  "document_server_draft_operations",
  {
    ownerId: text("owner_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    operationId: text("operation_id").notNull(),
    sourceKey: text("source_key").notNull(),
    operationType: text("operation_type")
      .$type<DocumentServerDraftOperationType>()
      .notNull(),
    requestHash: text("request_hash").notNull(),
    requestHashVersion: integer("request_hash_version").notNull(),
    resultVersion: integer("result_version").notNull(),
    resultState: text("result_state")
      .$type<DocumentServerDraftResultState>()
      .notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.ownerId, table.operationId] }),
    index("document_server_draft_operations_source_created_idx").on(
      table.ownerId,
      table.sourceKey,
      table.createdAt,
    ),
    index("document_server_draft_operations_expires_idx").on(table.expiresAt),
    check(
      "document_server_draft_operations_type_check",
      sql`${table.operationType} IN ('UPSERT', 'DISCARD')`,
    ),
    check(
      "document_server_draft_operations_state_check",
      sql`${table.resultState} IN ('PRESENT', 'DISCARDED') AND ((${table.operationType} = 'UPSERT' AND ${table.resultState} = 'PRESENT' AND ${table.resultVersion} >= 1) OR (${table.operationType} = 'DISCARD' AND ${table.resultState} = 'DISCARDED' AND ${table.resultVersion} >= 0))`,
    ),
    check(
      "document_server_draft_operations_identity_check",
      sql`length(${table.ownerId}) > 0 AND length(${table.operationId}) > 0 AND length(${table.sourceKey}) > 0`,
    ),
    check(
      "document_server_draft_operations_hash_check",
      sql`length(${table.requestHash}) = 64 AND ${table.requestHashVersion} >= 1`,
    ),
    check(
      "document_server_draft_operations_timestamp_check",
      sql`${table.expiresAt} = ${table.createdAt} + ${sql.raw(String(DOCUMENT_SERVER_DRAFT_RETENTION_SECONDS))}`,
    ),
  ],
);

export const privateNotes = sqliteTable(
  "private_notes",
  {
    id: text("id").primaryKey(),
    studentId: text("student_id")
      .references(() => profiles.id, { onDelete: "restrict" })
      .notNull(),
    authorId: text("author_id")
      .references(() => profiles.id, { onDelete: "restrict" })
      .notNull(),
    /**
     * 그룹 노트면 그룹 id. 이때 열람·편집 권한은 관리자와 현재 그룹 멤버가 갖고 student_id로 정하지 않는다.
     * 노트가 남아 있는 그룹은 지울 수 없다(restrict).
     */
    groupId: text("group_id").references(() => lessonGroups.id, {
      onDelete: "restrict",
    }),
    title: text("title").notNull(),
    contentHtml: text("content_html").notNull(),
    /** 사용자가 지정한 노트 날짜. 없으면 createdAt fallback. */
    noteDate: integer("note_date", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
    version: integer("version").default(1).notNull(),
    /**
     * 관리자가 학생 편집을 막았는지(0036, 2026-11-23 사용자 결정). 기본은 함께 쓰기(false).
     * true면 작성자가 아닌 학생(개인 노트의 그 학생, 그룹 노트의 멤버)은 읽기만 한다. 학생이 만든 노트에는 쓰지 않는다.
     */
    studentReadOnly: integer("student_read_only", { mode: "boolean" }).default(false).notNull(),
    deletedAt: integer("deleted_at", { mode: "timestamp" }),
    deletedById: text("deleted_by_id").references(() => profiles.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("private_notes_student_deleted_created_idx").on(
      table.studentId,
      table.deletedAt,
      table.createdAt,
    ),
    index("private_notes_deleted_at_idx").on(table.deletedAt),
    index("private_notes_group_deleted_created_idx").on(
      table.groupId,
      table.deletedAt,
      table.createdAt,
    ),
    check("private_notes_version_check", sql`${table.version} >= 1`),
    check(
      "private_notes_deleted_actor_check",
      sql`${table.deletedAt} IS NOT NULL OR ${table.deletedById} IS NULL`,
    ),
  ],
);

export type PrivateNoteRevisionChangeType =
  | "BASELINE"
  | "CREATE"
  | "UPDATE"
  | "RESTORE_REVISION"
  | "TRASH"
  | "RESTORE_TRASH";

/** private note의 append-only full snapshot history. */
export const privateNoteRevisions = sqliteTable(
  "private_note_revisions",
  {
    id: text("id").primaryKey(),
    noteId: text("note_id")
      .references(() => privateNotes.id, { onDelete: "cascade" })
      .notNull(),
    revisionNumber: integer("revision_number").notNull(),
    changeType: text("change_type").$type<PrivateNoteRevisionChangeType>().notNull(),
    title: text("title").notNull(),
    contentHtml: text("content_html").notNull(),
    noteDate: integer("note_date", { mode: "timestamp" }),
    deletedAt: integer("deleted_at", { mode: "timestamp" }),
    snapshotHash: text("snapshot_hash"),
    snapshotHashVersion: integer("snapshot_hash_version"),
    /** 이 버전을 저장한 사람(작업 영수증의 actor와 같다 — trigger가 확인한다). */
    actorId: text("actor_id"),
    /**
     * 공동 편집 저장에서 room이 연결 토큰으로 기록한 실제 편집자 profile id JSON 배열(0036). 이력 화면은 이 이름을 보이고,
     * 없으면(혼자 저장·0036 이전 버전) actor_id를 보인다. 저장 담당이 다른 사람이어도 편집자가 맞게 남는다.
     */
    contributorIds: text("contributor_ids"),
    restoredFromRevision: integer("restored_from_revision"),
    operationRecordId: text("operation_record_id").references(
      () => documentOperationLedger.id,
      { onDelete: "restrict" },
    ),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    uniqueIndex("private_note_revisions_note_number_unique").on(
      table.noteId,
      table.revisionNumber,
    ),
    uniqueIndex("private_note_revisions_operation_unique").on(
      table.operationRecordId,
    ),
    index("private_note_revisions_note_created_idx").on(
      table.noteId,
      table.createdAt,
    ),
    check(
      "private_note_revisions_number_check",
      sql`${table.revisionNumber} >= 1`,
    ),
    check(
      "private_note_revisions_change_type_check",
      sql`${table.changeType} IN ('BASELINE', 'CREATE', 'UPDATE', 'RESTORE_REVISION', 'TRASH', 'RESTORE_TRASH')`,
    ),
    check(
      "private_note_revisions_identity_check",
      sql`(
        ${table.changeType} = 'BASELINE'
        AND ${table.revisionNumber} = 1
        AND ${table.actorId} IS NULL
        AND ${table.snapshotHash} IS NULL
        AND ${table.snapshotHashVersion} IS NULL
        AND ${table.operationRecordId} IS NULL
      ) OR (
        ${table.changeType} <> 'BASELINE'
        AND ${table.actorId} IS NOT NULL
        AND length(${table.actorId}) > 0
        AND ${table.snapshotHash} IS NOT NULL
        AND length(${table.snapshotHash}) = 64
        AND ${table.snapshotHashVersion} IS NOT NULL
        AND ${table.snapshotHashVersion} >= 1
        AND ${table.operationRecordId} IS NOT NULL
      )`,
    ),
    check(
      "private_note_revisions_initial_number_check",
      sql`(
        ${table.changeType} IN ('CREATE', 'BASELINE')
        AND ${table.revisionNumber} = 1
      ) OR (
        ${table.changeType} NOT IN ('CREATE', 'BASELINE')
        AND ${table.revisionNumber} > 1
      )`,
    ),
    check(
      "private_note_revisions_deleted_state_check",
      sql`(
        ${table.changeType} = 'TRASH'
        AND ${table.deletedAt} IS NOT NULL
      ) OR (
        ${table.changeType} <> 'TRASH'
        AND ${table.deletedAt} IS NULL
      )`,
    ),
    check(
      "private_note_revisions_restore_source_check",
      sql`(
        ${table.changeType} = 'RESTORE_REVISION'
        AND ${table.restoredFromRevision} IS NOT NULL
        AND ${table.restoredFromRevision} >= 1
      ) OR (
        ${table.changeType} <> 'RESTORE_REVISION'
        AND ${table.restoredFromRevision} IS NULL
      )`,
    ),
  ],
);

/**
 * Phase 3: boardType으로 게시판 유형 분리.
 * - ANNOUNCEMENT: 공지 (Admin 전용 작성, 아코디언 UI)
 * - GENERAL: 자유 게시판 (카테고리별 스레드)
 * - FEEDBACK: 믹스셋 공유 (R2 오디오 업로드 + 인라인 플레이어)
 * category 컬럼은 GENERAL 타입 하위 분류용으로 유지.
 */
export type BoardType = "ANNOUNCEMENT" | "GENERAL" | "FEEDBACK";

export type MediaPurpose =
  | "COMMUNITY_POST_AUDIO"
  | "QNA_ATTACHMENT"
  | "DOCUMENT_IMAGE";
export type MediaObjectState =
  | "PENDING_UPLOAD"
  | "SEALING"
  | "READY"
  | "ATTACHED"
  | "PENDING_DELETE"
  | "DELETED";
export type MediaResourceType = "COMMUNITY_POST" | "QNA_REPLY" | "PRIVATE_NOTE";
export type MediaDeletionReason =
  | "ABANDONED_UPLOAD"
  | "EXPIRED_UNATTACHED"
  | "UPLOAD_STAGING_EXPIRED"
  | "RESOURCE_PURGED"
  | "ACCOUNT_DELETION"
  | "UPLOAD_VERIFICATION_FAILED"
  | "ADMIN_CLEANUP";

/** R2 object의 소유권, 검증 상태, 문서 귀속을 D1에 보존한다. */
export const mediaObjects = sqliteTable(
  "media_objects",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id").references(() => profiles.id, {
      onDelete: "set null",
    }),
    purpose: text("purpose").$type<MediaPurpose>().notNull(),
    objectKey: text("object_key").unique().notNull(),
    uploadObjectKey: text("upload_object_key").unique().notNull(),
    state: text("state").$type<MediaObjectState>().notNull(),
    sealLeaseId: text("seal_lease_id"),
    sealLeaseExpiresAt: integer("seal_lease_expires_at", {
      mode: "timestamp",
    }),
    expectedContentType: text("expected_content_type").notNull(),
    expectedSizeBytes: integer("expected_size_bytes").notNull(),
    actualSizeBytes: integer("actual_size_bytes"),
    etag: text("etag"),
    draftOperationId: text("draft_operation_id").notNull(),
    resourceType: text("resource_type").$type<MediaResourceType>(),
    resourceId: text("resource_id"),
    uploadExpiresAt: integer("upload_expires_at", { mode: "timestamp" }).notNull(),
    readyAt: integer("ready_at", { mode: "timestamp" }),
    attachedAt: integer("attached_at", { mode: "timestamp" }),
    deleteRequestedAt: integer("delete_requested_at", { mode: "timestamp" }),
    deletedAt: integer("deleted_at", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    index("media_objects_owner_state_updated_idx").on(
      table.ownerId,
      table.state,
      table.updatedAt,
    ),
    index("media_objects_state_upload_expiry_idx").on(
      table.state,
      table.uploadExpiresAt,
    ),
    index("media_objects_resource_idx").on(table.resourceType, table.resourceId),
    check(
      "media_objects_purpose_check",
      sql`${table.purpose} IN ('COMMUNITY_POST_AUDIO', 'QNA_ATTACHMENT', 'DOCUMENT_IMAGE')`,
    ),
    check(
      "media_objects_state_check",
      sql`${table.state} IN ('PENDING_UPLOAD', 'SEALING', 'READY', 'ATTACHED', 'PENDING_DELETE', 'DELETED')`,
    ),
    check(
      "media_objects_identity_check",
      sql`length(${table.id}) > 0 AND length(${table.objectKey}) > 0 AND length(${table.uploadObjectKey}) > 0 AND length(${table.draftOperationId}) > 0`,
    ),
    check(
      "media_objects_key_check",
      sql`(
        ${table.purpose} = 'COMMUNITY_POST_AUDIO'
        AND ${table.uploadObjectKey} = 'media-upload/community-post-audio/' || ${table.id}
        AND length(${table.objectKey}) = 63
        AND substr(${table.objectKey}, 1, 27) = 'media/community-post-audio/'
        AND substr(${table.objectKey}, 36, 1) = '-'
        AND substr(${table.objectKey}, 41, 1) = '-'
        AND substr(${table.objectKey}, 46, 1) = '-'
        AND substr(${table.objectKey}, 51, 1) = '-'
        AND length(replace(substr(${table.objectKey}, 28), '-', '')) = 32
        AND replace(substr(${table.objectKey}, 28), '-', '') NOT GLOB '*[^0-9a-f]*'
        AND substr(${table.objectKey}, 42, 1) = '4'
        AND substr(${table.objectKey}, 47, 1) GLOB '[89ab]'
        AND ${table.objectKey} <> 'media/community-post-audio/' || ${table.id}
      ) OR (
        ${table.purpose} = 'QNA_ATTACHMENT'
        AND ${table.uploadObjectKey} = 'media-upload/qna-attachment/' || ${table.id}
        AND length(${table.objectKey}) = 57
        AND substr(${table.objectKey}, 1, 21) = 'media/qna-attachment/'
        AND substr(${table.objectKey}, 30, 1) = '-'
        AND substr(${table.objectKey}, 35, 1) = '-'
        AND substr(${table.objectKey}, 40, 1) = '-'
        AND substr(${table.objectKey}, 45, 1) = '-'
        AND length(replace(substr(${table.objectKey}, 22), '-', '')) = 32
        AND replace(substr(${table.objectKey}, 22), '-', '') NOT GLOB '*[^0-9a-f]*'
        AND substr(${table.objectKey}, 36, 1) = '4'
        AND substr(${table.objectKey}, 41, 1) GLOB '[89ab]'
        AND ${table.objectKey} <> 'media/qna-attachment/' || ${table.id}
      ) OR (
        ${table.purpose} = 'DOCUMENT_IMAGE'
        AND ${table.uploadObjectKey} = 'media-upload/document-image/' || ${table.id}
        AND length(${table.objectKey}) = 57
        AND substr(${table.objectKey}, 1, 21) = 'media/document-image/'
        AND substr(${table.objectKey}, 30, 1) = '-'
        AND substr(${table.objectKey}, 35, 1) = '-'
        AND substr(${table.objectKey}, 40, 1) = '-'
        AND substr(${table.objectKey}, 45, 1) = '-'
        AND length(replace(substr(${table.objectKey}, 22), '-', '')) = 32
        AND replace(substr(${table.objectKey}, 22), '-', '') NOT GLOB '*[^0-9a-f]*'
        AND substr(${table.objectKey}, 36, 1) = '4'
        AND substr(${table.objectKey}, 41, 1) GLOB '[89ab]'
        AND ${table.objectKey} <> 'media/document-image/' || ${table.id}
      )`,
    ),
    check(
      "media_objects_size_check",
      sql`${table.expectedSizeBytes} > 0 AND (${table.actualSizeBytes} IS NULL OR ${table.actualSizeBytes} > 0)`,
    ),
    check(
      "media_objects_resource_type_check",
      sql`${table.resourceType} IS NULL OR ${table.resourceType} IN ('COMMUNITY_POST', 'QNA_REPLY', 'PRIVATE_NOTE')`,
    ),
    check(
      "media_objects_resource_pair_check",
      sql`(${table.resourceType} IS NULL AND ${table.resourceId} IS NULL) OR (${table.resourceType} IS NOT NULL AND ${table.resourceId} IS NOT NULL AND length(${table.resourceId}) > 0)`,
    ),
    check(
      "media_objects_state_payload_check",
      sql`(
        ${table.state} = 'PENDING_UPLOAD'
        AND ${table.ownerId} IS NOT NULL
        AND ${table.sealLeaseId} IS NULL
        AND ${table.sealLeaseExpiresAt} IS NULL
        AND ${table.actualSizeBytes} IS NULL
        AND ${table.readyAt} IS NULL
        AND ${table.resourceType} IS NULL
        AND ${table.attachedAt} IS NULL
        AND ${table.deleteRequestedAt} IS NULL
        AND ${table.deletedAt} IS NULL
      ) OR (
        ${table.state} = 'SEALING'
        AND ${table.ownerId} IS NOT NULL
        AND ${table.sealLeaseId} IS NOT NULL
        AND length(${table.sealLeaseId}) > 0
        AND ${table.sealLeaseExpiresAt} IS NOT NULL
        AND ${table.sealLeaseExpiresAt} > ${table.updatedAt}
        AND ${table.actualSizeBytes} IS NULL
        AND ${table.readyAt} IS NULL
        AND ${table.resourceType} IS NULL
        AND ${table.attachedAt} IS NULL
        AND ${table.deleteRequestedAt} IS NULL
        AND ${table.deletedAt} IS NULL
      ) OR (
        ${table.state} = 'READY'
        AND ${table.ownerId} IS NOT NULL
        AND ${table.sealLeaseId} IS NULL
        AND ${table.sealLeaseExpiresAt} IS NULL
        AND ${table.actualSizeBytes} IS NOT NULL
        AND ${table.readyAt} IS NOT NULL
        AND ${table.resourceType} IS NULL
        AND ${table.attachedAt} IS NULL
        AND ${table.deleteRequestedAt} IS NULL
        AND ${table.deletedAt} IS NULL
      ) OR (
        ${table.state} = 'ATTACHED'
        AND ${table.ownerId} IS NOT NULL
        AND ${table.sealLeaseId} IS NULL
        AND ${table.sealLeaseExpiresAt} IS NULL
        AND ${table.actualSizeBytes} IS NOT NULL
        AND ${table.readyAt} IS NOT NULL
        AND ${table.resourceType} IS NOT NULL
        AND ${table.attachedAt} IS NOT NULL
        AND ${table.deleteRequestedAt} IS NULL
        AND ${table.deletedAt} IS NULL
      ) OR (
        ${table.state} = 'PENDING_DELETE'
        AND ${table.sealLeaseId} IS NULL
        AND ${table.sealLeaseExpiresAt} IS NULL
        AND ${table.deleteRequestedAt} IS NOT NULL
        AND ${table.deletedAt} IS NULL
      ) OR (
        ${table.state} = 'DELETED'
        AND ${table.sealLeaseId} IS NULL
        AND ${table.sealLeaseExpiresAt} IS NULL
        AND ${table.deleteRequestedAt} IS NOT NULL
        AND ${table.deletedAt} IS NOT NULL
      )`,
    ),
    check(
      "media_objects_timestamp_check",
      sql`${table.createdAt} <= ${table.updatedAt} AND ${table.createdAt} < ${table.uploadExpiresAt}`,
    ),
  ],
);

/** DB commit 뒤 R2 삭제가 누락되지 않도록 하는 durable outbox. */
export const mediaDeletionOutbox = sqliteTable(
  "media_deletion_outbox",
  {
    id: text("id").primaryKey(),
    mediaObjectId: text("media_object_id")
      .references(() => mediaObjects.id, { onDelete: "restrict" })
      .notNull(),
    objectKey: text("object_key").notNull(),
    reason: text("reason").$type<MediaDeletionReason>().notNull(),
    notBefore: integer("not_before", { mode: "timestamp" }).notNull(),
    attemptCount: integer("attempt_count").default(0).notNull(),
    nextAttemptAt: integer("next_attempt_at", { mode: "timestamp" }).notNull(),
    leaseId: text("lease_id"),
    leaseExpiresAt: integer("lease_expires_at", { mode: "timestamp" }),
    lastErrorCode: text("last_error_code"),
    completedAt: integer("completed_at", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    uniqueIndex("media_deletion_outbox_object_unique").on(
      table.mediaObjectId,
      table.objectKey,
    ),
    index("media_deletion_outbox_pending_idx").on(
      table.completedAt,
      table.nextAttemptAt,
      table.leaseExpiresAt,
    ),
    check(
      "media_deletion_outbox_reason_check",
      sql`${table.reason} IN ('ABANDONED_UPLOAD', 'EXPIRED_UNATTACHED', 'UPLOAD_STAGING_EXPIRED', 'RESOURCE_PURGED', 'ACCOUNT_DELETION', 'UPLOAD_VERIFICATION_FAILED', 'ADMIN_CLEANUP')`,
    ),
    check(
      "media_deletion_outbox_identity_check",
      sql`length(${table.id}) > 0 AND length(${table.mediaObjectId}) > 0 AND length(${table.objectKey}) > 0`,
    ),
    check(
      "media_deletion_outbox_attempt_check",
      sql`${table.attemptCount} >= 0`,
    ),
    check(
      "media_deletion_outbox_lease_check",
      sql`(${table.leaseId} IS NULL AND ${table.leaseExpiresAt} IS NULL) OR (${table.leaseId} IS NOT NULL AND length(${table.leaseId}) > 0 AND ${table.leaseExpiresAt} IS NOT NULL)`,
    ),
    check(
      "media_deletion_outbox_timestamp_check",
      sql`${table.createdAt} <= ${table.updatedAt} AND ${table.notBefore} <= ${table.nextAttemptAt}`,
    ),
  ],
);

export const posts = sqliteTable(
  "posts",
  {
    audience: text("audience", { enum: ["ALL", "ENROLLED"] }).default("ALL").notNull(),
    id: text("id").primaryKey(),
    authorId: text("author_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    category: text("category").notNull(),
    title: text("title").notNull(),
    contentHtml: text("content_html").notNull(),
    // Phase 3 추가 컬럼
    boardType: text("board_type")
      .$type<BoardType>()
      .default("GENERAL")
      .notNull(),
    isPinned: integer("is_pinned", { mode: "boolean" }).default(false).notNull(),
    mediaUrl: text("media_url"), // FEEDBACK 타입 R2 오디오 URL
    mediaObjectId: text("media_object_id").references(() => mediaObjects.id, {
      onDelete: "restrict",
    }),
    createdAt: integer("created_at", { mode: "timestamp" }).default(
      sql`(strftime('%s', 'now'))`,
    ),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      // SQLite ADD COLUMN은 non-constant default를 허용하지 않는다.
      // lifecycle mutation은 명시 시각을 쓰고, migration은 기존 row를 backfill한다.
      .default(sql`0`)
      .notNull(),
    version: integer("version").default(1).notNull(),
    deletedAt: integer("deleted_at", { mode: "timestamp" }),
    deletedById: text("deleted_by_id").references(() => profiles.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("posts_board_deleted_pinned_created_idx").on(
      table.boardType,
      table.deletedAt,
      table.isPinned,
      table.createdAt,
    ),
    index("posts_author_deleted_created_idx").on(
      table.authorId,
      table.deletedAt,
      table.createdAt,
    ),
    index("posts_deleted_at_idx").on(table.deletedAt),
    check("posts_version_check", sql`${table.version} >= 1`),
  ],
);

export type PostRevisionChangeType =
  | "BASELINE"
  | "CREATE"
  | "UPDATE"
  | "SET_PIN"
  | "RESTORE_REVISION"
  | "TRASH"
  | "RESTORE_TRASH";

/** community post의 append-only full snapshot history. */
export const postRevisions = sqliteTable(
  "post_revisions",
  {
    id: text("id").primaryKey(),
    postId: text("post_id")
      .references(() => posts.id, { onDelete: "cascade" })
      .notNull(),
    revisionNumber: integer("revision_number").notNull(),
    changeType: text("change_type").$type<PostRevisionChangeType>().notNull(),
    category: text("category").notNull(),
    boardType: text("board_type").$type<BoardType>().notNull(),
    isPinned: integer("is_pinned", { mode: "boolean" }).notNull(),
    mediaUrl: text("media_url"),
    mediaObjectId: text("media_object_id").references(() => mediaObjects.id, {
      onDelete: "restrict",
    }),
    title: text("title").notNull(),
    contentHtml: text("content_html").notNull(),
    deletedAt: integer("deleted_at", { mode: "timestamp" }),
    snapshotHash: text("snapshot_hash"),
    snapshotHashVersion: integer("snapshot_hash_version"),
    actorId: text("actor_id"),
    restoredFromRevision: integer("restored_from_revision"),
    operationRecordId: text("operation_record_id").references(
      () => documentOperationLedger.id,
      { onDelete: "restrict" },
    ),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    uniqueIndex("post_revisions_post_number_unique").on(
      table.postId,
      table.revisionNumber,
    ),
    uniqueIndex("post_revisions_operation_unique").on(table.operationRecordId),
    index("post_revisions_post_created_idx").on(table.postId, table.createdAt),
    check("post_revisions_number_check", sql`${table.revisionNumber} >= 1`),
    check(
      "post_revisions_change_type_check",
      sql`${table.changeType} IN ('BASELINE', 'CREATE', 'UPDATE', 'SET_PIN', 'RESTORE_REVISION', 'TRASH', 'RESTORE_TRASH')`,
    ),
    check(
      "post_revisions_identity_check",
      sql`(
        ${table.changeType} = 'BASELINE'
        AND ${table.revisionNumber} = 1
        AND ${table.actorId} IS NULL
        AND ${table.snapshotHash} IS NULL
        AND ${table.snapshotHashVersion} IS NULL
        AND ${table.operationRecordId} IS NULL
      ) OR (
        ${table.changeType} <> 'BASELINE'
        AND ${table.actorId} IS NOT NULL
        AND length(${table.actorId}) > 0
        AND ${table.snapshotHash} IS NOT NULL
        AND length(${table.snapshotHash}) = 64
        AND ${table.snapshotHashVersion} IS NOT NULL
        AND ${table.snapshotHashVersion} >= 1
        AND ${table.operationRecordId} IS NOT NULL
      )`,
    ),
    check(
      "post_revisions_initial_number_check",
      sql`(
        ${table.changeType} IN ('CREATE', 'BASELINE')
        AND ${table.revisionNumber} = 1
      ) OR (
        ${table.changeType} NOT IN ('CREATE', 'BASELINE')
        AND ${table.revisionNumber} > 1
      )`,
    ),
    check(
      "post_revisions_deleted_state_check",
      sql`(
        ${table.changeType} = 'TRASH'
        AND ${table.deletedAt} IS NOT NULL
      ) OR (
        ${table.changeType} <> 'TRASH'
        AND ${table.deletedAt} IS NULL
      )`,
    ),
    check(
      "post_revisions_restore_source_check",
      sql`(
        ${table.changeType} = 'RESTORE_REVISION'
        AND ${table.restoredFromRevision} IS NOT NULL
        AND ${table.restoredFromRevision} >= 1
      ) OR (
        ${table.changeType} <> 'RESTORE_REVISION'
        AND ${table.restoredFromRevision} IS NULL
      )`,
    ),
  ],
);

/**
 * time_marker_seconds가 있으면 믹스셋 게시물 재생 시점(초)에 단 댓글이다. 없으면 일반 댓글이다.
 * time_marker_end_seconds가 있으면 시작~끝 구간에 단 댓글이다(0041).
 * parent_id가 있으면 같은 게시물 원 댓글(parent_id 없음)에 단 답글이다(한 단계). 외래키를 두지 않는다:
 * 원 댓글을 지워도 답글은 남고 화면이 그 자리를 "삭제된 댓글입니다"로 보인다. 같은 게시물·원 댓글 여부는
 * 작성 action의 INSERT 조건이 지킨다.
 */
export const comments = sqliteTable(
  "comments",
  {
    id: text("id").primaryKey(),
    postId: text("post_id")
      .references(() => posts.id, { onDelete: "cascade" })
      .notNull(),
    authorId: text("author_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    contentHtml: text("content_html").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).default(
      sql`(strftime('%s', 'now'))`,
    ),
    timeMarkerSeconds: integer("time_marker_seconds"),
    /** 구간 끝(초). 시작이 있을 때만, 시작보다 뒤이고 23:59:59 이하(0041). */
    timeMarkerEndSeconds: integer("time_marker_end_seconds"),
    parentId: text("parent_id"),
    /** 작성자가 고친 시각(0038). 없으면 처음 쓴 그대로이며, 있으면 화면이 "수정됨"을 보인다. */
    updatedAt: integer("updated_at", { mode: "timestamp" }),
  },
  (table) => [
    index("comments_post_created_idx").on(table.postId, table.createdAt),
    index("comments_parent_idx").on(table.parentId),
    check(
      "comments_time_marker_check",
      sql`${table.timeMarkerSeconds} IS NULL OR (typeof(${table.timeMarkerSeconds}) = 'integer' AND ${table.timeMarkerSeconds} >= 0 AND ${table.timeMarkerSeconds} <= 86399)`,
    ),
    check(
      "comments_time_marker_end_check",
      sql`${table.timeMarkerEndSeconds} IS NULL OR (typeof(${table.timeMarkerEndSeconds}) = 'integer' AND ${table.timeMarkerSeconds} IS NOT NULL AND ${table.timeMarkerEndSeconds} > ${table.timeMarkerSeconds} AND ${table.timeMarkerEndSeconds} <= 86399)`,
    ),
  ],
);

/**
 * 커뮤니티 멘션(@부르기, 0045, 2026-12-13 사용자 결정, 캔버스 Mentions1213). 글 본문(comment_id 없음)이나 댓글·답글이
 * 부른 사람마다 한 줄이다. 같은 글·댓글에서 여러 번 불러도 한 줄이라 알림은 한 번만 간다(comment_id가 NULL이면
 * 일반 unique가 동작하지 않아 글 본문·댓글을 부분 unique index 두 개로 나눈다). read_at은 학생 홈 카드 "보기"·"확인",
 * 관리자 업무함 줄을 연 시각이다. 글 영구 삭제·댓글 삭제·계정 삭제는 cascade로, 휴지통 글(deleted_at)은 조회에서 뺀다.
 * 글·댓글을 고쳐 멘션을 빼면 그 줄도 지운다.
 */
export const communityMentions = sqliteTable(
  "community_mentions",
  {
    id: text("id").primaryKey(),
    mentionedId: text("mentioned_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    authorId: text("author_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    postId: text("post_id")
      .references(() => posts.id, { onDelete: "cascade" })
      .notNull(),
    commentId: text("comment_id").references(() => comments.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    readAt: integer("read_at", { mode: "timestamp" }),
  },
  (table) => [
    uniqueIndex("community_mentions_post_unique")
      .on(table.postId, table.mentionedId)
      .where(sql`${table.commentId} IS NULL`),
    uniqueIndex("community_mentions_comment_unique")
      .on(table.commentId, table.mentionedId)
      .where(sql`${table.commentId} IS NOT NULL`),
    index("community_mentions_mentioned_idx").on(table.mentionedId, table.readAt),
    index("community_mentions_post_idx").on(table.postId),
    check("community_mentions_self_check", sql`${table.mentionedId} <> ${table.authorId}`),
  ],
);

/**
 * 학생이 커뮤니티 게시물을 처음 연 기록(0034). 학생마다 게시물당 한 줄이고 처음 연 시각만 남긴다.
 * 관리자만 읽는다(2026-11-23 사용자 결정 "학생들은 보여주지 않고 나한테만"). 글쓴이·관리자가 연 것은 남기지 않는다.
 * 게시물 영구 삭제와 계정 삭제 때 함께 지워진다.
 */
export const postReads = sqliteTable(
  "post_reads",
  {
    postId: text("post_id")
      .references(() => posts.id, { onDelete: "cascade" })
      .notNull(),
    studentId: text("student_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    firstReadAt: integer("first_read_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.postId, table.studentId] }),
    index("post_reads_student_idx").on(table.studentId),
  ],
);

/**
 * 커뮤니티 게시물을 마지막으로 본 시각(0051). 학생과 관리자 모두 사람마다 게시물당 한 줄이고 볼 때마다 갱신한다.
 * 사이드바와 목록의 "새 글·새 댓글" 표시에만 쓴다. 누가 처음 읽었는지는 post_reads가 따로 갖는다.
 */
export const communityPostViews = sqliteTable(
  "community_post_views",
  {
    postId: text("post_id")
      .references(() => posts.id, { onDelete: "cascade" })
      .notNull(),
    profileId: text("profile_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    lastViewedAt: integer("last_viewed_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.postId, table.profileId] }),
    index("community_post_views_profile_idx").on(table.profileId),
  ],
);

/**
 * 학생이 노트 문서를 마지막으로 연 시각(0044). 학생마다 노트당 한 줄이고 열 때마다 갱신한다(1분 안에 다시 열면 그대로).
 * 관리자만 읽는다(2026-11-27 사용자 요청 "일반 노트도 최근 열람 시간 … 나만 볼 수 있게"). 관리자가 연 것은 남기지 않는다.
 * 노트 영구 삭제와 계정 삭제 때 함께 지워진다.
 */
export const noteViews = sqliteTable(
  "note_views",
  {
    noteId: text("note_id")
      .references(() => privateNotes.id, { onDelete: "cascade" })
      .notNull(),
    studentId: text("student_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    lastViewedAt: integer("last_viewed_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.noteId, table.studentId] }),
    index("note_views_student_idx").on(table.studentId),
  ],
);

/**
 * 학생이 제출 전에 쓰던 과제 글의 계정 사본(0035). 다른 기기에서도 이어 쓰도록 계정에 한 벌만 둔다(2026-11-23 사용자 결정).
 * draft_key는 `task-submission:<과제>`·`analysis:<과제>`·`free-submission:<제출|new>` 세 모양이고, 과제 글이면 task_id도 둔다
 * (과제를 지우면 함께 지워진다). version은 기기 사이 덮어쓰기를 막는 compare-and-set 값이다.
 * 본인만 읽고 쓰며 관리자에게는 보이지 않는다. 제출하면 서버가 지운다.
 */
export const assignmentDrafts = sqliteTable(
  "assignment_drafts",
  {
    ownerId: text("owner_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    draftKey: text("draft_key").notNull(),
    taskId: text("task_id").references(() => assignmentTasks.id, { onDelete: "cascade" }),
    payloadJson: text("payload_json").notNull(),
    version: integer("version").notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.ownerId, table.draftKey] }),
    index("assignment_drafts_owner_task_idx").on(table.ownerId, table.taskId),
  ],
);

/**
 * Phase 5: 디깅 게시판 — 컬럼 정의 (유저별 커스텀).
 * columnType: text / textarea / number / select / rating / link / camelot_key
 * isDefault=true → 삭제 불가 (기본 제공 컬럼).
 * options: select 타입일 때 JSON 배열 (예: '["좋음","보통","별로"]')
 */
export type DiggingColumnType =
  | "text"
  | "textarea"
  | "number"
  | "select"
  | "rating"
  | "link"
  | "camelot_key";

export const diggingColumns = sqliteTable("digging_columns", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .references(() => profiles.id, { onDelete: "cascade" })
    .notNull(),
  name: text("name").notNull(),
  columnType: text("column_type")
    .$type<DiggingColumnType>()
    .default("text")
    .notNull(),
  options: text("options"), // JSON array — select 타입 전용
  sortOrder: integer("sort_order").default(0).notNull(),
  isDefault: integer("is_default", { mode: "boolean" }).default(false).notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).default(
    sql`(strftime('%s', 'now'))`,
  ),
});

/**
 * Phase 5: 디깅 게시판 — 트랙 데이터.
 * values: JSON 객체 { [columnId]: value } — 모든 컬럼 값 저장.
 * linkUrl: 음악 링크 (YouTube / SoundCloud / Spotify 등).
 */
export const diggingTracks = sqliteTable(
  "digging_tracks",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    linkUrl: text("link_url"),
    values: text("values").default("{}").notNull(), // JSON
    createdAt: integer("created_at", { mode: "timestamp" }).default(
      sql`(strftime('%s', 'now'))`,
    ),
  },
  (table) => [
    index("digging_tracks_user_created_idx").on(table.userId, table.createdAt),
  ],
);

/**
 * 디깅 보드 위 플레이리스트 목록 — 학생이 등록한 Beatport 공유·SoundCloud 세트 링크.
 * url은 src/lib/digging-contract.ts `normalizeDiggingPlaylistUrl`의 정규화 결과만 저장한다.
 * 길이 상한(2048·200·2000)은 같은 파일의 DIGGING_PLAYLIST_* 상수와 맞춘다.
 * title이 없으면 화면이 provider 기본 이름을 보인다.
 */
export type DiggingPlaylistProvider = "beatport" | "soundcloud";

export const diggingPlaylists = sqliteTable(
  "digging_playlists",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    provider: text("provider").$type<DiggingPlaylistProvider>().notNull(),
    url: text("url").notNull(),
    title: text("title"),
    note: text("note"),
    /**
     * 디깅한 날(KST YYYY-MM-DD). 학생이 고르며 기본은 올린 날이다. 트랙 보드의 날짜 묶음·디깅 피드백과 같은 날짜 key다.
     * 0038 전 행은 올린 날(created_at의 KST 날짜)로 채웠다. 기본값(오늘 KST)은 이 칸을 모르는 이전 코드의 INSERT가
     * migration 적용 뒤·코드 되돌린 뒤에도 성공하게 한다.
     */
    dugOn: text("dug_on").default(sql`(strftime('%Y-%m-%d', 'now', '+9 hours'))`).notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
  },
  (table) => [
    // user_id로 시작하므로 학생별 목록 조회도 이 index가 맡는다.
    uniqueIndex("digging_playlists_user_url_unique").on(table.userId, table.url),
    check(
      "digging_playlists_payload_check",
      sql`length(${table.url}) BETWEEN 1 AND 2048
        AND (
          (${table.provider} = 'beatport' AND ${table.url} LIKE 'https://www.beatport.com/playlists/share/%')
          OR (${table.provider} = 'soundcloud' AND ${table.url} LIKE 'https://soundcloud.com/%/sets/%')
        )
        AND (${table.title} IS NULL OR length(${table.title}) BETWEEN 1 AND 200)
        AND (${table.note} IS NULL OR length(${table.note}) BETWEEN 1 AND 2000)
        AND ${table.createdAt} <= ${table.updatedAt}`,
    ),
    check("digging_playlists_dug_on_check", sql`length(${table.dugOn}) = 10`),
  ],
);

/**
 * 관리자가 학생 디깅의 하루치(트랙·플레이리스트)에 남긴 피드백. 학생·날짜마다 하나다.
 * dug_on은 트랙 보드의 날짜 묶음(KST)·플레이리스트 dug_on과 같은 날짜 key다.
 */
export const diggingFeedbacks = sqliteTable(
  "digging_feedbacks",
  {
    studentId: text("student_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    dugOn: text("dug_on").notNull(),
    body: text("body").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.studentId, table.dugOn] }),
    check(
      "digging_feedbacks_payload_check",
      sql`length(${table.dugOn}) = 10 AND length(trim(${table.body})) BETWEEN 1 AND 2000`,
    ),
  ],
);

/**
 * 디깅한 날 확인함(업무함 "처리할 일"의 디깅 줄 "✓ 확인"). 피드백 없이 Stann이 그날 디깅을 봤다고 표시한다.
 * 학생·날짜마다 하나다. 확인한 뒤 그날 트랙·플레이리스트가 새로 생기거나 바뀌면(acked_at보다 늦으면) 다시 처리할 일에 올라온다.
 * 학생 화면은 이 표를 읽지 않는다.
 */
export const diggingDayAcks = sqliteTable(
  "digging_day_acks",
  {
    studentId: text("student_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    dugOn: text("dug_on").notNull(),
    ackedAt: integer("acked_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.studentId, table.dugOn] }),
    check("digging_day_acks_dug_on_check", sql`length(${table.dugOn}) = 10`),
  ],
);

/** 학생 홈 "오늘 할 것"의 도착한 것 종류(0047). src/lib/student-home-arrivals.ts의 StudentHomeArrivalKind와 같다. */
export const STUDENT_HOME_ARRIVAL_KINDS = ["assignmentFeedback", "diggingFeedback", "qnaAnswer"] as const;

/**
 * 학생이 홈 "오늘 할 것"의 도착한 것(과제 피드백·디깅 피드백·질문 답변)을 확인한 시각(0047, 2026-12-17 사용자 승인).
 * 줄을 열거나 "확인"을 누르면 학생 본인이 남기고, 그 뒤에 새 피드백·답변이 도착하면(도착 시각이 seen_at보다 늦으면) 다시 보인다.
 * item_id는 과제 제출 id, 디깅 날짜(YYYY-MM-DD), 질문 스레드 id다. 학생 본인만 읽고 쓰며 관리자 화면은 읽지 않는다.
 */
export const studentHomeArrivalReads = sqliteTable(
  "student_home_arrival_reads",
  {
    studentId: text("student_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    kind: text("kind").$type<(typeof STUDENT_HOME_ARRIVAL_KINDS)[number]>().notNull(),
    itemId: text("item_id").notNull(),
    seenAt: integer("seen_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.studentId, table.kind, table.itemId] }),
    check(
      "student_home_arrival_reads_payload_check",
      sql`${table.kind} IN ('assignmentFeedback', 'diggingFeedback', 'qnaAnswer') AND length(${table.itemId}) BETWEEN 1 AND 200`,
    ),
  ],
);

/**
 * Phase 6: 1:1 Q&A 게시판.
 * - OPEN: 미답변
 * - ANSWERED: 답변 완료
 * - CLOSED: 종료
 */
export type QnaStatus = "OPEN" | "ANSWERED" | "CLOSED";

export const qnaThreads = sqliteTable(
  "qna_threads",
  {
    id: text("id").primaryKey(),
    studentId: text("student_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    title: text("title").notNull(),
    status: text("status").$type<QnaStatus>().default("OPEN").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).default(
      sql`(strftime('%s', 'now'))`,
    ),
    updatedAt: integer("updated_at", { mode: "timestamp" }).default(
      sql`(strftime('%s', 'now'))`,
    ),
    version: integer("version").default(1).notNull(),
    deletedAt: integer("deleted_at", { mode: "timestamp" }),
    deletedById: text("deleted_by_id").references(() => profiles.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("qna_threads_student_deleted_updated_idx").on(
      table.studentId,
      table.deletedAt,
      table.updatedAt,
    ),
    index("qna_threads_deleted_at_idx").on(table.deletedAt),
    check("qna_threads_version_check", sql`${table.version} >= 1`),
  ],
);

export const qnaReplies = sqliteTable(
  "qna_replies",
  {
    id: text("id").primaryKey(),
    threadId: text("thread_id")
      .references(() => qnaThreads.id, { onDelete: "cascade" })
      .notNull(),
    authorId: text("author_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    contentHtml: text("content_html").notNull(),
    attachmentUrl: text("attachment_url"),
    attachmentObjectId: text("attachment_object_id").references(
      () => mediaObjects.id,
      { onDelete: "restrict" },
    ),
    createdAt: integer("created_at", { mode: "timestamp" }).default(
      sql`(strftime('%s', 'now'))`,
    ),
  },
  (table) => [
    index("qna_replies_thread_created_idx").on(table.threadId, table.createdAt),
  ],
);

/**
 * Q&A 답글(질문 본문 포함) 고치기(0039). qna_replies 행은 trigger로 바꿀 수 없으므로(원래 글 보존),
 * 작성자가 고칠 때마다 고친 뒤 본문을 번호를 붙여 한 줄씩 쌓고, 화면은 가장 큰 번호의 본문을 보인다.
 * 원래 글은 qna_replies에, 고친 과정은 여기에 남아 이력 화면이 모두 보인다. 답글이 지워지면(스레드 영구 삭제) 함께 지운다.
 */
export const qnaReplyRevisions = sqliteTable(
  "qna_reply_revisions",
  {
    id: text("id").primaryKey(),
    replyId: text("reply_id")
      .references(() => qnaReplies.id, { onDelete: "cascade" })
      .notNull(),
    editNumber: integer("edit_number").notNull(),
    contentHtml: text("content_html").notNull(),
    editorId: text("editor_id").references(() => profiles.id, { onDelete: "set null" }),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    uniqueIndex("qna_reply_revisions_reply_number_unique").on(table.replyId, table.editNumber),
    check("qna_reply_revisions_number_check", sql`${table.editNumber} >= 1 AND length(${table.contentHtml}) > 0`),
  ],
);

export type QnaThreadEventType =
  | "BASELINE"
  | "CREATE"
  | "APPEND_REPLY"
  | "SET_STATUS"
  | "TRASH"
  | "RESTORE_TRASH";

/** Q&A aggregate의 append-only reply/status/lifecycle event history. */
export const qnaThreadEvents = sqliteTable(
  "qna_thread_events",
  {
    id: text("id").primaryKey(),
    threadId: text("thread_id")
      .references(() => qnaThreads.id, { onDelete: "cascade" })
      .notNull(),
    eventNumber: integer("event_number").notNull(),
    eventType: text("event_type").$type<QnaThreadEventType>().notNull(),
    title: text("title").notNull(),
    status: text("status").$type<QnaStatus>().notNull(),
    replyId: text("reply_id"),
    deletedAt: integer("deleted_at", { mode: "timestamp" }),
    eventHash: text("event_hash"),
    eventHashVersion: integer("event_hash_version"),
    actorId: text("actor_id"),
    operationRecordId: text("operation_record_id").references(
      () => documentOperationLedger.id,
      { onDelete: "restrict" },
    ),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    uniqueIndex("qna_thread_events_thread_number_unique").on(
      table.threadId,
      table.eventNumber,
    ),
    uniqueIndex("qna_thread_events_operation_unique").on(table.operationRecordId),
    index("qna_thread_events_thread_created_idx").on(
      table.threadId,
      table.createdAt,
    ),
    check("qna_thread_events_number_check", sql`${table.eventNumber} >= 1`),
    check(
      "qna_thread_events_type_check",
      sql`${table.eventType} IN ('BASELINE', 'CREATE', 'APPEND_REPLY', 'SET_STATUS', 'TRASH', 'RESTORE_TRASH')`,
    ),
    check(
      "qna_thread_events_status_check",
      sql`${table.status} IN ('OPEN', 'ANSWERED', 'CLOSED')`,
    ),
    check(
      "qna_thread_events_identity_check",
      sql`(
        ${table.eventType} = 'BASELINE'
        AND ${table.eventNumber} = 1
        AND ${table.actorId} IS NULL
        AND ${table.eventHash} IS NULL
        AND ${table.eventHashVersion} IS NULL
        AND ${table.operationRecordId} IS NULL
      ) OR (
        ${table.eventType} <> 'BASELINE'
        AND ${table.actorId} IS NOT NULL
        AND length(${table.actorId}) > 0
        AND ${table.eventHash} IS NOT NULL
        AND length(${table.eventHash}) = 64
        AND ${table.eventHashVersion} IS NOT NULL
        AND ${table.eventHashVersion} >= 1
        AND ${table.operationRecordId} IS NOT NULL
      )`,
    ),
    check(
      "qna_thread_events_initial_number_check",
      sql`(
        ${table.eventType} IN ('CREATE', 'BASELINE')
        AND ${table.eventNumber} = 1
      ) OR (
        ${table.eventType} NOT IN ('CREATE', 'BASELINE')
        AND ${table.eventNumber} > 1
      )`,
    ),
    check(
      "qna_thread_events_deleted_state_check",
      sql`(
        ${table.eventType} = 'TRASH'
        AND ${table.deletedAt} IS NOT NULL
      ) OR (
        ${table.eventType} <> 'TRASH'
        AND ${table.deletedAt} IS NULL
      )`,
    ),
    check(
      "qna_thread_events_reply_check",
      sql`(
        ${table.eventType} IN ('CREATE', 'APPEND_REPLY')
        AND ${table.replyId} IS NOT NULL
        AND length(${table.replyId}) > 0
      ) OR (
        ${table.eventType} NOT IN ('CREATE', 'APPEND_REPLY')
        AND ${table.replyId} IS NULL
      )`,
    ),
  ],
);

/**
 * Phase 4: 개인 캘린더 이벤트.
 * - LESSON: 수업 일정 (파란색)
 * - PRACTICE: 연습 일정 (초록색)
 * - GIG: 공연/행사 (빨간색)
 * - NOTE: 메모/기타 (주황색)
 */
export type CalendarEventType = "LESSON" | "PRACTICE" | "GIG" | "NOTE";

export const calendarEvents = sqliteTable(
  "calendar_events",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    eventType: text("event_type")
      .$type<CalendarEventType>()
      .default("NOTE")
      .notNull(),
    title: text("title").notNull(),
    startTime: integer("start_time", { mode: "timestamp" }).notNull(),
    endTime: integer("end_time", { mode: "timestamp" }),
    description: text("description"),
    /** 그룹 캘린더에서 가져온 일정의 멤버별 사본이면 원본 그룹 일정. 사본은 개인 캘린더로 보내지 않는다. */
    groupEventId: text("group_event_id").references(() => calendarGroupEvents.id, { onDelete: "set null" }),
    createdAt: integer("created_at", { mode: "timestamp" }).default(
      sql`(strftime('%s', 'now'))`,
    ),
  },
  (table) => [
    index("calendar_events_user_start_idx").on(table.userId, table.startTime),
    index("calendar_events_group_event_idx").on(table.groupEventId),
  ],
);

/**
 * 그룹 캘린더에서 새로 만든 일정의 그룹 원본(2026-11-16 사용자 결정). 멤버마다 calendar_events 사본을 두고,
 * 그룹 캘린더끼리는 이 원본을 기준으로 맞춘다. 학생이 포탈에서 자기 사본을 고치거나 지워도 원본은 그대로다.
 */
export const calendarGroupEvents = sqliteTable(
  "calendar_group_events",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id")
      .references(() => lessonGroups.id, { onDelete: "cascade" })
      .notNull(),
    title: text("title").notNull(),
    description: text("description"),
    startTime: integer("start_time", { mode: "timestamp" }).notNull(),
    endTime: integer("end_time", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
  },
  (table) => [
    index("calendar_group_events_group_start_idx").on(table.groupId, table.startTime),
    check(
      "calendar_group_events_payload_check",
      sql`length(${table.id}) > 0 AND length(${table.title}) > 0 AND (${table.endTime} IS NULL OR ${table.endTime} > ${table.startTime}) AND ${table.createdAt} <= ${table.updatedAt}`,
    ),
  ],
);

/**
 * 모든 학생이 같은 내용을 보는 공용 가이드 페이지. 관리자만 쓴다.
 * 본문 블록에는 질문 위치를 가리키는 data-block-id가 붙는다.
 */
export const guidePages = sqliteTable(
  "guide_pages",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    sortOrder: integer("sort_order").default(0).notNull(),
    contentHtml: text("content_html").default("").notNull(),
    version: integer("version").default(1).notNull(),
    createdById: text("created_by_id").references(() => profiles.id, {
      onDelete: "set null",
    }),
    updatedById: text("updated_by_id").references(() => profiles.id, {
      onDelete: "set null",
    }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
    /** 휴지통에 넣은 시각(0039). null이면 목록에 보인다. 영구 삭제는 휴지통에서만 한다. */
    deletedAt: integer("deleted_at", { mode: "timestamp" }),
    deletedById: text("deleted_by_id").references(() => profiles.id, {
      onDelete: "set null",
    }),
    /**
     * 공동 편집 lifecycle 표지(0040): 마지막으로 이전 판으로 되돌린 판 번호(없으면 0). room 세대가 이 값을 따라
     * 되돌리기를 열린 편집기에 한 편집으로 적용하고, 옛 세대의 자동 저장이 되돌린 본문을 덮지 못하게 한다.
     */
    collabLifecycle: integer("collab_lifecycle").default(0).notNull(),
  },
  (table) => [
    index("guide_pages_sort_idx").on(table.sortOrder),
    check(
      "guide_pages_payload_check",
      sql`length(${table.id}) > 0 AND length(${table.title}) > 0 AND ${table.version} >= 1 AND ${table.createdAt} <= ${table.updatedAt}`,
    ),
  ],
);

export type GuidePageRevisionReason = "EDIT" | "RESTORE";

/**
 * 가이드 페이지 이력(0039). 공동 편집 자동 저장이 잦아 저장마다 남기지 않고, 마지막 기록이 10분보다 오래됐을 때
 * 저장 직전 본문을 남긴다(EDIT). 이력 복원 직전 본문은 항상 남긴다(RESTORE). 페이지를 영구 삭제하면 함께 지운다.
 */
export const guidePageRevisions = sqliteTable(
  "guide_page_revisions",
  {
    id: text("id").primaryKey(),
    pageId: text("page_id")
      .references(() => guidePages.id, { onDelete: "cascade" })
      .notNull(),
    pageVersion: integer("page_version").notNull(),
    title: text("title").notNull(),
    contentHtml: text("content_html").notNull(),
    reason: text("reason").$type<GuidePageRevisionReason>().notNull(),
    actorId: text("actor_id").references(() => profiles.id, { onDelete: "set null" }),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    index("guide_page_revisions_page_created_idx").on(table.pageId, table.createdAt),
    check("guide_page_revisions_reason_check", sql`${table.reason} IN ('EDIT', 'RESTORE')`),
  ],
);

export type GuideAssetContentType =
  | "image/gif"
  | "image/jpeg"
  | "image/png"
  | "image/webp";

/**
 * 가이드 본문 이미지. 학생 개인 자료가 아니라 공용 자료라 media_objects 수명주기와 분리한다.
 * R2 object_key는 guide/ 아래에만 둔다.
 */
export const guideAssets = sqliteTable(
  "guide_assets",
  {
    id: text("id").primaryKey(),
    objectKey: text("object_key").notNull(),
    contentType: text("content_type").$type<GuideAssetContentType>().notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    guidePageId: text("guide_page_id").references(() => guidePages.id, {
      onDelete: "set null",
    }),
    uploadedById: text("uploaded_by_id").references(() => profiles.id, {
      onDelete: "set null",
    }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
  },
  (table) => [
    uniqueIndex("guide_assets_object_key_unique").on(table.objectKey),
    index("guide_assets_page_idx").on(table.guidePageId),
    check(
      "guide_assets_payload_check",
      sql`${table.contentType} IN ('image/gif', 'image/jpeg', 'image/png', 'image/webp') AND ${table.objectKey} = 'guide/' || ${table.id} AND ${table.sizeBytes} BETWEEN 1 AND 10485760`,
    ),
  ],
);

/**
 * 가이드의 특정 구간에 남긴 Q&A 질문 위치. thread가 지워지면 함께 지운다.
 * 가이드 페이지나 블록이 사라져도 page_title·anchor_quote로 위치를 보여 준다.
 */
export const qnaGuideAnchors = sqliteTable(
  "qna_guide_anchors",
  {
    threadId: text("thread_id")
      .primaryKey()
      .references(() => qnaThreads.id, { onDelete: "cascade" }),
    guidePageId: text("guide_page_id").references(() => guidePages.id, {
      onDelete: "set null",
    }),
    pageTitle: text("page_title").notNull(),
    anchorBlockId: text("anchor_block_id"),
    anchorQuote: text("anchor_quote").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
  },
  (table) => [
    index("qna_guide_anchors_page_idx").on(table.guidePageId),
    check(
      "qna_guide_anchors_payload_check",
      sql`length(${table.pageTitle}) > 0 AND length(${table.anchorQuote}) BETWEEN 1 AND 500 AND (${table.anchorBlockId} IS NULL OR length(${table.anchorBlockId}) BETWEEN 1 AND 64)`,
    ),
  ],
);

export type GuideAccessMode = "ALL" | "SELECTED";

/**
 * 학생별 가이드 열람 상태. 행이 없으면 닫힘(메뉴에서 가이드가 빠지고 어떤 페이지도 열리지 않는다).
 * ALL은 나중에 만든 페이지까지 모두, SELECTED는 guide_access_pages에 있는 페이지만 열린다.
 */
export const guideAccess = sqliteTable(
  "guide_access",
  {
    studentId: text("student_id")
      .primaryKey()
      .references(() => profiles.id, { onDelete: "cascade" }),
    mode: text("mode").$type<GuideAccessMode>().notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
  },
  (table) => [check("guide_access_mode_check", sql`${table.mode} IN ('ALL', 'SELECTED')`)],
);

/**
 * "선택"일 때 학생에게 열어 준 페이지. 닫힘·전체로 바꿔도 고른 목록은 남겨 다시 "선택"으로 돌아오면 그대로 쓴다.
 * 학생·페이지가 지워지면 함께 지워진다.
 */
export const guideAccessPages = sqliteTable(
  "guide_access_pages",
  {
    studentId: text("student_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    guidePageId: text("guide_page_id")
      .references(() => guidePages.id, { onDelete: "cascade" })
      .notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.studentId, table.guidePageId] }),
    index("guide_access_pages_page_idx").on(table.guidePageId),
  ],
);

export type CalendarConnectionStatus = "ACTIVE" | "NEEDS_REAUTH";

/**
 * 관리자가 연결한 Google(OAuth refresh token) 또는 iCloud(Apple ID + 앱 전용 암호) 계정.
 * 자격 증명 JSON은 AES-GCM으로만 보관하고 원문을 화면에 돌려주지 않는다.
 */
export const calendarConnections = sqliteTable(
  "calendar_connections",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    provider: text("provider").$type<ExternalCalendarProvider>().notNull(),
    accountLabel: text("account_label").notNull(),
    encryptedCredentials: text("encrypted_credentials").notNull(),
    credentialsIv: text("credentials_iv").notNull(),
    status: text("status")
      .$type<CalendarConnectionStatus>()
      .default("ACTIVE")
      .notNull(),
    lastError: text("last_error"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
  },
  (table) => [
    uniqueIndex("calendar_connections_owner_provider_unique").on(
      table.ownerId,
      table.provider,
    ),
    check(
      "calendar_connections_provider_check",
      sql`${table.provider} IN ('GOOGLE', 'ICLOUD')`,
    ),
    check(
      "calendar_connections_status_check",
      sql`${table.status} IN ('ACTIVE', 'NEEDS_REAUTH')`,
    ),
    check(
      "calendar_connections_payload_check",
      sql`length(${table.id}) > 0 AND length(${table.accountLabel}) > 0 AND length(${table.encryptedCredentials}) > 0 AND length(${table.credentialsIv}) > 0 AND ${table.createdAt} <= ${table.updatedAt}`,
    ),
  ],
);

/**
 * 연결 계정의 공유 캘린더 하나를 학생 한 명 또는 레슨 그룹 하나에 잇는다(둘 중 하나만). cursor는 provider 증분 동기화 위치다.
 * 그룹 캘린더에는 멤버 모두 같은 시각인 그룹레슨과 그 캘린더에서 만든 그룹 일정만 오간다(2026-11-16 사용자 결정).
 */
export const calendarMappings = sqliteTable(
  "calendar_mappings",
  {
    id: text("id").primaryKey(),
    connectionId: text("connection_id")
      .references(() => calendarConnections.id, { onDelete: "cascade" })
      .notNull(),
    studentId: text("student_id").references(() => profiles.id, { onDelete: "cascade" }),
    groupId: text("group_id").references(() => lessonGroups.id, { onDelete: "cascade" }),
    remoteCalendarId: text("remote_calendar_id").notNull(),
    remoteCalendarName: text("remote_calendar_name").notNull(),
    cursor: text("cursor"),
    lastSyncedAt: integer("last_synced_at", { mode: "timestamp" }),
    lastError: text("last_error"),
    /** 동시에 두 요청이 같은 캘린더를 동기화하지 않도록 잡는 짧은 임대 만료 시각. */
    syncLeaseUntil: integer("sync_lease_until", { mode: "timestamp" }),
    syncLeaseId: text("sync_lease_id"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
  },
  (table) => [
    uniqueIndex("calendar_mappings_connection_student_unique").on(
      table.connectionId,
      table.studentId,
    ),
    uniqueIndex("calendar_mappings_connection_calendar_unique").on(
      table.connectionId,
      table.remoteCalendarId,
    ),
    uniqueIndex("calendar_mappings_connection_group_unique").on(
      table.connectionId,
      table.groupId,
    ),
    index("calendar_mappings_student_idx").on(table.studentId),
    index("calendar_mappings_group_idx").on(table.groupId),
    check(
      "calendar_mappings_target_check",
      sql`(${table.studentId} IS NULL) <> (${table.groupId} IS NULL)`,
    ),
    check(
      "calendar_mappings_payload_check",
      sql`length(${table.id}) > 0 AND length(${table.remoteCalendarId}) > 0 AND length(${table.remoteCalendarName}) > 0 AND ${table.createdAt} <= ${table.updatedAt}`,
    ),
  ],
);

export type CalendarSyncLocalKind = "LESSON" | "EVENT";

/**
 * 포탈 레슨·일정과 원격 일정의 1:1 연결. remote_id가 없으면 아직 원격에 만들지 못한 항목이다.
 * etag와 local_fingerprint는 마지막으로 맞춘 상태라, 둘 다 같으면 다시 보내거나 가져오지 않는다.
 */
export const calendarSyncLinks = sqliteTable(
  "calendar_sync_links",
  {
    id: text("id").primaryKey(),
    mappingId: text("mapping_id")
      .references(() => calendarMappings.id, { onDelete: "cascade" })
      .notNull(),
    localKind: text("local_kind").$type<CalendarSyncLocalKind>().notNull(),
    localId: text("local_id").notNull(),
    remoteId: text("remote_id"),
    etag: text("etag"),
    localFingerprint: text("local_fingerprint").notNull(),
    lastError: text("last_error"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
  },
  (table) => [
    uniqueIndex("calendar_sync_links_local_unique").on(
      table.mappingId,
      table.localKind,
      table.localId,
    ),
    uniqueIndex("calendar_sync_links_remote_unique").on(
      table.mappingId,
      table.remoteId,
    ),
    check(
      "calendar_sync_links_kind_check",
      sql`${table.localKind} IN ('LESSON', 'EVENT')`,
    ),
    check(
      "calendar_sync_links_payload_check",
      sql`length(${table.localId}) > 0 AND length(${table.localFingerprint}) > 0 AND (${table.remoteId} IS NULL OR length(${table.remoteId}) > 0)`,
    ),
  ],
);

/**
 * 원격 반복 일정(master·예외)의 읽기 전용 사본. 포탈 항목으로 가져오지 않고 ICS로 펼쳐 보여 준다.
 */
export const calendarRemoteSeries = sqliteTable(
  "calendar_remote_series",
  {
    mappingId: text("mapping_id")
      .references(() => calendarMappings.id, { onDelete: "cascade" })
      .notNull(),
    remoteId: text("remote_id").notNull(),
    seriesKey: text("series_key").notNull(),
    etag: text("etag"),
    icsText: text("ics_text").notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.mappingId, table.remoteId] }),
    index("calendar_remote_series_series_idx").on(
      table.mappingId,
      table.seriesKey,
    ),
    check(
      "calendar_remote_series_payload_check",
      sql`length(${table.remoteId}) > 0 AND length(${table.seriesKey}) > 0 AND length(${table.icsText}) BETWEEN 1 AND 262144`,
    ),
  ],
);

/**
 * Google 매핑의 변경 알림(watch) channel. token 원문은 Google에만 보내고 여기에는 sha256 hex만 둔다.
 * 매핑이 지워지면 함께 지워진다(Google 쪽 stop은 앱이 삭제 전에 best-effort로 부른다).
 */
export const calendarPushChannels = sqliteTable(
  "calendar_push_channels",
  {
    mappingId: text("mapping_id")
      .primaryKey()
      .references(() => calendarMappings.id, { onDelete: "cascade" }),
    channelId: text("channel_id").notNull(),
    resourceId: text("resource_id").notNull(),
    tokenHash: text("token_hash").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
  },
  (table) => [
    uniqueIndex("calendar_push_channels_channel_unique").on(table.channelId),
    check(
      "calendar_push_channels_payload_check",
      sql`length(${table.mappingId}) > 0 AND length(${table.channelId}) > 0 AND length(${table.resourceId}) > 0 AND length(${table.tokenHash}) = 64 AND ${table.createdAt} <= ${table.updatedAt}`,
    ),
  ],
);

/**
 * 관리자만 보는 수업 메모. note_id가 없으면 학생 전체에 대한 메모(학생당 하나), 있으면 그 노트의 수업 메모(노트당 하나)다.
 * memo_date가 있으면 노트 없이 남기는 그 날짜의 학생 메모(학생·날짜당 하나, 0043)다. 진도 체크·다음 수업 참고용.
 * 학생과 함께 쓰는 노트(공동 편집 room·revision·검색)와 섞지 않으려고 별도 표에 둔다.
 */
export const instructorMemos = sqliteTable(
  "instructor_memos",
  {
    id: text("id").primaryKey(),
    studentId: text("student_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    noteId: text("note_id").references(() => privateNotes.id, {
      onDelete: "cascade",
    }),
    /** 날짜 메모의 날짜(KST YYYY-MM-DD). 노트 메모·학생 메모는 NULL(0043). */
    memoDate: text("memo_date"),
    contentHtml: text("content_html").notNull(),
    version: integer("version").default(1).notNull(),
    updatedById: text("updated_by_id").references(() => profiles.id, {
      onDelete: "set null",
    }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
  },
  (table) => [
    uniqueIndex("instructor_memos_note_unique").on(table.noteId),
    uniqueIndex("instructor_memos_student_unique")
      .on(table.studentId)
      .where(sql`${table.noteId} IS NULL AND ${table.memoDate} IS NULL`),
    uniqueIndex("instructor_memos_student_date_unique")
      .on(table.studentId, table.memoDate)
      .where(sql`${table.memoDate} IS NOT NULL`),
    check(
      "instructor_memos_memo_date_check",
      sql`${table.memoDate} IS NULL OR (length(${table.memoDate}) = 10 AND ${table.noteId} IS NULL)`,
    ),
    check(
      "instructor_memos_payload_check",
      sql`${table.version} >= 1
        AND length(${table.contentHtml}) <= 200000
        AND ${table.createdAt} <= ${table.updatedAt}`,
    ),
  ],
);

/** 메모의 저장 이력. 10분 안의 저장은 마지막 이력을 덮어써 한 칸으로 남긴다. */
export const instructorMemoRevisions = sqliteTable(
  "instructor_memo_revisions",
  {
    id: text("id").primaryKey(),
    memoId: text("memo_id")
      .references(() => instructorMemos.id, { onDelete: "cascade" })
      .notNull(),
    revisionNumber: integer("revision_number").notNull(),
    contentHtml: text("content_html").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    index("instructor_memo_revisions_memo_created_idx").on(
      table.memoId,
      table.createdAt,
    ),
    check(
      "instructor_memo_revisions_payload_check",
      sql`${table.revisionNumber} >= 1
        AND length(${table.contentHtml}) <= 200000
        AND ${table.createdAt} <= ${table.updatedAt}`,
    ),
  ],
);

/**
 * 웹 푸시 구독: 브라우저(기기)마다 하나. endpoint는 브라우저 푸시 서비스가 정한 전송 주소라 기기 단위로 유일하다.
 * 같은 기기에서 다른 계정이 로그인해 다시 켜면 그 계정으로 옮겨진다(endpoint 기준 upsert).
 * p256dh·auth는 본문 암호화용 공개 값이며, 404·410 응답을 받으면 행을 지운다.
 */
export const pushSubscriptions = sqliteTable(
  "push_subscriptions",
  {
    id: text("id").primaryKey(),
    profileId: text("profile_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
    lastSuccessAt: integer("last_success_at", { mode: "timestamp" }),
    failureCount: integer("failure_count").default(0).notNull(),
  },
  (table) => [
    uniqueIndex("push_subscriptions_endpoint_unique").on(table.endpoint),
    index("push_subscriptions_profile_idx").on(table.profileId),
    check(
      "push_subscriptions_payload_check",
      sql`substr(${table.endpoint}, 1, 8) = 'https://'
        AND length(${table.endpoint}) <= 2048
        AND length(${table.p256dh}) BETWEEN 80 AND 100
        AND length(${table.auth}) BETWEEN 16 AND 32
        AND ${table.failureCount} >= 0
        AND ${table.createdAt} <= ${table.updatedAt}`,
    ),
  ],
);

/**
 * 계정이 끈 알림 종류(행이 있으면 끔, 없으면 받음). 모든 기기에 함께 적용된다.
 * category 값은 src/lib/push/messages.ts의 PUSH_CATEGORIES와 같다.
 */
export const pushMutedCategories = sqliteTable(
  "push_muted_categories",
  {
    profileId: text("profile_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    category: text("category").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .default(sql`(strftime('%s', 'now'))`)
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.profileId, table.category] }),
    check(
      "push_muted_categories_category_check",
      sql`${table.category} IN ('feedback', 'assignment', 'lesson', 'qna', 'announcement', 'community_post', 'community_comment', 'mention')`,
    ),
  ],
);

/** 글 없이 보내는 짧은 알림의 최대 글자 수(학생 잠금화면 두세 줄). */
export const PUSH_NOTICE_MAX_LENGTH = 120;

/**
 * 글 없이 학생에게 보내는 짧은 알림(0037, 2026-11-23 사용자 결정 "글말고 알림만 보내는"). 관리자만 보내고 지운다.
 * request_id는 같은 보내기 요청(두 번 누름·재시도)을 한 번만 만든다. last_reminded_at은 안 읽은 학생에게
 * 다시 알린 마지막 시각으로, 10분 안에는 다시 보내지 않는다.
 */
export const pushNotices = sqliteTable(
  "push_notices",
  {
    id: text("id").primaryKey(),
    authorId: text("author_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    requestId: text("request_id").notNull(),
    body: text("body").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    lastRemindedAt: integer("last_reminded_at", { mode: "timestamp" }),
  },
  (table) => [
    uniqueIndex("push_notices_request_unique").on(table.requestId),
    index("push_notices_created_idx").on(table.createdAt),
    check("push_notices_body_check", sql`length(trim(${table.body})) BETWEEN 1 AND ${sql.raw(String(PUSH_NOTICE_MAX_LENGTH))}`),
  ],
);

/**
 * 알림을 받은 학생(보낸 순간의 수강 중 학생으로 고정)과 읽은 시각. 학생이 알림을 눌러 열거나 홈 카드에서 "확인"을 누르면 read_at을 한 번 남긴다.
 */
export const pushNoticeRecipients = sqliteTable(
  "push_notice_recipients",
  {
    noticeId: text("notice_id")
      .references(() => pushNotices.id, { onDelete: "cascade" })
      .notNull(),
    studentId: text("student_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    readAt: integer("read_at", { mode: "timestamp" }),
  },
  (table) => [
    primaryKey({ columns: [table.noticeId, table.studentId] }),
    index("push_notice_recipients_student_idx").on(table.studentId),
  ],
);

/** 공지 게시물을 안 읽은 학생에게 다시 알린 마지막 시각(0037). 10분 안에는 다시 보내지 않는다. */
export const postReminders = sqliteTable("post_reminders", {
  postId: text("post_id")
    .primaryKey()
    .references(() => posts.id, { onDelete: "cascade" }),
  lastRemindedAt: integer("last_reminded_at", { mode: "timestamp" }).notNull(),
});

/**
 * 커뮤니티 설문(0048, 0052). 관리자만 만들고 열고 닫으며, 설정에 따라 한 번 또는 여러 번 응답한다.
 * 상태: DRAFT(학생에게 안 보임) → OPEN(응답 받음) → CLOSED(마감). closes_at이 지나도 마감으로 본다.
 * request_id는 같은 만들기 요청(두 번 누름·재시도)을 하나로 만든다. opened_at은 처음 연 시각(새 설문 알림은 한 번만).
 */
export const surveys = sqliteTable(
  "surveys",
  {
    audience: text("audience", { enum: ["ALL", "ENROLLED"] }).default("ALL").notNull(),
    deletedAt: integer("deleted_at", { mode: "timestamp" }),
    publicResults: integer("public_results", { mode: "boolean" }).default(false).notNull(),
    repeatable: integer("repeatable", { mode: "boolean" }).default(false).notNull(),
    showNames: integer("show_names", { mode: "boolean" }).default(false).notNull(),
    id: text("id").primaryKey(),
    requestId: text("request_id").notNull(),
    title: text("title").notNull(),
    description: text("description").default("").notNull(),
    status: text("status", { enum: ["DRAFT", "OPEN", "CLOSED"] }).default("DRAFT").notNull(),
    closesAt: integer("closes_at", { mode: "timestamp" }),
    createdById: text("created_by_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
    openedAt: integer("opened_at", { mode: "timestamp" }),
    version: integer("version").default(1).notNull(),
  },
  (table) => [
    uniqueIndex("surveys_request_unique").on(table.requestId),
    index("surveys_status_created_idx").on(table.status, table.createdAt),
    check("surveys_status_check", sql`${table.status} IN ('DRAFT', 'OPEN', 'CLOSED')`),
    check("surveys_title_check", sql`length(trim(${table.title})) BETWEEN 1 AND 120`),
    check("surveys_description_check", sql`length(${table.description}) <= 2000`),
  ],
);

/**
 * 설문 질문. kind: SINGLE(하나 고르기)·MULTI(여러 개 고르기)·TEXT(여러 줄 글)·SCALE(1~5).
 * options는 선택지 이름의 JSON 배열(고르기 질문만), 답은 선택지 순번으로 남긴다. 응답 뒤에도 저장 순번은 유지한다.
 */
export const surveyQuestions = sqliteTable(
  "survey_questions",
  {
    id: text("id").primaryKey(),
    surveyId: text("survey_id")
      .references(() => surveys.id, { onDelete: "cascade" })
      .notNull(),
    position: integer("position").notNull(),
    kind: text("kind", { enum: ["SINGLE", "MULTI", "TEXT", "SCALE"] }).notNull(),
    prompt: text("prompt").notNull(),
    required: integer("required", { mode: "boolean" }).default(false).notNull(),
    options: text("options"),
    scaleMinLabel: text("scale_min_label"),
    scaleMaxLabel: text("scale_max_label"),
    /** 질문 아래에 보이는 예시·설명. 답의 뜻을 바꾸지 않아 응답이 생긴 뒤에도 고친다. */
    help: text("help").default("").notNull(),
    /** 고르기 질문의 마지막 "직접 입력" 선택지 이름. 없으면 그 선택지를 두지 않는다. 쓴 글은 답의 note에 남는다. */
    otherLabel: text("other_label"),
    showIf: text("show_if"),
    optionView: text("option_view"),
    removedAt: integer("removed_at", { mode: "timestamp" }),
    addedAt: integer("added_at", { mode: "timestamp" }),
  },
  (table) => [
    uniqueIndex("survey_questions_position_unique").on(table.surveyId, table.position),
    check("survey_questions_kind_check", sql`${table.kind} IN ('SINGLE', 'MULTI', 'TEXT', 'SCALE')`),
    check("survey_questions_prompt_check", sql`length(trim(${table.prompt})) BETWEEN 1 AND 300`),
  ],
);

/** 학생이 초안이 아닌 설문을 처음 열어 본 시각. */
export const surveyViews = sqliteTable(
  "survey_views",
  {
    surveyId: text("survey_id").references(() => surveys.id, { onDelete: "cascade" }).notNull(),
    profileId: text("profile_id").references(() => profiles.id, { onDelete: "cascade" }).notNull(),
    firstViewedAt: integer("first_viewed_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.surveyId, table.profileId] }),
    index("survey_views_profile_idx").on(table.profileId),
  ],
);

/**
 * 학생의 응답. 한 번 설문은 빈 entryKey로 고치고, 여러 번 설문은 요청마다 한 줄을 남긴다.
 * 마지막 제출 때 이름 표시 안내를 본 응답(named)만 관리자에게 이름과 함께 보인다.
 */
export const surveyResponses = sqliteTable(
  "survey_responses",
  {
    ackedAt: integer("acked_at", { mode: "timestamp" }),
    entryKey: text("entry_key").default("").notNull(),
    named: integer("named", { mode: "boolean" }).default(false).notNull(),
    id: text("id").primaryKey(),
    surveyId: text("survey_id")
      .references(() => surveys.id, { onDelete: "cascade" })
      .notNull(),
    studentId: text("student_id")
      .references(() => profiles.id, { onDelete: "cascade" })
      .notNull(),
    submittedAt: integer("submitted_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    uniqueIndex("survey_responses_survey_student_entry_unique").on(table.surveyId, table.studentId, table.entryKey),
    index("survey_responses_student_idx").on(table.studentId),
  ],
);

/** 응답의 질문별 답. 고르기는 선택지 순번(여러 개는 JSON 배열), 척도는 1~5, 글은 원문이다. 답하지 않은 질문은 줄이 없다. */
export const surveyAnswers = sqliteTable(
  "survey_answers",
  {
    responseId: text("response_id")
      .references(() => surveyResponses.id, { onDelete: "cascade" })
      .notNull(),
    questionId: text("question_id")
      .references(() => surveyQuestions.id, { onDelete: "cascade" })
      .notNull(),
    value: text("value").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.responseId, table.questionId] }),
    index("survey_answers_question_idx").on(table.questionId),
    check("survey_answers_value_check", sql`length(${table.value}) BETWEEN 1 AND 4000`),
  ],
);

/** 디깅한 아티스트와 레이블. SQLite lower()가 처리하지 못하는 이름도 앱에서 정규화한다. */
export const diggingNames = sqliteTable(
  "digging_names",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").references(() => profiles.id, { onDelete: "cascade" }).notNull(),
    kind: text("kind", { enum: ["artist", "label"] }).notNull(),
    name: text("name").notNull(),
    nameKey: text("name_key").notNull(),
    url: text("url"),
    note: text("note"),
    dugOn: text("dug_on").default(sql`(strftime('%Y-%m-%d', 'now', '+9 hours'))`).notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).default(sql`(strftime('%s', 'now'))`).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).default(sql`(strftime('%s', 'now'))`).notNull(),
  },
  (table) => [
    uniqueIndex("digging_names_user_kind_name_unique").on(table.userId, table.kind, table.nameKey),
    check("digging_names_payload_check", sql`${table.kind} IN ('artist', 'label')
      AND length(trim(${table.name})) BETWEEN 1 AND 200
      AND length(trim(${table.nameKey})) BETWEEN 1 AND 400
      AND (${table.url} IS NULL OR (length(${table.url}) BETWEEN 9 AND 2048 AND ${table.url} LIKE 'https://%'))
      AND (${table.note} IS NULL OR length(${table.note}) BETWEEN 1 AND 2000)
      AND ${table.createdAt} <= ${table.updatedAt}`),
    check("digging_names_dug_on_check", sql`length(${table.dugOn}) = 10`),
  ],
);

// 가이드 연습(0057). 오프라인에서 끝낸 순서도 보존하도록 시각은 밀리초로 남긴다.
export const guidePracticeResults = sqliteTable("guide_practice_results", {
  id: text("id").primaryKey(),
  profileId: text("profile_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  toolId: text("tool_id").notNull(),
  level: text("level").notNull(),
  passed: integer("passed", { mode: "boolean" }).notNull(),
  seconds: real("seconds").notNull(),
  detail: text("detail", { mode: "json" }).$type<Record<string, number>>().notNull(),
  finishedAt: integer("finished_at").notNull(),
}, (table) => [
  index("guide_practice_recent_idx").on(table.profileId, table.toolId, table.level, table.finishedAt),
]);

export const guidePracticeMissions = sqliteTable("guide_practice_missions", {
  profileId: text("profile_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  toolId: text("tool_id").notNull(),
  missionId: text("mission_id").notNull(),
  doneAt: integer("done_at").notNull(),
}, (table) => [primaryKey({ columns: [table.profileId, table.toolId, table.missionId] })]);
