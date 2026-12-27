import { and, eq, isNull, notInArray, sql } from "drizzle-orm";
import type { DbContext, DrizzleDb } from "@/db/client";
import {
  documentOperationLedger,
  documentTombstones,
  lessonGroups,
  privateNoteRevisions,
  privateNotes,
  profiles,
  type DocumentOperationType,
} from "@/db/schema";
import {
  PRIVATE_NOTE_REQUEST_HASH_VERSION,
  PRIVATE_NOTE_SNAPSHOT_HASH_VERSION,
  PRIVATE_NOTE_STORAGE_QUOTA_BYTES,
  PRIVATE_NOTE_TRASH_RETENTION_SECONDS,
  createPrivateNoteRequestHash,
  createPrivateNoteRequestHashForVersion,
  createPrivateNoteSnapshotHash,
  createPrivateNoteSnapshotHashForVersion,
  deriveDocumentOperationRecordId,
  derivePrivateNoteRevisionId,
  getPrivateNoteSnapshotBytes,
  type PrivateNoteCanonicalRequest,
  type PrivateNoteCanonicalSnapshot,
} from "@/lib/private-note-continuity";
import {
  documentImageClaimStatements,
  privateNoteMediaPurgeStatements,
} from "@/lib/media-lifecycle-atomic";
import { isCurrentLessonGroupMember, readNoteAccess, readNoteLifecycleAccess } from "@/lib/note-access";

type AtomicActor = {
  id: string;
  isAdmin: boolean;
};

type AtomicStatement = {
  query: string;
  params?: readonly unknown[];
};

type NoteHead = {
  id: string;
  studentId: string;
  authorId: string;
  /** 그룹 노트면 그룹 id. 접근은 관리자 또는 지금 그 그룹 멤버다(`resolveNoteAccess`). */
  groupId: string | null;
  /** 관리자가 학생 편집을 막았는지(0036). */
  studentReadOnly: boolean;
  title: string;
  contentHtml: string;
  noteDate: Date | null;
  createdAt: Date;
  updatedAt: Date;
  version: number;
  deletedAt: Date | null;
};

export type PrivateNoteResourceState = "ACTIVE" | "TRASHED" | "PURGED";

export type PrivateNoteMutationFailureReason =
  | "COLLAB_STALE"
  | "VERSION_CONFLICT"
  | "TRASHED"
  | "PURGED"
  | "OPERATION_PAYLOAD_CONFLICT"
  | "OPERATION_VERSION_UNSUPPORTED"
  | "RETENTION_NOT_EXPIRED"
  | "RETENTION_EXPIRED"
  | "DOCUMENT_TOO_LARGE"
  | "STORAGE_QUOTA_EXCEEDED"
  | "NOT_FOUND_OR_FORBIDDEN"
  | "INTERNAL_INVARIANT_FAILURE";

export type PrivateNoteMutationResult =
  | {
      ok: true;
      noteId: string;
      replayed: boolean;
      resourceState: PrivateNoteResourceState;
      operationResultRevision: number;
      currentRevision: number | null;
      createdAt?: Date;
    }
  | {
      ok: false;
      reason: PrivateNoteMutationFailureReason;
      noteId?: string;
      currentRevision?: number;
    };

type CreatePrivateNoteWrite = {
  actor: AtomicActor;
  subjectId: string;
  /**
   * 그룹 노트로 만들 그룹. 있으면 subjectId는 만든 사람 본인이어야 하고(용량도 만든 사람 기준),
   * 학생은 지금 그 그룹 멤버일 때만, 관리자는 있는 그룹이면 만든다(같은 INSERT 안에서 확인).
   */
  groupId?: string | null;
  noteId: string;
  operationId: string;
  title: string;
  contentHtml: string;
  noteDate: Date | null;
  now: Date;
};

type UpdatePrivateNoteWrite = {
  actor: AtomicActor;
  noteId: string;
  operationId: string;
  baseRevision: number;
  title: string;
  contentHtml: string;
  noteDate: Date | null;
  /**
   * 공동 편집 저장이 시작 시점에 고정한 room generation. 있으면 lifecycle 표지(마지막 revision 복원 번호)가
   * 같을 때만 같은 원자 쓰기 안에서 반영한다. 없으면(혼자 모드) 확인하지 않는다.
   */
  collabEpoch?: number;
  /** room이 기록한 이 버전의 실제 편집자(쓰기 권한으로 거른 값). 버전 이력 표시에만 쓴다. */
  contributorIds?: readonly string[] | null;
  now: Date;
};

type LifecyclePrivateNoteWrite = {
  actor: AtomicActor;
  noteId: string;
  operationId: string;
  baseRevision: number;
  now: Date;
};

type RestorePrivateNoteRevisionWrite = LifecyclePrivateNoteWrite & {
  /** 체크포인트 뒤 SQL 조건에만 쓴다. 영수증은 최초 요청의 baseRevision으로 비교한다. */
  writeBaseRevision?: number;
  revisionNumber: number;
};

const CONDITIONAL_WRITE_SENTINEL: AtomicStatement = {
  query:
    "INSERT INTO document_batch_abort_guard (reason) " +
    "SELECT 'CONDITIONAL_WRITE' WHERE changes() <> 1",
};

function epochSeconds(value: Date | null): number | null {
  return value ? Math.floor(value.getTime() / 1000) : null;
}

function persistedDate(value: Date): Date {
  return new Date(epochSeconds(value)! * 1000);
}

function asReadDb(context: DbContext): DrizzleDb {
  return context.db as unknown as DrizzleDb;
}

async function executeAtomically(
  context: DbContext,
  statements: readonly AtomicStatement[],
): Promise<void> {
  if (context.kind === "d1") {
    await context.db.$client.batch(
      statements.map((statement) =>
        context.db.$client
          .prepare(statement.query)
          .bind(...(statement.params ?? [])),
      ),
    );
    return;
  }

  context.db.$client.transaction(() => {
    for (const statement of statements) {
      context.db.$client
        .prepare(statement.query)
        .run(...(statement.params ?? []));
    }
  })();
}

async function findNote(context: DbContext, noteId: string): Promise<NoteHead | null> {
  const db = asReadDb(context);
  const [note] = await db
    .select({
      id: privateNotes.id,
      studentId: privateNotes.studentId,
      authorId: privateNotes.authorId,
      groupId: privateNotes.groupId,
      studentReadOnly: privateNotes.studentReadOnly,
      title: privateNotes.title,
      contentHtml: privateNotes.contentHtml,
      noteDate: privateNotes.noteDate,
      createdAt: privateNotes.createdAt,
      updatedAt: privateNotes.updatedAt,
      version: privateNotes.version,
      deletedAt: privateNotes.deletedAt,
    })
    .from(privateNotes)
    .where(eq(privateNotes.id, noteId))
    .limit(1);

  return note ?? null;
}

async function findTombstone(context: DbContext, noteId: string) {
  const db = asReadDb(context);
  const [tombstone] = await db
    .select({
      resourceId: documentTombstones.resourceId,
      subjectId: documentTombstones.subjectId,
      ownerId: documentTombstones.ownerId,
      groupId: documentTombstones.groupId,
      sourceVersion: documentTombstones.sourceVersion,
    })
    .from(documentTombstones)
    .where(
      and(
        eq(documentTombstones.resourceType, "PRIVATE_NOTE"),
        eq(documentTombstones.resourceId, noteId),
      ),
    )
    .limit(1);
  return tombstone ?? null;
}

async function getStorageUsageBytes(
  context: DbContext,
  subjectId: string,
): Promise<number> {
  const db = asReadDb(context);
  const [headUsage] = await db
    .select({
      bytes: sql<number>`coalesce(sum(length(cast(${privateNotes.title} as blob)) + length(cast(${privateNotes.contentHtml} as blob))), 0)`,
    })
    .from(privateNotes)
    .where(eq(privateNotes.studentId, subjectId));
  const [revisionUsage] = await db
    .select({
      bytes: sql<number>`coalesce(sum(length(cast(${privateNoteRevisions.title} as blob)) + length(cast(${privateNoteRevisions.contentHtml} as blob))), 0)`,
    })
    .from(privateNoteRevisions)
    .innerJoin(privateNotes, eq(privateNoteRevisions.noteId, privateNotes.id))
    .where(
      and(
        eq(privateNotes.studentId, subjectId),
        notInArray(privateNoteRevisions.changeType, ["TRASH", "RESTORE_TRASH"]),
      ),
    );

  return Number(headUsage?.bytes ?? 0) + Number(revisionUsage?.bytes ?? 0);
}

async function isActiveLessonGroup(context: DbContext, groupId: string): Promise<boolean> {
  const [group] = await asReadDb(context)
    .select({ id: lessonGroups.id })
    .from(lessonGroups)
    .where(and(eq(lessonGroups.id, groupId), isNull(lessonGroups.dissolvedAt)))
    .limit(1);
  return Boolean(group);
}

function canReadSubject(actor: AtomicActor, subjectId: string): boolean {
  return actor.isAdmin || actor.id === subjectId;
}

/** 지운 노트의 PURGED 응답을 받을 수 있는지: 그룹 노트는 관리자·지금 멤버, 개인 노트는 관리자·그 학생. */
async function canSeeTombstone(
  context: DbContext,
  actor: AtomicActor,
  tombstone: { subjectId: string; groupId: string | null },
): Promise<boolean> {
  if (actor.isAdmin) return true;
  if (tombstone.groupId) return isCurrentLessonGroupMember(context, actor.id, tombstone.groupId);
  return actor.id === tombstone.subjectId;
}

/** 노트를 고칠 수 있는지(개인: 그 학생 본인·관리자 — 2026-11-23부터 Stann이 만든 노트도, 그룹: 관리자·지금 멤버). */
async function canMutateNote(context: DbContext, actor: AtomicActor, note: NoteHead): Promise<boolean> {
  return (await readNoteAccess(context, actor, note)) === "write";
}

/** 휴지통 이동·휴지통 복원을 할 수 있는지(개인: 작성자 본인·관리자, 그룹: 관리자·지금 멤버). */
async function canManageNoteLifecycle(context: DbContext, actor: AtomicActor, note: NoteHead): Promise<boolean> {
  return readNoteLifecycleAccess(context, actor, note);
}

/**
 * 쓰기 문장의 권한 조건(`scope`: 편집 "edit" 또는 휴지통 이동·복원 "lifecycle"). 미리 읽은 판단과 같은 규칙을 같은 batch 안에서 현재 행·멤버십으로 다시 확인한다
 * (그 사이 그룹에서 빠진 멤버의 쓰기는 조건부 쓰기 실패로 거절된다). `private_notes` 행을 대상으로 하는 문장 안에서만 쓴다.
 */
function noteWriteAccessSql(
  actor: AtomicActor,
  scope: "edit" | "lifecycle" = "edit",
): { clause: string; params: readonly unknown[] } {
  // 개인 노트: 편집은 그 학생 본인(2026-11-23, Stann이 만든 노트도), 휴지통 이동·복원은 작성자 본인. 관리자는 둘 다.
  const personalColumn = scope === "edit" ? "private_notes.student_id" : "private_notes.author_id";
  // 관리자가 학생 편집을 막은 노트(0036)는 작성자 본인이 아닌 학생·멤버의 편집·휴지통 이동을 같은 batch 안에서 거절한다.
  return {
    clause: `(? = 1
      OR ((private_notes.student_read_only = 0 OR private_notes.author_id = ?) AND (
        (private_notes.group_id IS NULL AND ${personalColumn} = ?)
        OR (private_notes.group_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM lesson_group_members AS access_member
          WHERE access_member.student_id = ? AND access_member.group_id = private_notes.group_id
        ))
      )))`,
    params: [Number(actor.isAdmin), actor.id, actor.id, actor.id],
  };
}

async function resolveReceiptReplay(
  context: DbContext,
  input: {
    actor: AtomicActor;
    operationId: string;
    operationType: DocumentOperationType;
    request: PrivateNoteCanonicalRequest;
  },
): Promise<PrivateNoteMutationResult | null> {
  const db = asReadDb(context);
  const [receipt] = await db
    .select()
    .from(documentOperationLedger)
    .where(
      and(
        eq(documentOperationLedger.actorId, input.actor.id),
        eq(documentOperationLedger.operationId, input.operationId),
      ),
    )
    .limit(1);

  if (!receipt) return null;
  if (!canReadSubject(input.actor, receipt.subjectId)) {
    // 그룹 노트는 만든 사람이 subject다. 다른 멤버의 영수증은 지금 그 노트를 고칠 수 있을 때만 이어 받는다.
    const groupNote = input.operationType === "CREATE" || input.operationType === "PURGE"
      ? null
      : await findNote(context, receipt.resourceId);
    if (!groupNote && input.operationType !== "CREATE" && input.operationType !== "PURGE") {
      // 그 사이 영구 삭제된 그룹 노트: 지금 멤버면 PURGED로 알린다.
      const tombstone = await findTombstone(context, receipt.resourceId);
      if (tombstone?.groupId && (await canSeeTombstone(context, input.actor, tombstone))) {
        return { ok: false, reason: "PURGED", noteId: receipt.resourceId };
      }
      return { ok: false, reason: "NOT_FOUND_OR_FORBIDDEN" };
    }
    if (!groupNote?.groupId || !(await canMutateNote(context, input.actor, groupNote))) {
      return { ok: false, reason: "NOT_FOUND_OR_FORBIDDEN" };
    }
  }
  const requestHash = createPrivateNoteRequestHashForVersion(
    input.request,
    receipt.requestHashVersion,
  );
  if (!requestHash) {
    return { ok: false, reason: "OPERATION_VERSION_UNSUPPORTED" };
  }
  if (
    receipt.operationType !== input.operationType ||
    receipt.requestHash !== requestHash
  ) {
    return {
      ok: false,
      reason: "OPERATION_PAYLOAD_CONFLICT",
      noteId: receipt.resourceId,
    };
  }

  const note = await findNote(context, receipt.resourceId);
  const tombstone = note ? null : await findTombstone(context, receipt.resourceId);

  if (input.operationType === "PURGE") {
    if (!input.actor.isAdmin || !tombstone) {
      return { ok: false, reason: "NOT_FOUND_OR_FORBIDDEN" };
    }
    return {
      ok: true,
      noteId: receipt.resourceId,
      replayed: true,
      resourceState: "PURGED",
      operationResultRevision: receipt.resultRevision,
      currentRevision: null,
    };
  }

  if (tombstone) {
    return { ok: false, reason: "PURGED", noteId: receipt.resourceId };
  }
  if (!note || note.studentId !== receipt.subjectId) {
    return { ok: false, reason: "NOT_FOUND_OR_FORBIDDEN" };
  }
  if (input.operationType !== "CREATE" && !(await canMutateNote(context, input.actor, note))) {
    return { ok: false, reason: "NOT_FOUND_OR_FORBIDDEN" };
  }
  if (
    (input.operationType === "TRASH" || input.operationType === "RESTORE_TRASH") &&
    !(await canManageNoteLifecycle(context, input.actor, note))
  ) {
    return { ok: false, reason: "NOT_FOUND_OR_FORBIDDEN" };
  }

  if (input.operationType === "TRASH") {
    return {
      ok: true,
      noteId: note.id,
      replayed: true,
      resourceState: note.deletedAt ? "TRASHED" : "ACTIVE",
      operationResultRevision: receipt.resultRevision,
      currentRevision: note.version,
      createdAt: note.createdAt,
    };
  }
  if (input.operationType === "RESTORE_TRASH") {
    return {
      ok: true,
      noteId: note.id,
      replayed: true,
      resourceState: note.deletedAt ? "TRASHED" : "ACTIVE",
      operationResultRevision: receipt.resultRevision,
      currentRevision: note.version,
      createdAt: note.createdAt,
    };
  }
  if (note.deletedAt) {
    return { ok: false, reason: "TRASHED", noteId: note.id, currentRevision: note.version };
  }

  return {
    ok: true,
    noteId: note.id,
    replayed: true,
    resourceState: "ACTIVE",
    operationResultRevision: receipt.resultRevision,
    currentRevision: note.version,
    createdAt: note.createdAt,
  };
}

function ledgerInsertStatement(input: {
  recordId: string;
  operationId: string;
  actorId: string;
  subjectId: string;
  operationType: DocumentOperationType;
  noteId: string;
  requestHash: string;
  resultRevision: number;
  now: Date;
}): AtomicStatement {
  return {
    query: `
      INSERT INTO document_operation_ledger (
        id, operation_id, actor_id, subject_id, resource_type,
        operation_type, resource_id, request_hash, request_hash_version,
        result_revision, created_at
      ) VALUES (?, ?, ?, ?, 'PRIVATE_NOTE', ?, ?, ?, ?, ?, ?)
    `,
    params: [
      input.recordId,
      input.operationId,
      input.actorId,
      input.subjectId,
      input.operationType,
      input.noteId,
      input.requestHash,
      PRIVATE_NOTE_REQUEST_HASH_VERSION,
      input.resultRevision,
      epochSeconds(input.now),
    ],
  };
}

function revisionInsertStatement(input: {
  revisionId: string;
  noteId: string;
  revisionNumber: number;
  changeType: Exclude<DocumentOperationType, "PURGE">;
  snapshot: PrivateNoteCanonicalSnapshot;
  actorId: string;
  /** 공동 편집 저장의 실제 편집자(room 기록). 없으면 null(이력은 actor를 보인다). */
  contributorIds?: readonly string[] | null;
  restoredFromRevision?: number | null;
  operationRecordId: string;
  now: Date;
}): AtomicStatement {
  return {
    query: `
      INSERT INTO private_note_revisions (
        id, note_id, revision_number, change_type, title, content_html,
        note_date, deleted_at, snapshot_hash, snapshot_hash_version,
        actor_id, contributor_ids, restored_from_revision, operation_record_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    params: [
      input.revisionId,
      input.noteId,
      input.revisionNumber,
      input.changeType,
      input.snapshot.title,
      input.snapshot.contentHtml,
      epochSeconds(input.snapshot.noteDate),
      epochSeconds(input.snapshot.deletedAt),
      createPrivateNoteSnapshotHash(input.snapshot),
      PRIVATE_NOTE_SNAPSHOT_HASH_VERSION,
      input.actorId,
      input.contributorIds && input.contributorIds.length > 0 ? JSON.stringify(input.contributorIds) : null,
      input.restoredFromRevision ?? null,
      input.operationRecordId,
      epochSeconds(input.now),
    ],
  };
}

/**
 * lifecycle 표지(L): 본문을 바꾸는 lifecycle은 revision 복원뿐이므로 마지막 RESTORE_REVISION 번호(없으면 0)다.
 * 휴지통 이동·복구는 표지를 바꾸지 않는다. 조건부 쓰기는 같은 식을 `private_notes` 행에 상관시켜 쓴다.
 */
const PRIVATE_NOTE_LIFECYCLE_MARKER_SQL = `coalesce((
  SELECT max(marker_revision.revision_number)
  FROM private_note_revisions AS marker_revision
  WHERE marker_revision.note_id = private_notes.id
    AND marker_revision.change_type = 'RESTORE_REVISION'
), 0)`;

function collabEpochCondition(collabEpoch: number | undefined): {
  clause: string;
  params: readonly unknown[];
} {
  return collabEpoch === undefined
    ? { clause: "", params: [] }
    : { clause: ` AND ${PRIVATE_NOTE_LIFECYCLE_MARKER_SQL} = ?`, params: [collabEpoch] };
}

/**
 * 노트 select에 넣는 lifecycle 표지 식(마지막 RESTORE_REVISION 번호, 없으면 0). 권한·삭제 상태와 같은 조회에서 읽을 때 쓴다.
 * 바깥 테이블을 이름으로 가리키므로 `FROM private_notes` 조회 안에서만 쓴다.
 */
export const privateNoteLifecycleSql = sql<number>`coalesce((SELECT max(lifecycle_revision.revision_number) FROM private_note_revisions AS lifecycle_revision WHERE lifecycle_revision.note_id = "private_notes"."id" AND lifecycle_revision.change_type = 'RESTORE_REVISION'), 0)`;

export async function readPrivateNoteLifecycleMarker(
  context: DbContext,
  noteId: string,
): Promise<number> {
  const db = asReadDb(context);
  const [row] = await db
    .select({ marker: sql<number>`coalesce(max(${privateNoteRevisions.revisionNumber}), 0)` })
    .from(privateNoteRevisions)
    .where(
      and(
        eq(privateNoteRevisions.noteId, noteId),
        eq(privateNoteRevisions.changeType, "RESTORE_REVISION"),
      ),
    );
  return Number(row?.marker ?? 0);
}

async function isCollabEpochStale(
  context: DbContext,
  noteId: string,
  collabEpoch: number | undefined,
): Promise<boolean> {
  if (collabEpoch === undefined) return false;
  return (await readPrivateNoteLifecycleMarker(context, noteId)) !== collabEpoch;
}

async function classifyMissingMutation(
  context: DbContext,
  actor: AtomicActor,
  noteId: string,
  baseRevision?: number,
  collabEpoch?: number,
): Promise<PrivateNoteMutationResult> {
  const note = await findNote(context, noteId);
  if (note) {
    if (!(await canMutateNote(context, actor, note))) {
      return { ok: false, reason: "NOT_FOUND_OR_FORBIDDEN" };
    }
    if (note.deletedAt) {
      return { ok: false, reason: "TRASHED", noteId, currentRevision: note.version };
    }
    // 복원이 먼저 commit됐으면 version도 바뀌었지만, 옛 generation 저장은 재시도하지 않도록 먼저 분류한다.
    if (await isCollabEpochStale(context, noteId, collabEpoch)) {
      return { ok: false, reason: "COLLAB_STALE", noteId, currentRevision: note.version };
    }
    if (baseRevision !== undefined && note.version !== baseRevision) {
      return {
        ok: false,
        reason: "VERSION_CONFLICT",
        noteId,
        currentRevision: note.version,
      };
    }
    return { ok: false, reason: "INTERNAL_INVARIANT_FAILURE" };
  }

  const tombstone = await findTombstone(context, noteId);
  if (tombstone && (await canSeeTombstone(context, actor, tombstone))) {
    return { ok: false, reason: "PURGED", noteId };
  }
  return { ok: false, reason: "NOT_FOUND_OR_FORBIDDEN" };
}

export async function createPrivateNoteAtomically(
  context: DbContext,
  write: CreatePrivateNoteWrite,
): Promise<PrivateNoteMutationResult> {
  const request: PrivateNoteCanonicalRequest = {
    operationType: "CREATE",
    resourceId: write.noteId,
    subjectId: write.subjectId,
    baseRevision: null,
    title: write.title,
    contentHtml: write.contentHtml,
    noteDate: write.noteDate,
    groupId: write.groupId ?? null,
  };
  const requestHash = createPrivateNoteRequestHash(request);
  const replay = await resolveReceiptReplay(context, {
    actor: write.actor,
    operationId: write.operationId,
    operationType: "CREATE",
    request,
  });
  if (replay) return replay;

  const groupId = write.groupId ?? null;
  // 그룹 노트의 subject(student_id·용량 주체)는 만든 사람 본인이다.
  if (groupId && write.subjectId !== write.actor.id) {
    return { ok: false, reason: "NOT_FOUND_OR_FORBIDDEN" };
  }

  const tombstone = await findTombstone(context, write.noteId);
  if (tombstone) {
    return (await canSeeTombstone(context, write.actor, tombstone))
      ? { ok: false, reason: "PURGED", noteId: write.noteId }
      : { ok: false, reason: "NOT_FOUND_OR_FORBIDDEN" };
  }

  const existing = await findNote(context, write.noteId);
  const recordId = deriveDocumentOperationRecordId(write.actor.id, write.operationId);
  if (existing) {
    if (
      existing.studentId !== write.subjectId ||
      existing.authorId !== write.actor.id ||
      existing.groupId !== groupId ||
      !canReadSubject(write.actor, existing.studentId)
    ) {
      return { ok: false, reason: "NOT_FOUND_OR_FORBIDDEN" };
    }
    if (existing.deletedAt) {
      return { ok: false, reason: "TRASHED", noteId: write.noteId, currentRevision: existing.version };
    }
    const samePayload =
      existing.title === write.title &&
      existing.contentHtml === write.contentHtml &&
      epochSeconds(existing.noteDate) === epochSeconds(write.noteDate);
    if (!samePayload) {
      return {
        ok: false,
        reason: "OPERATION_PAYLOAD_CONFLICT",
        noteId: write.noteId,
        currentRevision: existing.version,
      };
    }

    try {
      await executeAtomically(context, [
        {
          query: `
            INSERT INTO document_operation_ledger (
              id, operation_id, actor_id, subject_id, resource_type,
              operation_type, resource_id, request_hash, request_hash_version,
              result_revision, created_at
            )
            SELECT ?, ?, ?, student_id, 'PRIVATE_NOTE', 'CREATE', id, ?, ?, version, ?
            FROM private_notes
            WHERE id = ? AND student_id = ? AND author_id = ? AND group_id IS ?
              AND deleted_at IS NULL AND title = ? AND content_html = ?
              AND note_date IS ?
          `,
          params: [
            recordId,
            write.operationId,
            write.actor.id,
            requestHash,
            PRIVATE_NOTE_REQUEST_HASH_VERSION,
            epochSeconds(write.now),
            write.noteId,
            write.subjectId,
            write.actor.id,
            groupId,
            write.title,
            write.contentHtml,
            epochSeconds(write.noteDate),
          ],
        },
        CONDITIONAL_WRITE_SENTINEL,
      ]);
      return {
        ok: true,
        noteId: write.noteId,
        replayed: true,
        resourceState: "ACTIVE",
        operationResultRevision: existing.version,
        currentRevision: existing.version,
        createdAt: existing.createdAt,
      };
    } catch {
      return (
        (await resolveReceiptReplay(context, {
          actor: write.actor,
          operationId: write.operationId,
          operationType: "CREATE",
          request,
        })) ?? { ok: false, reason: "INTERNAL_INVARIANT_FAILURE" }
      );
    }
  }

  const snapshot: PrivateNoteCanonicalSnapshot = {
    title: write.title,
    contentHtml: write.contentHtml,
    noteDate: write.noteDate,
    deletedAt: null,
  };
  const newStorageBytes = getPrivateNoteSnapshotBytes(snapshot) * 2;
  const revisionId = derivePrivateNoteRevisionId(write.actor.id, write.operationId);

  try {
    await executeAtomically(context, [
      ledgerInsertStatement({
        recordId,
        operationId: write.operationId,
        actorId: write.actor.id,
        subjectId: write.subjectId,
        operationType: "CREATE",
        noteId: write.noteId,
        requestHash,
        resultRevision: 1,
        now: write.now,
      }),
      {
        query: `
          INSERT INTO private_notes (
            id, student_id, author_id, group_id, title, content_html, note_date,
            created_at, updated_at, version, deleted_at, deleted_by_id
          )
          SELECT ?, profile.id, ?, ?, ?, ?, ?, ?, ?, 1, NULL, NULL
          FROM profiles AS profile
          WHERE profile.id = ? AND (? = 1 OR profile.id = ?)
            AND (
              ? IS NULL
              OR (
                profile.id = ?
                AND EXISTS (SELECT 1 FROM lesson_groups WHERE id = ? AND dissolved_at IS NULL)
                AND (? = 1 OR EXISTS (
                  SELECT 1 FROM lesson_group_members AS access_member
                  WHERE access_member.student_id = profile.id AND access_member.group_id = ?
                ))
              )
            )
            AND (
              coalesce((
                SELECT sum(length(cast(title AS blob)) + length(cast(content_html AS blob)))
                FROM private_notes WHERE student_id = ?
              ), 0)
              + coalesce((
                SELECT sum(length(cast(revision.title AS blob)) + length(cast(revision.content_html AS blob)))
                FROM private_note_revisions AS revision
                JOIN private_notes AS note ON note.id = revision.note_id
                WHERE note.student_id = ?
                  AND revision.change_type NOT IN ('TRASH', 'RESTORE_TRASH')
              ), 0)
              + ?
            ) <= ?
        `,
        params: [
          write.noteId,
          write.actor.id,
          groupId,
          write.title,
          write.contentHtml,
          epochSeconds(write.noteDate),
          epochSeconds(write.now),
          epochSeconds(write.now),
          write.subjectId,
          Number(write.actor.isAdmin),
          write.actor.id,
          groupId,
          write.actor.id,
          groupId,
          Number(write.actor.isAdmin),
          groupId,
          write.subjectId,
          write.subjectId,
          newStorageBytes,
          PRIVATE_NOTE_STORAGE_QUOTA_BYTES,
        ],
      },
      CONDITIONAL_WRITE_SENTINEL,
      ...documentImageClaimStatements({
        contentHtml: write.contentHtml,
        ownerId: write.actor.id,
        resourceType: "PRIVATE_NOTE",
        resourceId: write.noteId,
        now: write.now,
      }),
      revisionInsertStatement({
        revisionId,
        noteId: write.noteId,
        revisionNumber: 1,
        changeType: "CREATE",
        snapshot,
        actorId: write.actor.id,
        operationRecordId: recordId,
        now: write.now,
      }),
    ]);

    return {
      ok: true,
      noteId: write.noteId,
      replayed: false,
      resourceState: "ACTIVE",
      operationResultRevision: 1,
      currentRevision: 1,
      createdAt: persistedDate(write.now),
    };
  } catch {
    const racedReplay = await resolveReceiptReplay(context, {
      actor: write.actor,
      operationId: write.operationId,
      operationType: "CREATE",
      request,
    });
    if (racedReplay) return racedReplay;
    const [profile] = await asReadDb(context)
      .select({ id: profiles.id })
      .from(profiles)
      .where(eq(profiles.id, write.subjectId))
      .limit(1);
    if (!profile || !canReadSubject(write.actor, write.subjectId)) {
      return { ok: false, reason: "NOT_FOUND_OR_FORBIDDEN" };
    }
    if (groupId) {
      const [group] = await asReadDb(context)
        .select({ id: lessonGroups.id })
        .from(lessonGroups)
        .where(and(eq(lessonGroups.id, groupId), isNull(lessonGroups.dissolvedAt)))
        .limit(1);
      if (!group || !(write.actor.isAdmin || (await isCurrentLessonGroupMember(context, write.actor.id, groupId)))) {
        return { ok: false, reason: "NOT_FOUND_OR_FORBIDDEN" };
      }
    }
    const usage = await getStorageUsageBytes(context, write.subjectId);
    if (usage + newStorageBytes > PRIVATE_NOTE_STORAGE_QUOTA_BYTES) {
      return { ok: false, reason: "STORAGE_QUOTA_EXCEEDED" };
    }
    return { ok: false, reason: "INTERNAL_INVARIANT_FAILURE" };
  }
}

/** 자동 저장 이력 보관 단계: 최근 7일은 10분마다 하나, 90일까지는 하루(KST)마다 하나, 그 뒤는 지운다. */
export const PRIVATE_NOTE_REVISION_RETENTION = {
  fineWindowSeconds: 7 * 86_400,
  fineBucketSeconds: 600,
  coarseWindowSeconds: 90 * 86_400,
  coarseBucketOffsetSeconds: 9 * 3_600,
  coarseBucketSeconds: 86_400,
  batchLimit: 500,
} as const;

/**
 * 같은 학생 노트들의 UPDATE 이력을 보관 단계에 맞게 솎는다. 각 구간에서는 가장 늦은 이력 하나만 남기고,
 * 최신 이력(head version)과 CREATE·복원·휴지통 이력은 건드리지 않는다(DB trigger도 같은 범위만 허용한다).
 * 저장 성공 뒤 best-effort로 부른다.
 */
export async function prunePrivateNoteRevisions(
  context: DbContext,
  input: { noteId: string; now: Date },
): Promise<void> {
  const retention = PRIVATE_NOTE_REVISION_RETENTION;
  const now = epochSeconds(input.now)!;
  const fineSince = now - retention.fineWindowSeconds;
  const coarseSince = now - retention.coarseWindowSeconds;
  const bucket = `CASE
        WHEN revision.created_at >= ${fineSince} THEN 'f' || (revision.created_at / ${retention.fineBucketSeconds})
        WHEN revision.created_at >= ${coarseSince} THEN 'd' || ((revision.created_at + ${retention.coarseBucketOffsetSeconds}) / ${retention.coarseBucketSeconds})
        ELSE NULL
      END`;
  await executeAtomically(context, [
    {
      query: `DELETE FROM private_note_revisions
        WHERE id IN (
          SELECT ranked.id FROM (
            SELECT revision.id AS id,
              ${bucket} AS bucket,
              ROW_NUMBER() OVER (
                PARTITION BY revision.note_id, ${bucket}
                ORDER BY revision.revision_number DESC
              ) AS bucket_rank
            FROM private_note_revisions AS revision
            JOIN private_notes AS note ON note.id = revision.note_id
            WHERE note.student_id = (SELECT owner.student_id FROM private_notes AS owner WHERE owner.id = ?)
              AND revision.change_type = 'UPDATE'
              AND revision.revision_number < note.version
          ) AS ranked
          WHERE ranked.bucket IS NULL OR ranked.bucket_rank > 1
          LIMIT ${retention.batchLimit}
        )`,
      params: [input.noteId],
    },
  ]);
}

export async function updatePrivateNoteAtomically(
  context: DbContext,
  write: UpdatePrivateNoteWrite,
): Promise<PrivateNoteMutationResult> {
  const existing = await findNote(context, write.noteId);
  const tombstone = existing ? null : await findTombstone(context, write.noteId);
  const subjectId = existing?.studentId ?? tombstone?.subjectId ?? "unknown";
  const request: PrivateNoteCanonicalRequest = {
    operationType: "UPDATE",
    resourceId: write.noteId,
    subjectId,
    baseRevision: write.baseRevision,
    title: write.title,
    contentHtml: write.contentHtml,
    noteDate: write.noteDate,
  };
  const requestHash = createPrivateNoteRequestHash(request);
  const replay = await resolveReceiptReplay(context, {
    actor: write.actor,
    operationId: write.operationId,
    operationType: "UPDATE",
    request,
  });
  if (replay) return replay;
  if (!existing) {
    return classifyMissingMutation(
      context,
      write.actor,
      write.noteId,
      write.baseRevision,
      write.collabEpoch,
    );
  }
  if (!(await canMutateNote(context, write.actor, existing))) {
    return { ok: false, reason: "NOT_FOUND_OR_FORBIDDEN" };
  }
  if (existing.deletedAt) {
    return { ok: false, reason: "TRASHED", noteId: write.noteId, currentRevision: existing.version };
  }
  if (await isCollabEpochStale(context, write.noteId, write.collabEpoch)) {
    return { ok: false, reason: "COLLAB_STALE", noteId: write.noteId, currentRevision: existing.version };
  }
  if (existing.version !== write.baseRevision) {
    return {
      ok: false,
      reason: "VERSION_CONFLICT",
      noteId: write.noteId,
      currentRevision: existing.version,
    };
  }

  const recordId = deriveDocumentOperationRecordId(write.actor.id, write.operationId);
  const collabCondition = collabEpochCondition(write.collabEpoch);
  const writeAccess = noteWriteAccessSql(write.actor);
  const alreadyCurrent =
    existing.title === write.title &&
    existing.contentHtml === write.contentHtml &&
    epochSeconds(existing.noteDate) === epochSeconds(write.noteDate);

  if (alreadyCurrent) {
    try {
      await executeAtomically(context, [
        {
          query: `
            INSERT INTO document_operation_ledger (
              id, operation_id, actor_id, subject_id, resource_type,
              operation_type, resource_id, request_hash, request_hash_version,
              result_revision, created_at
            )
            SELECT ?, ?, ?, student_id, 'PRIVATE_NOTE', 'UPDATE', id, ?, ?, version, ?
            FROM private_notes
            WHERE id = ? AND version = ? AND deleted_at IS NULL
              AND ${writeAccess.clause}
              AND title = ? AND content_html = ? AND note_date IS ?${collabCondition.clause}
          `,
          params: [
            recordId,
            write.operationId,
            write.actor.id,
            requestHash,
            PRIVATE_NOTE_REQUEST_HASH_VERSION,
            epochSeconds(write.now),
            write.noteId,
            write.baseRevision,
            ...writeAccess.params,
            write.title,
            write.contentHtml,
            epochSeconds(write.noteDate),
            ...collabCondition.params,
          ],
        },
        CONDITIONAL_WRITE_SENTINEL,
      ]);
      return {
        ok: true,
        noteId: write.noteId,
        replayed: false,
        resourceState: "ACTIVE",
        operationResultRevision: existing.version,
        currentRevision: existing.version,
        createdAt: existing.createdAt,
      };
    } catch {
      return (
        (await resolveReceiptReplay(context, {
          actor: write.actor,
          operationId: write.operationId,
          operationType: "UPDATE",
          request,
        })) ??
        (await classifyMissingMutation(
          context,
          write.actor,
          write.noteId,
          write.baseRevision,
          write.collabEpoch,
        ))
      );
    }
  }

  const nextRevision = existing.version + 1;
  const snapshot: PrivateNoteCanonicalSnapshot = {
    title: write.title,
    contentHtml: write.contentHtml,
    noteDate: write.noteDate,
    deletedAt: null,
  };
  const nextSnapshotBytes = getPrivateNoteSnapshotBytes(snapshot);
  const revisionId = derivePrivateNoteRevisionId(write.actor.id, write.operationId);

  try {
    await executeAtomically(context, [
      ledgerInsertStatement({
        recordId,
        operationId: write.operationId,
        actorId: write.actor.id,
        subjectId: existing.studentId,
        operationType: "UPDATE",
        noteId: write.noteId,
        requestHash,
        resultRevision: nextRevision,
        now: write.now,
      }),
      {
        query: `
          UPDATE private_notes
          SET title = ?, content_html = ?, note_date = ?, updated_at = ?,
              version = version + 1
          WHERE id = ? AND version = ? AND deleted_at IS NULL
            AND ${writeAccess.clause}
            AND (
              coalesce((
                SELECT sum(length(cast(head.title AS blob)) + length(cast(head.content_html AS blob)))
                FROM private_notes AS head
                WHERE head.student_id = private_notes.student_id
              ), 0)
              + coalesce((
                SELECT sum(length(cast(revision.title AS blob)) + length(cast(revision.content_html AS blob)))
                FROM private_note_revisions AS revision
                JOIN private_notes AS owner ON owner.id = revision.note_id
                WHERE owner.student_id = private_notes.student_id
                  AND revision.change_type NOT IN ('TRASH', 'RESTORE_TRASH')
              ), 0)
              - length(cast(private_notes.title AS blob))
              - length(cast(private_notes.content_html AS blob))
              + (? * 2)
            ) <= ?${collabCondition.clause}
        `,
        params: [
          write.title,
          write.contentHtml,
          epochSeconds(write.noteDate),
          epochSeconds(write.now),
          write.noteId,
          write.baseRevision,
          ...writeAccess.params,
          nextSnapshotBytes,
          PRIVATE_NOTE_STORAGE_QUOTA_BYTES,
          ...collabCondition.params,
        ],
      },
      CONDITIONAL_WRITE_SENTINEL,
      ...documentImageClaimStatements({
        contentHtml: write.contentHtml,
        ownerId: write.actor.id,
        resourceType: "PRIVATE_NOTE",
        resourceId: write.noteId,
        now: write.now,
      }),
      revisionInsertStatement({
        revisionId,
        noteId: write.noteId,
        revisionNumber: nextRevision,
        changeType: "UPDATE",
        snapshot,
        actorId: write.actor.id,
        contributorIds: write.contributorIds ?? null,
        operationRecordId: recordId,
        now: write.now,
      }),
    ]);

    return {
      ok: true,
      noteId: write.noteId,
      replayed: false,
      resourceState: "ACTIVE",
      operationResultRevision: nextRevision,
      currentRevision: nextRevision,
      createdAt: existing.createdAt,
    };
  } catch {
    const racedReplay = await resolveReceiptReplay(context, {
      actor: write.actor,
      operationId: write.operationId,
      operationType: "UPDATE",
      request,
    });
    if (racedReplay) return racedReplay;
    const current = await findNote(context, write.noteId);
    if (
      current &&
      (await canMutateNote(context, write.actor, current)) &&
      !current.deletedAt &&
      current.version === write.baseRevision &&
      !(await isCollabEpochStale(context, write.noteId, write.collabEpoch))
    ) {
      const usage = await getStorageUsageBytes(context, current.studentId);
      const currentBytes = getPrivateNoteSnapshotBytes(current);
      if (
        usage - currentBytes + nextSnapshotBytes * 2 >
        PRIVATE_NOTE_STORAGE_QUOTA_BYTES
      ) {
        return { ok: false, reason: "STORAGE_QUOTA_EXCEEDED" };
      }
    }
    return classifyMissingMutation(
      context,
      write.actor,
      write.noteId,
      write.baseRevision,
      write.collabEpoch,
    );
  }
}

export async function trashPrivateNoteAtomically(
  context: DbContext,
  write: LifecyclePrivateNoteWrite,
): Promise<PrivateNoteMutationResult> {
  const existing = await findNote(context, write.noteId);
  const tombstone = existing ? null : await findTombstone(context, write.noteId);
  const subjectId = existing?.studentId ?? tombstone?.subjectId ?? "unknown";
  const request: PrivateNoteCanonicalRequest = {
    operationType: "TRASH",
    resourceId: write.noteId,
    subjectId,
    baseRevision: write.baseRevision,
  };
  const requestHash = createPrivateNoteRequestHash(request);
  const replay = await resolveReceiptReplay(context, {
    actor: write.actor,
    operationId: write.operationId,
    operationType: "TRASH",
    request,
  });
  if (replay) return replay;
  if (!existing) {
    return classifyMissingMutation(context, write.actor, write.noteId, write.baseRevision);
  }
  if (!(await canManageNoteLifecycle(context, write.actor, existing))) {
    return { ok: false, reason: "NOT_FOUND_OR_FORBIDDEN" };
  }
  if (existing.deletedAt) {
    return { ok: false, reason: "TRASHED", noteId: write.noteId, currentRevision: existing.version };
  }
  if (existing.version !== write.baseRevision) {
    return { ok: false, reason: "VERSION_CONFLICT", noteId: write.noteId, currentRevision: existing.version };
  }

  const nextRevision = existing.version + 1;
  const writeAccess = noteWriteAccessSql(write.actor, "lifecycle");
  const recordId = deriveDocumentOperationRecordId(write.actor.id, write.operationId);
  const snapshot: PrivateNoteCanonicalSnapshot = {
    title: existing.title,
    contentHtml: existing.contentHtml,
    noteDate: existing.noteDate,
    deletedAt: write.now,
  };

  try {
    await executeAtomically(context, [
      ledgerInsertStatement({
        recordId,
        operationId: write.operationId,
        actorId: write.actor.id,
        subjectId: existing.studentId,
        operationType: "TRASH",
        noteId: write.noteId,
        requestHash,
        resultRevision: nextRevision,
        now: write.now,
      }),
      {
        query: `
          UPDATE private_notes
          SET deleted_at = ?, deleted_by_id = ?, updated_at = ?, version = version + 1
          WHERE id = ? AND version = ? AND deleted_at IS NULL
            AND ${writeAccess.clause}
        `,
        params: [
          epochSeconds(write.now),
          write.actor.id,
          epochSeconds(write.now),
          write.noteId,
          write.baseRevision,
          ...writeAccess.params,
        ],
      },
      CONDITIONAL_WRITE_SENTINEL,
      revisionInsertStatement({
        revisionId: derivePrivateNoteRevisionId(write.actor.id, write.operationId),
        noteId: write.noteId,
        revisionNumber: nextRevision,
        changeType: "TRASH",
        snapshot,
        actorId: write.actor.id,
        operationRecordId: recordId,
        now: write.now,
      }),
    ]);
    return {
      ok: true,
      noteId: write.noteId,
      replayed: false,
      resourceState: "TRASHED",
      operationResultRevision: nextRevision,
      currentRevision: nextRevision,
      createdAt: existing.createdAt,
    };
  } catch {
    return (
      (await resolveReceiptReplay(context, {
        actor: write.actor,
        operationId: write.operationId,
        operationType: "TRASH",
        request,
      })) ??
      (await classifyMissingMutation(context, write.actor, write.noteId, write.baseRevision))
    );
  }
}

export async function restoreTrashedPrivateNoteAtomically(
  context: DbContext,
  write: LifecyclePrivateNoteWrite,
): Promise<PrivateNoteMutationResult> {
  const existing = await findNote(context, write.noteId);
  const tombstone = existing ? null : await findTombstone(context, write.noteId);
  const subjectId = existing?.studentId ?? tombstone?.subjectId ?? "unknown";
  const request: PrivateNoteCanonicalRequest = {
    operationType: "RESTORE_TRASH",
    resourceId: write.noteId,
    subjectId,
    baseRevision: write.baseRevision,
  };
  const requestHash = createPrivateNoteRequestHash(request);
  const replay = await resolveReceiptReplay(context, {
    actor: write.actor,
    operationId: write.operationId,
    operationType: "RESTORE_TRASH",
    request,
  });
  if (replay) return replay;
  if (!existing) {
    return classifyMissingMutation(context, write.actor, write.noteId, write.baseRevision);
  }
  if (!(await canManageNoteLifecycle(context, write.actor, existing))) {
    return { ok: false, reason: "NOT_FOUND_OR_FORBIDDEN" };
  }
  // 해제한 그룹(0039)의 노트는 되살려도 어느 목록에도 보이지 않으므로 휴지통에서 읽기·기한 뒤 영구 삭제만 한다.
  if (existing.groupId && !(await isActiveLessonGroup(context, existing.groupId))) {
    return { ok: false, reason: "NOT_FOUND_OR_FORBIDDEN" };
  }
  if (!existing.deletedAt) {
    return { ok: false, reason: "VERSION_CONFLICT", noteId: write.noteId, currentRevision: existing.version };
  }
  if (existing.version !== write.baseRevision) {
    return { ok: false, reason: "VERSION_CONFLICT", noteId: write.noteId, currentRevision: existing.version };
  }
  if (
    epochSeconds(existing.deletedAt)! <=
    epochSeconds(write.now)! - PRIVATE_NOTE_TRASH_RETENTION_SECONDS
  ) {
    return { ok: false, reason: "RETENTION_EXPIRED", noteId: write.noteId, currentRevision: existing.version };
  }

  const nextRevision = existing.version + 1;
  const writeAccess = noteWriteAccessSql(write.actor, "lifecycle");
  const recordId = deriveDocumentOperationRecordId(write.actor.id, write.operationId);
  const snapshot: PrivateNoteCanonicalSnapshot = {
    title: existing.title,
    contentHtml: existing.contentHtml,
    noteDate: existing.noteDate,
    deletedAt: null,
  };

  try {
    await executeAtomically(context, [
      ledgerInsertStatement({
        recordId,
        operationId: write.operationId,
        actorId: write.actor.id,
        subjectId: existing.studentId,
        operationType: "RESTORE_TRASH",
        noteId: write.noteId,
        requestHash,
        resultRevision: nextRevision,
        now: write.now,
      }),
      {
        query: `
          UPDATE private_notes
          SET deleted_at = NULL, deleted_by_id = NULL, updated_at = ?, version = version + 1
          WHERE id = ? AND version = ? AND deleted_at IS NOT NULL
            AND deleted_at > ? AND ${writeAccess.clause}
            AND (private_notes.group_id IS NULL OR EXISTS (
              SELECT 1 FROM lesson_groups WHERE id = private_notes.group_id AND dissolved_at IS NULL
            ))
        `,
        params: [
          epochSeconds(write.now),
          write.noteId,
          write.baseRevision,
          epochSeconds(write.now)! - PRIVATE_NOTE_TRASH_RETENTION_SECONDS,
          ...writeAccess.params,
        ],
      },
      CONDITIONAL_WRITE_SENTINEL,
      revisionInsertStatement({
        revisionId: derivePrivateNoteRevisionId(write.actor.id, write.operationId),
        noteId: write.noteId,
        revisionNumber: nextRevision,
        changeType: "RESTORE_TRASH",
        snapshot,
        actorId: write.actor.id,
        operationRecordId: recordId,
        now: write.now,
      }),
    ]);
    return {
      ok: true,
      noteId: write.noteId,
      replayed: false,
      resourceState: "ACTIVE",
      operationResultRevision: nextRevision,
      currentRevision: nextRevision,
      createdAt: existing.createdAt,
    };
  } catch {
    return (
      (await resolveReceiptReplay(context, {
        actor: write.actor,
        operationId: write.operationId,
        operationType: "RESTORE_TRASH",
        request,
      })) ??
      (await classifyMissingMutation(context, write.actor, write.noteId, write.baseRevision))
    );
  }
}

type RestoreRequest = Omit<RestorePrivateNoteRevisionWrite, "now" | "writeBaseRevision">;

function restoreRequest(write: RestoreRequest, subjectId: string): PrivateNoteCanonicalRequest {
  return {
    operationType: "RESTORE_REVISION",
    resourceId: write.noteId,
    subjectId,
    baseRevision: write.baseRevision,
    restoredFromRevision: write.revisionNumber,
  };
}

/** 같은 복원이 이미 끝났다면 room 준비나 추가 체크포인트를 만들지 않는다. */
export function readPrivateNoteRestoreReceipt(context: DbContext, write: RestoreRequest, subjectId: string) {
  return resolveReceiptReplay(context, {
    actor: write.actor,
    operationId: write.operationId,
    operationType: "RESTORE_REVISION",
    request: restoreRequest(write, subjectId),
  });
}

export async function restorePrivateNoteRevisionAtomically(
  context: DbContext,
  write: RestorePrivateNoteRevisionWrite,
): Promise<PrivateNoteMutationResult> {
  const existing = await findNote(context, write.noteId);
  const tombstone = existing ? null : await findTombstone(context, write.noteId);
  const subjectId = existing?.studentId ?? tombstone?.subjectId ?? "unknown";
  const request = restoreRequest(write, subjectId);
  const writeBase = write.writeBaseRevision ?? write.baseRevision;
  const requestHash = createPrivateNoteRequestHash(request);
  const replay = await resolveReceiptReplay(context, {
    actor: write.actor,
    operationId: write.operationId,
    operationType: "RESTORE_REVISION",
    request,
  });
  if (replay) return replay;
  if (!existing) {
    return classifyMissingMutation(context, write.actor, write.noteId, writeBase);
  }
  if (!(await canMutateNote(context, write.actor, existing))) {
    return { ok: false, reason: "NOT_FOUND_OR_FORBIDDEN" };
  }
  if (existing.deletedAt) {
    return { ok: false, reason: "TRASHED", noteId: write.noteId, currentRevision: existing.version };
  }
  if (existing.version !== writeBase) {
    return { ok: false, reason: "VERSION_CONFLICT", noteId: write.noteId, currentRevision: existing.version };
  }

  const [sourceRevision] = await asReadDb(context)
    .select({
      changeType: privateNoteRevisions.changeType,
      title: privateNoteRevisions.title,
      contentHtml: privateNoteRevisions.contentHtml,
      noteDate: privateNoteRevisions.noteDate,
      deletedAt: privateNoteRevisions.deletedAt,
      snapshotHash: privateNoteRevisions.snapshotHash,
      snapshotHashVersion: privateNoteRevisions.snapshotHashVersion,
    })
    .from(privateNoteRevisions)
    .where(
      and(
        eq(privateNoteRevisions.noteId, write.noteId),
        eq(privateNoteRevisions.revisionNumber, write.revisionNumber),
      ),
    )
    .limit(1);
  if (!sourceRevision) {
    return { ok: false, reason: "NOT_FOUND_OR_FORBIDDEN" };
  }
  if (sourceRevision.changeType !== "BASELINE") {
    if (
      sourceRevision.snapshotHash === null ||
      sourceRevision.snapshotHashVersion === null
    ) {
      return { ok: false, reason: "INTERNAL_INVARIANT_FAILURE" };
    }
    const sourceSnapshotHash = createPrivateNoteSnapshotHashForVersion(
      {
        title: sourceRevision.title,
        contentHtml: sourceRevision.contentHtml,
        noteDate: sourceRevision.noteDate,
        deletedAt: sourceRevision.deletedAt,
      },
      sourceRevision.snapshotHashVersion,
    );
    if (!sourceSnapshotHash) {
      return { ok: false, reason: "OPERATION_VERSION_UNSUPPORTED" };
    }
    if (sourceSnapshotHash !== sourceRevision.snapshotHash) {
      return { ok: false, reason: "INTERNAL_INVARIANT_FAILURE" };
    }
  }

  const nextRevision = existing.version + 1;
  const writeAccess = noteWriteAccessSql(write.actor);
  const recordId = deriveDocumentOperationRecordId(write.actor.id, write.operationId);
  const snapshot: PrivateNoteCanonicalSnapshot = {
    title: sourceRevision.title,
    contentHtml: sourceRevision.contentHtml,
    noteDate: sourceRevision.noteDate,
    deletedAt: null,
  };
  const nextSnapshotBytes = getPrivateNoteSnapshotBytes(snapshot);

  try {
    await executeAtomically(context, [
      ledgerInsertStatement({
        recordId,
        operationId: write.operationId,
        actorId: write.actor.id,
        subjectId: existing.studentId,
        operationType: "RESTORE_REVISION",
        noteId: write.noteId,
        requestHash,
        resultRevision: nextRevision,
        now: write.now,
      }),
      {
        query: `
          UPDATE private_notes
          SET title = ?, content_html = ?, note_date = ?, updated_at = ?,
              version = version + 1
          WHERE id = ? AND version = ? AND deleted_at IS NULL
            AND ${writeAccess.clause}
            AND EXISTS (
              SELECT 1 FROM private_note_revisions
              WHERE note_id = private_notes.id AND revision_number = ?
                AND title = ? AND content_html = ? AND note_date IS ?
            )
            AND (
              coalesce((
                SELECT sum(length(cast(head.title AS blob)) + length(cast(head.content_html AS blob)))
                FROM private_notes AS head
                WHERE head.student_id = private_notes.student_id
              ), 0)
              + coalesce((
                SELECT sum(length(cast(revision.title AS blob)) + length(cast(revision.content_html AS blob)))
                FROM private_note_revisions AS revision
                JOIN private_notes AS owner ON owner.id = revision.note_id
                WHERE owner.student_id = private_notes.student_id
                  AND revision.change_type NOT IN ('TRASH', 'RESTORE_TRASH')
              ), 0)
              - length(cast(private_notes.title AS blob))
              - length(cast(private_notes.content_html AS blob))
              + (? * 2)
            ) <= ?
        `,
        params: [
          sourceRevision.title,
          sourceRevision.contentHtml,
          epochSeconds(sourceRevision.noteDate),
          epochSeconds(write.now),
          write.noteId,
          writeBase,
          ...writeAccess.params,
          write.revisionNumber,
          sourceRevision.title,
          sourceRevision.contentHtml,
          epochSeconds(sourceRevision.noteDate),
          nextSnapshotBytes,
          PRIVATE_NOTE_STORAGE_QUOTA_BYTES,
        ],
      },
      CONDITIONAL_WRITE_SENTINEL,
      revisionInsertStatement({
        revisionId: derivePrivateNoteRevisionId(write.actor.id, write.operationId),
        noteId: write.noteId,
        revisionNumber: nextRevision,
        changeType: "RESTORE_REVISION",
        snapshot,
        actorId: write.actor.id,
        restoredFromRevision: write.revisionNumber,
        operationRecordId: recordId,
        now: write.now,
      }),
    ]);

    return {
      ok: true,
      noteId: write.noteId,
      replayed: false,
      resourceState: "ACTIVE",
      operationResultRevision: nextRevision,
      currentRevision: nextRevision,
      createdAt: existing.createdAt,
    };
  } catch {
    const racedReplay = await resolveReceiptReplay(context, {
      actor: write.actor,
      operationId: write.operationId,
      operationType: "RESTORE_REVISION",
      request,
    });
    if (racedReplay) return racedReplay;
    const current = await findNote(context, write.noteId);
    if (
      current &&
      (await canMutateNote(context, write.actor, current)) &&
      !current.deletedAt &&
      current.version === writeBase
    ) {
      const usage = await getStorageUsageBytes(context, current.studentId);
      const currentBytes = getPrivateNoteSnapshotBytes(current);
      if (
        usage - currentBytes + nextSnapshotBytes * 2 >
        PRIVATE_NOTE_STORAGE_QUOTA_BYTES
      ) {
        return { ok: false, reason: "STORAGE_QUOTA_EXCEEDED" };
      }
    }
    return classifyMissingMutation(context, write.actor, write.noteId, writeBase);
  }
}

export async function purgePrivateNoteAtomically(
  context: DbContext,
  write: LifecyclePrivateNoteWrite,
): Promise<PrivateNoteMutationResult> {
  const existing = await findNote(context, write.noteId);
  const tombstone = existing ? null : await findTombstone(context, write.noteId);
  const subjectId = existing?.studentId ?? tombstone?.subjectId ?? "unknown";
  const request: PrivateNoteCanonicalRequest = {
    operationType: "PURGE",
    resourceId: write.noteId,
    subjectId,
    baseRevision: write.baseRevision,
  };
  const requestHash = createPrivateNoteRequestHash(request);
  const replay = await resolveReceiptReplay(context, {
    actor: write.actor,
    operationId: write.operationId,
    operationType: "PURGE",
    request,
  });
  if (replay) return replay;
  if (!write.actor.isAdmin) {
    return { ok: false, reason: "NOT_FOUND_OR_FORBIDDEN" };
  }
  if (!existing) {
    return tombstone
      ? { ok: false, reason: "PURGED", noteId: write.noteId }
      : { ok: false, reason: "NOT_FOUND_OR_FORBIDDEN" };
  }
  if (!existing.deletedAt) {
    return { ok: false, reason: "RETENTION_NOT_EXPIRED", noteId: write.noteId, currentRevision: existing.version };
  }
  if (existing.version !== write.baseRevision) {
    return { ok: false, reason: "VERSION_CONFLICT", noteId: write.noteId, currentRevision: existing.version };
  }
  const retentionCutoff = epochSeconds(write.now)! - PRIVATE_NOTE_TRASH_RETENTION_SECONDS;
  if (epochSeconds(existing.deletedAt)! > retentionCutoff) {
    return { ok: false, reason: "RETENTION_NOT_EXPIRED", noteId: write.noteId, currentRevision: existing.version };
  }

  const recordId = deriveDocumentOperationRecordId(write.actor.id, write.operationId);
  try {
    await executeAtomically(context, [
      ledgerInsertStatement({
        recordId,
        operationId: write.operationId,
        actorId: write.actor.id,
        subjectId: existing.studentId,
        operationType: "PURGE",
        noteId: write.noteId,
        requestHash,
        resultRevision: existing.version,
        now: write.now,
      }),
      {
        query: `
          INSERT INTO document_tombstones (
            resource_type, resource_id, subject_id, owner_id, group_id, source_created_at,
            source_version, purged_at, purged_by_id
          ) VALUES ('PRIVATE_NOTE', ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        params: [
          write.noteId,
          existing.studentId,
          existing.authorId,
          existing.groupId,
          epochSeconds(existing.createdAt),
          existing.version,
          epochSeconds(write.now),
          write.actor.id,
        ],
      },
      ...privateNoteMediaPurgeStatements({ noteId: write.noteId, now: write.now }),
      {
        query: `
          DELETE FROM private_notes
          WHERE id = ? AND version = ? AND deleted_at IS NOT NULL
            AND deleted_at <= ?
        `,
        params: [write.noteId, write.baseRevision, retentionCutoff],
      },
      CONDITIONAL_WRITE_SENTINEL,
    ]);

    return {
      ok: true,
      noteId: write.noteId,
      replayed: false,
      resourceState: "PURGED",
      operationResultRevision: existing.version,
      currentRevision: null,
    };
  } catch {
    const racedReplay = await resolveReceiptReplay(context, {
      actor: write.actor,
      operationId: write.operationId,
      operationType: "PURGE",
      request,
    });
    if (racedReplay) return racedReplay;
    const current = await findNote(context, write.noteId);
    if (current?.deletedAt && current.version === write.baseRevision) {
      if (epochSeconds(current.deletedAt)! > retentionCutoff) {
        return { ok: false, reason: "RETENTION_NOT_EXPIRED" };
      }
      return { ok: false, reason: "INTERNAL_INVARIANT_FAILURE" };
    }
    return classifyMissingMutation(context, write.actor, write.noteId, write.baseRevision);
  }
}
