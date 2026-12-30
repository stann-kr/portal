/** 1:1 Q&A aggregate query와 append-only event/trash lifecycle server action. */
"use server";

import { isReadOnlyRequest } from "@/lib/request-write-gate";
import { STUDENT_VIEW_WRITE_MESSAGE } from "@/lib/student-view";
import { notifyCollabTopic } from "@/lib/collab/server-env";
import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { searchQnaThreads } from "@/lib/qna-search";
import { createDb, createDbContext } from "@/db/client";
import {
  profiles,
  qnaReplies,
  qnaThreadEvents,
  qnaThreads,
  type QnaStatus,
} from "@/db/schema";
import { requireAdmin, requireAuth, requireStudentTarget } from "@/lib/auth-guard";
import type { AdminQueueThread } from "@/lib/admin-work-queue";
import { activeStudentProfileCondition } from "@/lib/student-status";
import {
  CREATION_OPERATION_FIELD,
  deriveCreationResourceId,
  resolveCreationOperationId,
} from "@/lib/creation-operation";
import {
  createQnaReplyAtomically,
  createQnaThreadAtomically,
  preflightLegacyQnaReplyCreateReplay,
  preflightLegacyQnaThreadCreateReplay,
  purgeQnaThreadAtomically,
  restoreTrashedQnaThreadAtomically,
  setQnaStatusAtomically,
  trashQnaThreadAtomically,
  type QnaMutationFailureReason,
  type QnaMutationResult,
} from "@/lib/qna-atomic";
import {
  QNA_MAX_CONTENT_LABEL,
  QNA_MAX_TITLE_LENGTH,
  QNA_TRASH_RETENTION_SECONDS,
  isQnaContentWithinLimit,
} from "@/lib/qna-continuity";
import { isRichTextEmpty } from "@/lib/rich-text";
import { sanitizeHtml } from "@/lib/sanitize-html";
import type { DbContext } from "@/db/client";
import {
  findOwnedMediaObject,
} from "@/lib/media-lifecycle-atomic";
import { processMediaDeletionOutboxBestEffort } from "@/lib/media-cleanup";
import { mediaDeliveryPath, parseMediaUuidV4 } from "@/lib/media-lifecycle";
import {
  isGuideBlockId,
  normalizeGuideQuote,
  parseGuidePageId,
} from "@/lib/guide-content";
import { canViewGuidePage, resolveGuideViewerAccess, type GuideViewer } from "@/lib/guide-access";
import { findGuideAnchorForThread, findGuidePage } from "@/lib/guide-store";
import type { QnaGuideAnchorWrite } from "@/lib/qna-atomic";
import { publicAuthorName } from "@/lib/public-author-name";
import { pushMessages } from "@/lib/push/messages";
import { notifyPush } from "@/lib/push/notify";
import { isSilentPush } from "@/lib/push/silent";
import { withRestoreLock } from "@/lib/trash-restore";
import { withQnaAttachmentKinds } from "@/lib/qna-attachment-kinds";
import { editQnaReplyAtomically, readQnaReplyEditHistory, withQnaReplyEdits } from "@/lib/qna-reply-edit";

/** 가이드 구간 질문의 위치 입력. 없으면 일반 질문이다. */
async function resolveGuideAnchor(
  context: DbContext,
  formData: FormData,
  viewer: GuideViewer,
): Promise<{ ok: true; anchor: QnaGuideAnchorWrite | null } | { ok: false; error: string }> {
  const rawPageId = formData.get("guidePageId");
  if (rawPageId === null || rawPageId === "") return { ok: true, anchor: null };
  const pageId = parseGuidePageId(rawPageId);
  const rawBlockId = String(formData.get("guideBlockId") ?? "");
  const blockId = rawBlockId ? (isGuideBlockId(rawBlockId) ? rawBlockId : undefined) : null;
  const quote = normalizeGuideQuote(formData.get("guideQuote"));
  if (!pageId || blockId === undefined || !quote) {
    return { ok: false, error: "질문할 가이드 위치를 확인할 수 없습니다. 가이드에서 다시 골라 주세요." };
  }
  // 열리지 않은 페이지는 없는 페이지와 같게 답한다(제목이 질문 위치로 새지 않게).
  const page = canViewGuidePage(await resolveGuideViewerAccess(context, viewer), pageId)
    ? await findGuidePage(context, pageId)
    : null;
  if (!page) return { ok: false, error: "가이드 페이지를 찾을 수 없습니다. 이미 삭제되었을 수 있습니다." };
  return { ok: true, anchor: { guidePageId: page.id, pageTitle: page.title, blockId, quote } };
}

type ResolvedQnaAttachment =
  | { ok: true; attachmentUrl: string | null; attachmentObjectId: string | null }
  | { ok: false; error: string };

async function resolveQnaAttachment(
  context: DbContext,
  input: {
    ownerId: string;
    operationId: string;
    replyId: string;
    formData: FormData;
    allowLegacyReplay?: boolean;
  },
): Promise<ResolvedQnaAttachment> {
  const rawObjectId = String(input.formData.get("attachmentObjectId") ?? "").trim();
  const submittedLegacyUrl = String(input.formData.get("attachmentUrl") ?? "").trim();
  const attachmentObjectId = rawObjectId ? parseMediaUuidV4(rawObjectId) : null;
  if (rawObjectId && !attachmentObjectId) {
    return { ok: false, error: "첨부 파일 식별자가 올바르지 않습니다. 다시 업로드해 주세요." };
  }
  if (submittedLegacyUrl && !attachmentObjectId) {
    if (input.allowLegacyReplay) {
      return {
        ok: true,
        attachmentUrl: submittedLegacyUrl,
        attachmentObjectId: null,
      };
    }
    return {
      ok: false,
      error: "이전 방식의 첨부는 소유권을 확인할 수 없습니다. 파일을 다시 업로드해 주세요.",
    };
  }
  if (!attachmentObjectId) {
    return { ok: true, attachmentUrl: null, attachmentObjectId: null };
  }

  const media = await findOwnedMediaObject(
    context,
    input.ownerId,
    attachmentObjectId,
  );
  const historicalAttachment =
    media?.resourceType === "QNA_REPLY" && media.resourceId === input.replyId;
  if (
    !media ||
    media.purpose !== "QNA_ATTACHMENT" ||
    media.draftOperationId !== input.operationId ||
    (media.state !== "READY" && !historicalAttachment)
  ) {
    return {
      ok: false,
      error: "첨부 파일의 소유권이나 업로드 상태를 확인할 수 없습니다.",
    };
  }
  return {
    ok: true,
    attachmentUrl: mediaDeliveryPath(attachmentObjectId),
    attachmentObjectId,
  };
}

function actor(session: Awaited<ReturnType<typeof requireAuth>>) {
  return { id: session.user.id!, isAdmin: session.user.role === "admin" };
}

function canAccessThread(
  session: Awaited<ReturnType<typeof requireAuth>>,
  studentId: string,
): boolean {
  return session.user.role === "admin" || session.user.id === studentId;
}

function lifecycleError(reason: QnaMutationFailureReason): string {
  switch (reason) {
    case "VERSION_CONFLICT":
      return "다른 화면에서 이 질문이 먼저 변경되었습니다. 최신 상태를 확인해 주세요.";
    case "TRASHED":
      return "이 질문은 휴지통에 있습니다.";
    case "PURGED":
      return "이 질문은 영구 삭제되어 다시 저장할 수 없습니다.";
    case "CLOSED":
      return "종료된 스레드에는 답변을 추가할 수 없습니다.";
    case "OPERATION_PAYLOAD_CONFLICT":
      return "같은 작업 식별자가 다른 내용에 이미 사용되었습니다.";
    case "OPERATION_VERSION_UNSUPPORTED":
      return "오래된 저장 요청을 확인할 수 없습니다. 페이지를 새로고침해 주세요.";
    case "RETENTION_NOT_EXPIRED":
      return "휴지통 보존 기간이 끝난 뒤에만 영구 삭제할 수 있습니다.";
    case "RETENTION_EXPIRED":
      return "복원 가능 기간이 지났습니다.";
    case "NOT_FOUND_OR_FORBIDDEN":
      return "질문을 찾을 수 없거나 권한이 없습니다.";
    case "STATUS_TRANSITION_FORBIDDEN":
      return "지금 상태에서는 바꿀 수 없습니다. 답변을 받은 질문만 해결됨으로 닫고, 닫힌 질문만 다시 열 수 있습니다.";
    case "INTERNAL_INVARIANT_FAILURE":
      return "질문 상태를 안전하게 변경하지 못했습니다. 다시 시도해 주세요.";
  }
}

function revalidateQnaPaths(threadId?: string) {
  revalidatePath("/dashboard/qna");
  revalidatePath("/dashboard/qna/trash");
  if (threadId) {
    revalidatePath(`/dashboard/qna/${threadId}`);
    revalidatePath(`/dashboard/qna/${threadId}/history`);
    // 같은 질문을 연 다른 창(학생·관리자)이 새로고침 없이 답글·상태를 보게 알린다.
    notifyCollabTopic("qna", threadId);
  }
  revalidatePath("/dashboard/student");
  revalidatePath("/dashboard/admin");
}

const THREAD_SELECT = {
  id: qnaThreads.id,
  title: qnaThreads.title,
  status: qnaThreads.status,
  createdAt: qnaThreads.createdAt,
  updatedAt: qnaThreads.updatedAt,
  version: qnaThreads.version,
  deletedAt: qnaThreads.deletedAt,
  studentId: qnaThreads.studentId,
  studentName: profiles.displayName,
  studentEmail: profiles.email,
} as const;

export async function getQnaThreadList(query = "") {
  const session = await requireAuth();
  const isAdmin = session.user.role === "admin";
  const db = createDb();
  const threads = await db
    // 전체 대화에는 수강 종료 후에도 기록이 남는다. 표시용 상태는 관리자에게만 읽는다.
    .select({ ...THREAD_SELECT, ...(isAdmin ? { studentStatus: profiles.accountStatus } : {}) })
    .from(qnaThreads)
    .leftJoin(profiles, eq(qnaThreads.studentId, profiles.id))
    .where(
      isAdmin
        ? isNull(qnaThreads.deletedAt)
        : and(
            eq(qnaThreads.studentId, session.user.id!),
            isNull(qnaThreads.deletedAt),
          ),
    )
    .orderBy(desc(qnaThreads.updatedAt));
  const rows = threads.map(({ studentStatus, ...thread }) => ({
    ...thread,
    ...(isAdmin ? { studentArchived: studentStatus === "ARCHIVED" } : {}),
  }));
  // 선택한 학생의 검색 결과가 없어도 필터를 남긴다. 이미 권한을 확인한 기록에서 이름만 모은다.
  const names = new Map<string, string>();
  if (isAdmin) {
    for (const row of rows) {
      if (!row.studentId || names.has(row.studentId)) continue;
      const name = row.studentName?.trim() || row.studentEmail?.split("@")[0] || "이름 미등록";
      names.set(row.studentId, row.studentArchived ? `${name} · 수강 종료` : name);
    }
  }
  const studentOptions = [...names].map(([id, label]) => ({ id, label })).sort((a, b) => a.label.localeCompare(b.label, "ko"));
  return {
    threads: await searchQnaThreads(db, rows, query, isAdmin ? null : session.user.id!),
    studentOptions,
  };
}

/**
 * 관리자 업무함: 답변을 기다리는(OPEN) 질문만, 수강 중인 학생 것만 읽는다.
 * 업무함은 OPEN 질문만 보이므로 닫힌 질문까지 모두 읽는 `getQnaThreadList`를 쓰지 않는다.
 */
export async function getOpenQnaThreadsForWorkQueue() {
  await requireAdmin();
  return createDb()
    .select(THREAD_SELECT)
    .from(qnaThreads)
    .innerJoin(profiles, eq(qnaThreads.studentId, profiles.id))
    .where(and(eq(qnaThreads.status, "OPEN"), isNull(qnaThreads.deletedAt), activeStudentProfileCondition()))
    .orderBy(desc(qnaThreads.updatedAt));
}

export async function getQnaThreadsByStudent(studentId: string, query = "") {
  await requireStudentTarget(studentId);
  const db = createDb();
  const threads = await db
    .select(THREAD_SELECT)
    .from(qnaThreads)
    .leftJoin(profiles, eq(qnaThreads.studentId, profiles.id))
    .where(and(eq(qnaThreads.studentId, studentId), isNull(qnaThreads.deletedAt)))
    .orderBy(desc(qnaThreads.updatedAt));
  return searchQnaThreads(db, threads, query, studentId);
}

async function readQnaThread(threadId: string, includeTrash: boolean, originalReplies = false) {
  const session = await requireAuth();
  const isAdmin = session.user.role === "admin";
  const [threadRow] = await createDb()
    .select({ ...THREAD_SELECT, deletedById: qnaThreads.deletedById })
    .from(qnaThreads)
    .leftJoin(profiles, eq(qnaThreads.studentId, profiles.id))
    .where(
      and(
        eq(qnaThreads.id, threadId),
        isAdmin ? undefined : eq(qnaThreads.studentId, session.user.id!),
        includeTrash ? undefined : isNull(qnaThreads.deletedAt),
      ),
    )
    .limit(1);
  if (!threadRow) return null;
  const thread = withRestoreLock(threadRow, { id: session.user.id, isAdmin });
  const replies = await createDb()
    .select({
      id: qnaReplies.id,
      contentHtml: qnaReplies.contentHtml,
      attachmentUrl: qnaReplies.attachmentUrl,
      attachmentObjectId: qnaReplies.attachmentObjectId,
      createdAt: qnaReplies.createdAt,
      authorId: qnaReplies.authorId,
      authorName: publicAuthorName,
      authorRole: profiles.role,
    })
    .from(qnaReplies)
    .leftJoin(profiles, eq(qnaReplies.authorId, profiles.id))
    .where(eq(qnaReplies.threadId, threadId))
    .orderBy(qnaReplies.createdAt);
  // 작성자가 고친 답글은 가장 최근 본문을 보인다(원래 글은 이력 화면에, 감사 보완 #7).
  const repliesWithKind = await withQnaAttachmentKinds(originalReplies
    ? replies.map((reply) => ({ ...reply, editedAt: null }))
    : await withQnaReplyEdits(createDb(), replies));
  const anchorContext = createDbContext();
  const storedAnchor = await findGuideAnchorForThread(anchorContext, threadId);
  // 질문 위치(제목·인용)는 그대로 보이고, 보는 사람에게 열리지 않은 페이지로 가는 링크만 뺀다.
  const guideAnchor = storedAnchor?.guidePageId &&
    !canViewGuidePage(
      await resolveGuideViewerAccess(anchorContext, { id: session.user.id!, isAdmin: session.user.role === "admin" }),
      storedAnchor.guidePageId,
    )
    ? { ...storedAnchor, guidePageId: null, pageClosed: true }
    : storedAnchor ? { ...storedAnchor, pageClosed: false } : null;
  return { ...thread, replies: repliesWithKind, guideAnchor };
}

export async function getQnaThreadIncludingTrash(threadId: string, options?: { originalReplies?: boolean }) {
  return readQnaThread(threadId, true, options?.originalReplies);
}

export async function getTrashedQnaThreads() {
  const session = await requireAuth();
  const isAdmin = session.user.role === "admin";
  const rows = await createDb()
    .select({ ...THREAD_SELECT, deletedById: qnaThreads.deletedById })
    .from(qnaThreads)
    .leftJoin(profiles, eq(qnaThreads.studentId, profiles.id))
    .where(
      isAdmin
        ? isNotNull(qnaThreads.deletedAt)
        : and(
            eq(qnaThreads.studentId, session.user.id!),
            isNotNull(qnaThreads.deletedAt),
          ),
    )
    .orderBy(desc(qnaThreads.deletedAt));
  // 학생에게는 관리자가 지운 자기 질문도 보이되(되살릴 수는 없다), 지운 사람 id 대신 복원 잠금 여부만 내보낸다.
  return rows.map((row) => withRestoreLock(row, { id: session.user.id, isAdmin })).map((thread) => ({
    ...thread,
    purgeEligibleAt: thread.deletedAt
      ? new Date(thread.deletedAt.getTime() + QNA_TRASH_RETENTION_SECONDS * 1000)
      : null,
  }));
}

/** 한 질문의 답글 고친 기록(이력 화면). 질문을 볼 수 있는 사람만. */
export async function getQnaReplyEdits(threadId: string) {
  const session = await requireAuth();
  const [thread] = await createDb()
    .select({ studentId: qnaThreads.studentId })
    .from(qnaThreads)
    .where(eq(qnaThreads.id, threadId))
    .limit(1);
  if (!thread || !canAccessThread(session, thread.studentId)) return [];
  return readQnaReplyEditHistory(createDb(), threadId);
}

export async function getQnaThreadEvents(threadId: string) {
  const session = await requireAuth();
  const [thread] = await createDb()
    .select({ studentId: qnaThreads.studentId })
    .from(qnaThreads)
    .where(eq(qnaThreads.id, threadId))
    .limit(1);
  if (!thread || !canAccessThread(session, thread.studentId)) return [];
  return createDb()
    .select({
      id: qnaThreadEvents.id,
      eventNumber: qnaThreadEvents.eventNumber,
      eventType: qnaThreadEvents.eventType,
      title: qnaThreadEvents.title,
      status: qnaThreadEvents.status,
      replyId: qnaThreadEvents.replyId,
      deletedAt: qnaThreadEvents.deletedAt,
      actorId: qnaThreadEvents.actorId,
      actorName: profiles.displayName,
      createdAt: qnaThreadEvents.createdAt,
      replyContentHtml: qnaReplies.contentHtml,
      replyAttachmentUrl: qnaReplies.attachmentUrl,
      replyAttachmentObjectId: qnaReplies.attachmentObjectId,
    })
    .from(qnaThreadEvents)
    .leftJoin(profiles, eq(qnaThreadEvents.actorId, profiles.id))
    .leftJoin(qnaReplies, eq(qnaThreadEvents.replyId, qnaReplies.id))
    .where(eq(qnaThreadEvents.threadId, threadId))
    .orderBy(desc(qnaThreadEvents.eventNumber));
}

/**
 * 업무함 "미답변 Q&A"와 같은 질문(수강 중인 학생의 답변 대기, 휴지통 제외). 관리자 전용.
 * 업무함에서 연 Q&A가 답한 뒤 다음 질문으로 이어 줄 때 쓴다(캔버스 UxReview1120Admin ①).
 */
export async function getOpenQnaQueue(): Promise<AdminQueueThread[]> {
  await requireAdmin();
  return createDb()
    .select({
      id: qnaThreads.id,
      title: qnaThreads.title,
      status: qnaThreads.status,
      createdAt: qnaThreads.createdAt,
      updatedAt: qnaThreads.updatedAt,
      studentId: qnaThreads.studentId,
      studentName: profiles.displayName,
      studentEmail: profiles.email,
    })
    .from(qnaThreads)
    .innerJoin(profiles, eq(qnaThreads.studentId, profiles.id))
    .where(and(eq(qnaThreads.status, "OPEN"), isNull(qnaThreads.deletedAt), activeStudentProfileCondition()));
}

export type CreateThreadState = {
  error?: string;
  success?: boolean;
  operationConflict?: boolean;
  conflictedOperationId?: string;
  existingId?: string;
  thread?: { id: string; title: string; version?: number };
};

export type CreateThreadInlineState = Omit<CreateThreadState, "thread"> & {
  thread?: { id: string; title: string; createdAt: Date; version?: number };
};

type CreateThreadRecordResult = Omit<CreateThreadInlineState, "success">;

async function createQnaThreadRecord(
  session: Awaited<ReturnType<typeof requireAuth>>,
  formData: FormData,
): Promise<CreateThreadRecordResult> {
  const studentId = session.user.id!;
  const title = String(formData.get("title") ?? "").trim();
  const rawHtml = String(formData.get("contentHtml") ?? "");
  if (!title || isRichTextEmpty(rawHtml)) return { error: "제목과 내용은 필수입니다." };
  if (title.length > QNA_MAX_TITLE_LENGTH) {
    return { error: `제목은 ${QNA_MAX_TITLE_LENGTH}자 이하로 입력해 주세요.` };
  }
  const contentHtml = sanitizeHtml(rawHtml);
  if (isRichTextEmpty(contentHtml)) return { error: "유효한 내용을 입력해 주세요." };
  if (!isQnaContentWithinLimit(contentHtml)) {
    return { error: `질문 본문은 ${QNA_MAX_CONTENT_LABEL} 이하로 저장할 수 있습니다.` };
  }
  const operationId = resolveCreationOperationId(formData.get(CREATION_OPERATION_FIELD));
  if (!operationId) {
    return { error: "문서 생성 식별자가 올바르지 않습니다. 페이지를 새로고침해 주세요." };
  }
  const threadId = deriveCreationResourceId(
    operationId,
    JSON.stringify(["qna-thread", studentId]),
  );
  const replyId = deriveCreationResourceId(
    operationId,
    JSON.stringify(["qna-initial-reply", studentId]),
  );
  const context = createDbContext();
  const guideAnchor = await resolveGuideAnchor(context, formData, {
    id: session.user.id!,
    isAdmin: session.user.role === "admin",
  });
  if (!guideAnchor.ok) return { error: guideAnchor.error };
  const threadActor = actor(session);
  const submittedLegacyUrl = String(formData.get("attachmentUrl") ?? "").trim();
  const rawAttachmentObjectId = String(
    formData.get("attachmentObjectId") ?? "",
  ).trim();
  const allowLegacyReplay = Boolean(
    submittedLegacyUrl &&
      !rawAttachmentObjectId &&
      (await preflightLegacyQnaThreadCreateReplay(context, {
        actor: threadActor,
        threadId,
        replyId,
        operationId,
        title,
        contentHtml,
        attachmentUrl: submittedLegacyUrl,
        attachmentObjectId: null,
      })),
  );
  const attachment = await resolveQnaAttachment(context, {
    ownerId: studentId,
    operationId,
    replyId,
    formData,
    allowLegacyReplay,
  });
  if (!attachment.ok) return { error: attachment.error };
  const result = await createQnaThreadAtomically(context, {
    actor: threadActor,
    threadId,
    replyId,
    operationId,
    title,
    contentHtml,
    attachmentUrl: attachment.attachmentUrl,
    attachmentObjectId: attachment.attachmentObjectId,
    guideAnchor: guideAnchor.anchor,
    now: new Date(),
  });
  if (!result.ok) {
    if (result.reason === "OPERATION_PAYLOAD_CONFLICT") {
      return {
        error: "이 초안은 다른 내용으로 이미 등록되었습니다. 기존 질문을 열거나 별도 질문으로 분리해 주세요.",
        operationConflict: true,
        conflictedOperationId: operationId,
        existingId: result.threadId,
      };
    }
    return { error: lifecycleError(result.reason) };
  }
  if (!result.replayed) {
    await notifyPush(
      { kind: "role", role: "admin" },
      pushMessages.questionCreated({ threadId: result.threadId, studentName: session.user.name ?? null, title }),
      { excludeProfileId: studentId },
    );
  }
  return {
    thread: {
      id: result.threadId,
      title,
      createdAt: result.createdAt ?? new Date(),
      version: result.currentRevision ?? undefined,
    },
  };
}

export async function createQnaThread(
  _prev: CreateThreadState,
  formData: FormData,
): Promise<CreateThreadState> {
  if (await isReadOnlyRequest()) return { error: STUDENT_VIEW_WRITE_MESSAGE };
  const session = await requireAuth();
  if (session.user.role === "admin") {
    return { error: "학생만 새 1:1 질문을 만들 수 있습니다." };
  }
  const result = await createQnaThreadRecord(session, formData);
  if (!result.thread) return result;
  revalidateQnaPaths(result.thread.id);
  return {
    success: true,
    thread: {
      id: result.thread.id,
      title: result.thread.title,
      version: result.thread.version,
    },
  };
}

export async function createQnaThreadInline(
  _prev: CreateThreadInlineState,
  formData: FormData,
): Promise<CreateThreadInlineState> {
  if (await isReadOnlyRequest()) return { error: STUDENT_VIEW_WRITE_MESSAGE };
  const session = await requireAuth();
  if (session.user.role === "admin") {
    return { error: "학생만 새 1:1 질문을 만들 수 있습니다." };
  }
  const result = await createQnaThreadRecord(session, formData);
  if (!result.thread) return result;
  revalidateQnaPaths(result.thread.id);
  return { success: true, thread: result.thread };
}

export type CreateReplyState = {
  error?: string;
  success?: boolean;
  replyId?: string;
  currentRevision?: number;
  operationConflict?: boolean;
  conflictedOperationId?: string;
  existingId?: string;
};

/** 관리자 답변은 질문한 학생에게, 학생 답글은 관리자에게 보낸다. 본인은 받지 않는다. */
async function notifyQnaReply(
  session: Awaited<ReturnType<typeof requireAuth>>,
  threadId: string,
): Promise<void> {
  try {
    const [thread] = await createDb()
      .select({ studentId: qnaThreads.studentId, title: qnaThreads.title })
      .from(qnaThreads)
      .where(eq(qnaThreads.id, threadId))
      .limit(1);
    if (!thread) return;
    const toStudent = session.user.role === "admin";
    await notifyPush(
      toStudent ? { kind: "profiles", profileIds: [thread.studentId] } : { kind: "role", role: "admin" },
      pushMessages.replyAdded({ threadId, authorName: session.user.name ?? null, title: thread.title, toStudent }),
      { excludeProfileId: session.user.id },
    );
  } catch {
    // 알림은 답변 저장 결과를 바꾸지 않는다.
  }
}

export async function createQnaReply(
  threadId: string,
  _prev: CreateReplyState,
  formData: FormData,
): Promise<CreateReplyState> {
  if (await isReadOnlyRequest()) return { error: STUDENT_VIEW_WRITE_MESSAGE };
  const session = await requireAuth();
  const rawHtml = String(formData.get("contentHtml") ?? "");
  if (isRichTextEmpty(rawHtml)) return { error: "내용을 입력해 주세요." };
  const contentHtml = sanitizeHtml(rawHtml);
  if (isRichTextEmpty(contentHtml)) return { error: "유효한 내용을 입력해 주세요." };
  if (!isQnaContentWithinLimit(contentHtml)) {
    return { error: `질문 본문은 ${QNA_MAX_CONTENT_LABEL} 이하로 저장할 수 있습니다.` };
  }
  const operationId = resolveCreationOperationId(formData.get(CREATION_OPERATION_FIELD));
  if (!operationId) {
    return { error: "문서 생성 식별자가 올바르지 않습니다. 페이지를 새로고침해 주세요." };
  }
  const replyId = deriveCreationResourceId(
    operationId,
    JSON.stringify(["qna-reply", session.user.id!, threadId]),
  );
  const context = createDbContext();
  const replyActor = actor(session);
  const submittedLegacyUrl = String(formData.get("attachmentUrl") ?? "").trim();
  const rawAttachmentObjectId = String(
    formData.get("attachmentObjectId") ?? "",
  ).trim();
  const allowLegacyReplay = Boolean(
    submittedLegacyUrl &&
      !rawAttachmentObjectId &&
      (await preflightLegacyQnaReplyCreateReplay(context, {
        actor: replyActor,
        threadId,
        replyId,
        operationId,
        contentHtml,
        attachmentUrl: submittedLegacyUrl,
        attachmentObjectId: null,
      })),
  );
  const attachment = await resolveQnaAttachment(context, {
    ownerId: session.user.id!,
    operationId,
    replyId,
    formData,
    allowLegacyReplay,
  });
  if (!attachment.ok) return { error: attachment.error };
  const result = await createQnaReplyAtomically(context, {
    actor: replyActor,
    threadId,
    replyId,
    operationId,
    contentHtml,
    attachmentUrl: attachment.attachmentUrl,
    attachmentObjectId: attachment.attachmentObjectId,
    now: new Date(),
  });
  if (!result.ok) {
    if (result.reason === "OPERATION_PAYLOAD_CONFLICT") {
      return {
        error: "이 초안은 다른 내용으로 이미 등록되었습니다. 현재 답변을 확인하거나 별도 답변으로 분리해 주세요.",
        operationConflict: true,
        conflictedOperationId: operationId,
        existingId: replyId,
      };
    }
    return { error: lifecycleError(result.reason) };
  }
  if (!result.replayed && !isSilentPush(session, formData.get("pushMode"))) await notifyQnaReply(session, threadId);
  revalidateQnaPaths(threadId);
  return {
    success: true,
    replyId: result.replyId ?? replyId,
    currentRevision: result.currentRevision ?? undefined,
  };
}

export type EditQnaReplyState =
  | { ok: true; contentHtml: string; editedAt: Date | null }
  | { ok: false; error: string; currentHtml?: string };

/**
 * 답글(질문 본문 포함) 고치기(감사 보완 #7). 작성자 본인만, 휴지통에 없는 질문에서만. 만들기와 같은 정리·빈 글·길이 검사를 거치고
 * `expectedHtml`(고치기 시작할 때 본 본문)이 지금 본문과 다르면 덮지 않는다. 첨부는 바꾸지 않는다.
 */
export async function editQnaReply(
  replyId: string,
  input: { expectedHtml: string; contentHtml: string },
): Promise<EditQnaReplyState> {
  if (await isReadOnlyRequest()) return { ok: false, error: STUDENT_VIEW_WRITE_MESSAGE };
  const session = await requireAuth();
  if (typeof replyId !== "string" || !replyId) return { ok: false, error: "답글을 찾을 수 없습니다." };
  const rawHtml = typeof input?.contentHtml === "string" ? input.contentHtml : "";
  const expectedHtml = typeof input?.expectedHtml === "string" ? input.expectedHtml : "";
  if (isRichTextEmpty(rawHtml)) return { ok: false, error: "내용을 입력해 주세요." };
  const contentHtml = sanitizeHtml(rawHtml);
  if (isRichTextEmpty(contentHtml)) return { ok: false, error: "유효한 내용을 입력해 주세요." };
  if (!isQnaContentWithinLimit(contentHtml)) {
    return { ok: false, error: `질문 본문은 ${QNA_MAX_CONTENT_LABEL} 이하로 저장할 수 있습니다.` };
  }
  const result = await editQnaReplyAtomically(createDbContext(), {
    actorId: session.user.id!,
    replyId,
    expectedHtml,
    contentHtml,
    editId: crypto.randomUUID(),
    now: new Date(),
  });
  if (!result.ok) {
    switch (result.reason) {
      case "NOT_FOUND":
        return { ok: false, error: "답글을 찾을 수 없습니다." };
      case "TRASHED":
        return { ok: false, error: "휴지통에 있는 질문은 고칠 수 없습니다. 복원한 뒤 고쳐 주세요." };
      case "CONFLICT":
        return {
          ok: false,
          error: "다른 창에서 이 글을 먼저 고쳤습니다. 지금 내용을 확인한 뒤 다시 고쳐 주세요.",
          currentHtml: result.currentHtml,
        };
    }
  }
  if (!result.unchanged) revalidateQnaPaths(result.threadId);
  return { ok: true, contentHtml: result.contentHtml, editedAt: result.editedAt };
}

export type QnaLifecycleState = {
  success: boolean;
  error?: string;
  conflictKind?: QnaMutationFailureReason;
  currentRevision?: number;
  purged?: boolean;
};

function lifecycleState(result: QnaMutationResult): QnaLifecycleState {
  return result.ok
    ? {
        success: true,
        currentRevision: result.currentRevision ?? undefined,
        purged: result.resourceState === "PURGED",
      }
    : {
        success: false,
        error: lifecycleError(result.reason),
        conflictKind: result.reason,
        currentRevision: result.currentRevision,
      };
}

export async function updateThreadStatus(
  threadId: string,
  status: QnaStatus,
  operationId: string,
  baseRevision: number,
): Promise<QnaLifecycleState> {
  if (await isReadOnlyRequest()) return { success: false, error: STUDENT_VIEW_WRITE_MESSAGE };
  const session = await requireAuth();
  if (!["OPEN", "ANSWERED", "CLOSED"].includes(status)) {
    return { success: false, error: "올바른 질문 상태가 아닙니다." };
  }
  const result = await setQnaStatusAtomically(createDbContext(), {
    actor: actor(session),
    threadId,
    operationId,
    baseRevision,
    status,
    now: new Date(),
  });
  if (result.ok) revalidateQnaPaths(threadId);
  return lifecycleState(result);
}

/**
 * 학생이 자기 질문을 해결됨(CLOSED)으로 닫는다. 답변을 받은(ANSWERED) 질문만 가능하고,
 * 권한·전이·version 검증은 setQnaStatusAtomically가 원자적으로 맡는다.
 * 관리자도 호출할 수 있으며 이때는 updateThreadStatus(…, "CLOSED", …)와 같다.
 */
export async function closeMyQnaThread(
  threadId: string,
  operationId: string,
  baseRevision: number,
): Promise<QnaLifecycleState> {
  return updateThreadStatus(threadId, "CLOSED", operationId, baseRevision);
}

/**
 * 학생이 닫힌(CLOSED) 자기 질문을 다시 연다(OPEN). 다시 열면 추가 질문을 쓸 수 있다.
 * 권한(작성자 본인)·전이(CLOSED→OPEN)·version 검증은 setQnaStatusAtomically가 원자적으로 맡는다.
 */
export async function reopenMyQnaThread(
  threadId: string,
  operationId: string,
  baseRevision: number,
): Promise<QnaLifecycleState> {
  return updateThreadStatus(threadId, "OPEN", operationId, baseRevision);
}

async function runQnaLifecycle(
  kind: "trash" | "restore" | "purge",
  threadId: string,
  operationId: string,
  baseRevision: number,
): Promise<QnaLifecycleState> {
  if (await isReadOnlyRequest()) return { success: false, error: STUDENT_VIEW_WRITE_MESSAGE };
  const session = await requireAuth();
  const write = {
    actor: actor(session),
    threadId,
    operationId,
    baseRevision,
    now: new Date(),
  };
  const result =
    kind === "trash"
      ? await trashQnaThreadAtomically(createDbContext(), write)
      : kind === "restore"
        ? await restoreTrashedQnaThreadAtomically(createDbContext(), write)
        : await purgeQnaThreadAtomically(createDbContext(), write);
  if (result.ok) {
    revalidateQnaPaths(threadId);
    if (kind === "purge") {
      await processMediaDeletionOutboxBestEffort(createDbContext(), { limit: 5 });
    }
  }
  return lifecycleState(result);
}

export async function trashQnaThread(
  threadId: string,
  operationId: string,
  baseRevision: number,
) {
  return runQnaLifecycle("trash", threadId, operationId, baseRevision);
}

export async function restoreQnaThread(
  threadId: string,
  operationId: string,
  baseRevision: number,
) {
  return runQnaLifecycle("restore", threadId, operationId, baseRevision);
}

export async function purgeQnaThread(
  threadId: string,
  operationId: string,
  baseRevision: number,
) {
  return runQnaLifecycle("purge", threadId, operationId, baseRevision);
}
