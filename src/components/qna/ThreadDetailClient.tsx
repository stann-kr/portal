/**
 * @file src/components/qna/ThreadDetailClient.tsx
 * @description Q&A 스레드 상세 클라이언트 컴포넌트(캔버스 QnaThread·MobileQnaThread 보드).
 * 위치·제목·상태 머리, 대화 목록, 추가 질문(관리자는 답변) 작성 폼과 관리자 상태 변경.
 * 좁은 화면에서는 이력·휴지통을 위쪽 막대의 더 보기 메뉴로 옮긴다.
 */
"use client";

import { GuideAnchorNote, type QnaGuideAnchorView } from "@/components/qna/GuideAnchorNote";
import { useActionState, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowUp, Check, History, RotateCcw, Trash2 } from "lucide-react";
import { Button, buttonClassName } from "@/components/ui/button";
import { CopyLinkButton } from "@/components/ui/CopyLinkButton";
import { MobileTopBar } from "@/components/app-shell/AppSidebar";
import dynamic from "next/dynamic";

const FullEditor = dynamic(
  () => import("@/components/editor/FullEditor").then((m) => ({ default: m.FullEditor })),
  { ssr: false, loading: () => <CollabEditorPending variant="bare" /> }
);
import { ReplyCard } from "./ReplyCard";
import { QnaReplyEditForm } from "./QnaReplyEditForm";
import { AttachmentField } from "./AttachmentField";
import { MobileMoreMenu, type MobileMoreMenuItem } from "@/components/ui/mobile-more-menu";
import { QnaStatusLabel } from "./qna-display";
import { useCollabFormDraft } from "@/lib/collab/client/useCollabFormDraft";
import { describeCollabStatus, isCollabEditorPending } from "@/lib/collab/client/collab-status";
import { useEditorExtensions } from "@/components/editor/useEditorExtensions";
import { CollabPresence } from "@/components/editor/CollabPresence";
import {
  closeMyQnaThread,
  createQnaReply,
  reopenMyQnaThread,
  updateThreadStatus,
  type CreateReplyState,
} from "@/lib/actions/qna";
import { QNA_STATUS_LABELS } from "@/lib/qna-status";
import type { QnaStatus } from "@/db/schema";
import type { MediaAttachmentKind } from "@/lib/media-lifecycle";
import { isRichTextEmpty } from "@/lib/rich-text";
import { useBusyNavigationGuard } from "@/lib/hooks/useBusyNavigationGuard";
import { useDocumentSaveShortcut } from "@/lib/hooks/useDocumentSaveShortcut";
import { CREATION_OPERATION_FIELD, createCreationOperationId } from "@/lib/creation-operation";
import { CreationConflictActions } from "@/components/editor/CreationConflictActions";
import { QNA_LIFECYCLE_LABELS, useQnaThreadLifecycle, type QnaLifecycleKind } from "@/components/qna/QnaThreadLifecycleActions";
import { ADMIN_TRASHED_DETAIL_NOTE } from "@/lib/trash-restore";
import { abandonMediaUpload } from "@/lib/actions/upload";
import { formatKst, formatKstShortDate } from "@/lib/kst-format";
import { cn } from "@/lib/utils";
import { CollabEditorPending } from "@/components/editor/CollabEditorPending";
import { QueueNextBar, type QueueNext } from "@/components/admin/assignments/AssignmentReviewControls";

/** 넓은 화면 머리와 좁은 화면 메뉴가 같은 이름을 쓴다. 휴지통 이동은 캔버스대로 아이콘 버튼의 이름이다. */
const LIFECYCLE_TRIGGER_LABELS: Record<QnaLifecycleKind, string> = {
  trash: "휴지통으로 이동",
  restore: QNA_LIFECYCLE_LABELS.restore,
  purge: QNA_LIFECYCLE_LABELS.purge,
};

const STATUS_OPTIONS: readonly QnaStatus[] = ["OPEN", "ANSWERED", "CLOSED"];

const REPLY_FIELDS = { attachmentUrl: "", attachmentObjectId: "" };

type Reply = {
  id: string;
  contentHtml: string;
  attachmentUrl: string | null | undefined;
  /** 서버가 media MIME에서 계산한 첨부 종류(이미지 viewer용). */
  attachmentKind?: MediaAttachmentKind | null;
  /** 서버가 media MIME에서 계산한 짧은 형식 이름(MP3 등). 이미지가 아닌 첨부 칩 글자에 쓴다. */
  attachmentFormat?: string | null;
  createdAt: Date | null | undefined;
  /** 작성자가 본문을 고친 시각(감사 보완 #7). */
  editedAt?: Date | string | null;
  /** 작성자 id. 지금 사람과 같으면 "고치기"를 보인다. */
  authorId?: string | null;
  authorName: string | null | undefined;
  authorRole: string | null | undefined;
};

interface ThreadDetailClientProps {
  threadId: string;
  status: QnaStatus;
  version: number;
  deletedAt: string | null;
  /** Stann이 휴지통으로 보낸 질문이라 보는 학생이 되살릴 수 없다(서버 복원 규칙과 같은 값). */
  restoreLocked?: boolean;
  replies: Reply[];
  isAdmin: boolean;
  /** 지금 사람이 이 질문을 쓴 학생이면 true(해결됨으로 닫기·다시 열기). */
  isAuthor?: boolean;
  actorId: string;
  title: string;
  studentName: string;
  /** 관리자가 보면 학생 이름을 그 학생 Q&A 탭 링크로 둔다(캔버스 AdminUx1123 ④). */
  studentHref?: string | null;
  createdAt: string | null;
  returnTo: string;
  /** 업무함에서 연 질문이면 돌아가기 이름이 "업무함으로"가 된다(캔버스 UxReview1120Admin ①). */
  backToWorkQueue?: boolean;
  /** 업무함에서 연 질문에 답한 뒤 다음 미답변 질문으로 이어 주는 줄. 그 밖에는 없다. */
  queueNext?: QueueNext;
  /** 가이드 구간에서 시작한 질문이면 그 위치. */
  guideAnchor?: QnaGuideAnchorView | null;
}

export function ThreadDetailClient(props: ThreadDetailClientProps) {
  return <ThreadDetailContent key={JSON.stringify([props.actorId, props.threadId])} {...props} />;
}

function ThreadDetailContent({
  threadId,
  status,
  version,
  deletedAt,
  restoreLocked = false,
  replies: initialReplies,
  isAdmin,
  isAuthor = false,
  actorId,
  title,
  studentName,
  studentHref = null,
  createdAt,
  returnTo,
  backToWorkQueue = false,
  queueNext,
  guideAnchor,
}: ThreadDetailClientProps) {
  // 같은 사람의 이 질문 답글 작성본은 기기와 관계없이 하나다(room `draft:qna-reply:<본인>:<질문>`).
  const getExtensions = useEditorExtensions();
  const draft = useCollabFormDraft({
    ownerId: actorId,
    room: { draftKind: "qna-reply", ownerId: actorId, scope: threadId },
    fields: REPLY_FIELDS,
    extensions: getExtensions,
  });
  const { attachmentUrl, attachmentObjectId } = draft.fields;
  const { contentHtml, operationId } = draft;
  const loaded = draft.ready && draft.collab.mode === "write";
  const [isUploading, setIsUploading] = useState(false);
  // 본문 이미지가 올라가는 동안에는 제출하지 않는다. 편집기는 계속 쓸 수 있다.
  const [isEditorUploading, setIsEditorUploading] = useState(false);
  // 바닥 줄에 둘 자리가 없는 첨부 업로드 실패 안내는 입력란 위 안내 자리에 그린다.
  const [attachmentError, setAttachmentError] = useState("");
  // 편집기의 이미지 업로드 상태·마크다운 전환을 바닥 줄(좁은 화면은 초안 상태 줄)에 넣는 자리.
  const [editorToolsElement, setEditorToolsElement] = useState<HTMLSpanElement | null>(null);
  const [isPending, startTransition] = useTransition();
  // 상태와 CAS 기준은 같은 서버 snapshot에서 가져온다.
  const currentStatus = status;
  const currentVersion = version;
  const [statusError, setStatusError] = useState<string | null>(null);
  const statusOperationIdsRef = useRef(new Map<string, string>());
  const formRef = useRef<HTMLFormElement>(null);
  const contentInputRef = useRef<HTMLInputElement>(null);
  const handledReplyIdRef = useRef<string | null>(null);
  const router = useRouter();

  const [replyState, replyAction, isReplying] = useActionState<
    CreateReplyState,
    FormData
  >(async (previous, data) => {
    try {
      return await createQnaReply(threadId, previous, data);
    } catch {
      return { error: "저장 결과를 확인하지 못했습니다. 작성 내용은 유지됩니다. 다시 시도해 주세요." };
    }
  }, {});
  const isReplyFormBusy = isReplying || isUploading || isPending;
  useBusyNavigationGuard(isReplyFormBusy);

  // 작성본은 입력하는 대로 실시간 보관되므로 Cmd/Ctrl+S는 따로 할 일이 없다(브라우저 저장 창만 막는다).
  const handleReplySaveShortcut = useDocumentSaveShortcut({ disabled: !loaded, onSave: () => undefined });

  // 답변 등록 성공 시 draft 삭제 + 폼 초기화 (에디터 remount)
  useEffect(() => {
    if (replyState.replyId && handledReplyIdRef.current !== replyState.replyId) {
      handledReplyIdRef.current = replyState.replyId;
      // 등록한 작성본은 모든 기기에서 비운다(제출 뒤 바뀐 입력이 있으면 남긴다).
      draft.clearSubmitted();
      setAttachmentError("");
      router.refresh();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replyState.replyId]);

  const hasOperationConflict = Boolean(
    replyState.operationConflict &&
    replyState.conflictedOperationId === operationId &&
    replyState.existingId,
  );
  const hasReplyDraft =
    !isRichTextEmpty(contentHtml) ||
    Boolean(attachmentUrl) ||
    Boolean(attachmentObjectId);
  // 종료된 질문: 학생은 쓰던 초안만 보고(등록 불가), Stann은 답변 칸이 열려 있어 등록하면 "답변 완료"로 다시 열린다(2026-11-13 사용자 결정).
  const showReplyComposer = currentStatus !== "CLOSED" || hasReplyDraft || isAdmin;
  const isTrashed = Boolean(deletedAt);
  const [editingReplyId, setEditingReplyId] = useState<string | null>(null);

  // 관리자는 어떤 상태로든, 질문한 학생은 해결됨으로 닫기(ANSWERED→CLOSED)·다시 열기(CLOSED→OPEN)만 한다.
  const handleStatusChange = (newStatus: QnaStatus) => {
    setStatusError(null);
    startTransition(async () => {
      const operationKey = `${newStatus}:${currentVersion}`;
      const statusOperationId =
        statusOperationIdsRef.current.get(operationKey) ??
        createCreationOperationId();
      statusOperationIdsRef.current.set(operationKey, statusOperationId);
      try {
        const result = isAdmin
          ? await updateThreadStatus(threadId, newStatus, statusOperationId, currentVersion)
          : newStatus === "CLOSED"
            ? await closeMyQnaThread(threadId, statusOperationId, currentVersion)
            : await reopenMyQnaThread(threadId, statusOperationId, currentVersion);
        if (!result.success) {
          setStatusError(result.error ?? "상태를 변경하지 못했습니다.");
          if (result.currentRevision) router.refresh();
          return;
        }
        statusOperationIdsRef.current.delete(operationKey);
        // 성공하면 action이 revalidatePath로 새 화면을 같은 응답에 담아 보낸다(따로 다시 받지 않는다).
      } catch {
        setStatusError("상태를 변경하지 못했습니다. 다시 시도해 주세요.");
      }
    });
  };

  const lifecycleButtonRef = useRef<HTMLButtonElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const lifecycle = useQnaThreadLifecycle({
    actionButtonRef: lifecycleButtonRef,
    fallbackFocusRef: titleRef,
    disabled: isReplyFormBusy,
    transition: { isPending, start: startTransition },
    threadId,
    version: currentVersion,
    deletedAt,
    canRestore: !restoreLocked,
    canPurge: isAdmin,
    returnTo,
  });
  // 위쪽 막대 메뉴는 셸이 그리므로 최신 요청 함수를 ref로 넘겨 메뉴 요소를 매 입력마다 새로 만들지 않는다.
  const lifecycleRequestRef = useRef(lifecycle.request);
  useLayoutEffect(() => {
    lifecycleRequestRef.current = lifecycle.request;
  });
  const requestLifecycle = useCallback((trigger: HTMLElement | null) => lifecycleRequestRef.current(trigger), []);

  const historyHref = `/dashboard/qna/${threadId}/history?returnTo=${encodeURIComponent(returnTo)}`;
  const lifecycleKind = lifecycle.actionKind;
  const lifecycleDisabled = lifecycle.triggerDisabled;
  const mobileActions = useMemo(() => {
    const historyItem: MobileMoreMenuItem = { key: "history", label: "변경 이력", Icon: History, href: historyHref };
    const items: MobileMoreMenuItem[] = lifecycleKind
      ? [historyItem, {
        key: lifecycleKind,
        label: LIFECYCLE_TRIGGER_LABELS[lifecycleKind],
        Icon: lifecycleKind === "restore" ? RotateCcw : Trash2,
        destructive: lifecycleKind !== "restore",
        disabled: lifecycleDisabled,
        onSelect: requestLifecycle,
      }]
      : [historyItem];
    return <MobileMoreMenu label="더 보기" items={items} disabled={isReplyFormBusy} />;
  }, [historyHref, isReplyFormBusy, lifecycleDisabled, lifecycleKind, requestLifecycle]);

  const longDate = formatKst(createdAt, { year: "numeric", month: "long", day: "numeric" }, "");
  const shortDate = formatKstShortDate(createdAt, "");
  const submitLabel = isUploading || isEditorUploading
    ? "업로드 완료 대기..."
    : isReplying
      ? "등록 중..."
      : isAdmin
        ? "답변 등록"
        : "질문 추가";
  const backLabel = backToWorkQueue ? "업무함으로" : returnTo.startsWith("/dashboard/qna") ? "Q&A 목록으로" : "이전 화면으로";
  const isClosed = currentStatus === "CLOSED";
  const studentCanClose = !isAdmin && isAuthor && currentStatus === "ANSWERED";
  const studentCanReopen = !isAdmin && isAuthor && isClosed;
  // 종료로 답변 칸이 잠기는 것은 학생뿐이다(서버도 Stann의 답변만 종료된 질문을 다시 연다).
  const composerLocked = isClosed && !isAdmin;
  const adminReopensOnReply = isClosed && isAdmin;
  const reopenNote = '종료된 질문입니다. 답변을 등록하면 "답변 완료"로 다시 열립니다.';
  const draftView = describeCollabStatus({
    connection: draft.collab.status,
    mode: draft.collab.mode,
    isSaver: false,
    autosave: "idle",
    autosaveError: null,
    blockedMessage: "",
    manual: true,
  });
  // 좁은 화면 입력 막대 grid 자리(MobileQnaThread). 넓은 화면 상자는 flex라 이 자리 class가 쓰이지 않는다.
  // 고른 첨부 칩은 클립 버튼 자리 대신 초안 상태 아래 한 줄을 쓰고, 입력란이 그 칸까지 넓어진다.
  const hasAttachment = Boolean(attachmentUrl);
  const composerCells = {
    attachment: hasAttachment ? "col-span-3 row-start-2 min-w-0" : "col-start-1 row-start-2",
    editor: cn(
      hasAttachment ? "row-start-3" : "row-start-2",
      hasAttachment
        ? (composerLocked ? "col-span-3 col-start-1" : "col-span-2 col-start-1")
        : (composerLocked ? "col-span-2 col-start-2" : "col-start-2"),
    ),
    submit: cn("col-start-3", hasAttachment ? "row-start-3" : "row-start-2"),
  };

  return (
    <div className="flex flex-1 flex-col gap-4 md:gap-7">
      <MobileTopBar title="Q&A" back={{ href: returnTo, label: backLabel }} actions={mobileActions} />

      <nav aria-label="위치" className="hidden min-w-0 items-center gap-1.5 text-ui md:flex">
        <Link
          href={returnTo}
          aria-disabled={isReplyFormBusy}
          tabIndex={isReplyFormBusy ? -1 : undefined}
          className={cn(
            "shrink-0 inline-flex items-center touch:min-h-11 touch:min-w-11 text-secondary-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            isReplyFormBusy && "pointer-events-none opacity-50",
          )}
          onClick={(event) => {
            if (isReplyFormBusy) event.preventDefault();
          }}
        >
          {backToWorkQueue ? (
            <span className="inline-flex h-8 items-center gap-1.5">
              <ArrowLeft className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
              업무함으로
            </span>
          ) : "Q&A"}
        </Link>
        {backToWorkQueue ? null : (
          <>
            <span aria-hidden="true" className="text-faint">/</span>
            <span aria-current="page" className="min-w-0 truncate text-foreground">{title}</span>
          </>
        )}
      </nav>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1.5">
          <h1 ref={titleRef} tabIndex={-1} className="break-words text-xl font-semibold tracking-title focus:outline-none md:text-2xl md:tracking-display">{title}</h1>
          <p className="flex flex-wrap items-center gap-1.5 text-ui text-muted-foreground">
            <QnaStatusLabel status={currentStatus} />
            <span aria-hidden="true">·</span>
            <span>
              {isAdmin ? (
                <>
                  {studentHref ? (
                    <Link href={studentHref} className="inline-flex items-center rounded-sm touch:min-h-11 touch:min-w-11 text-secondary-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      {studentName}
                    </Link>
                  ) : studentName}
                  {" · "}
                </>
              ) : null}
              {longDate ? (
                <>
                  <span className="md:hidden">{shortDate} 질문</span>
                  <span className="hidden md:inline">{longDate} 질문</span>
                </>
              ) : "작성일 미정"}
            </span>
          </p>
          {guideAnchor ? <GuideAnchorNote anchor={guideAnchor} /> : null}
        </div>
        <div className="hidden shrink-0 items-center gap-1 touch:gap-2 md:flex">
          <CopyLinkButton path={`/dashboard/qna/${encodeURIComponent(threadId)}`} title={title} />
          <Link href={historyHref} className={buttonClassName({ variant: "ghost" })}>
            변경 이력
          </Link>
          {lifecycleKind === "trash" ? (
            <Button
              ref={lifecycleButtonRef}
              type="button"
              variant="ghost"
              size="icon"
              aria-label={LIFECYCLE_TRIGGER_LABELS.trash}
              aria-expanded={lifecycle.confirmOpen}
              disabled={lifecycleDisabled}
              onClick={(event) => lifecycle.request(event.currentTarget)}
            >
              <Trash2 className="size-4" strokeWidth={1.6} aria-hidden="true" />
            </Button>
          ) : lifecycleKind ? (
            <Button
              ref={lifecycleButtonRef}
              type="button"
              variant={lifecycleKind === "purge" ? "destructive" : "outline"}
              aria-expanded={lifecycleKind === "purge" ? lifecycle.confirmOpen : undefined}
              disabled={lifecycleDisabled}
              onClick={(event) => lifecycle.request(event.currentTarget)}
            >
              {lifecycleKind === "restore"
                ? <RotateCcw className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
                : <Trash2 className="size-3.5" strokeWidth={1.6} aria-hidden="true" />}
              {LIFECYCLE_TRIGGER_LABELS[lifecycleKind]}
            </Button>
          ) : null}
        </div>
      </header>

      <div className="flex flex-col items-start gap-1 empty:hidden">{lifecycle.feedback}</div>

      {isTrashed ? (
        <p role="status" className="rounded-lg border border-warning-border bg-warning-muted p-4 text-body text-foreground">
          휴지통에 있는 Q&amp;A입니다. 답변과 상태 변경 이력은 함께 보존되며 복원 전에는 새 답변을 등록할 수 없습니다.
          {restoreLocked ? ` ${ADMIN_TRASHED_DETAIL_NOTE}` : null}
        </p>
      ) : null}

      {/* 질문한 학생: 답변을 받으면 해결됨으로 닫고, 닫은 질문은 다시 열어 추가 질문을 쓴다. 좁은 화면은 링크 복사도 여기 둔다. */}
      {!isTrashed ? (
        <div
          className={cn(
            "flex w-full flex-wrap items-center justify-end gap-2 md:justify-start",
            !studentCanClose && !studentCanReopen && "md:hidden",
          )}
        >
          <CopyLinkButton className="md:hidden" path={`/dashboard/qna/${encodeURIComponent(threadId)}`} title={title} />
          {studentCanClose ? (
            <Button type="button" variant="outline" pending={isPending} disabled={isPending || isReplyFormBusy} onClick={() => handleStatusChange("CLOSED")}>
              <Check className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
              해결됨으로 닫기
            </Button>
          ) : studentCanReopen ? (
            <Button type="button" variant="outline" pending={isPending} disabled={isPending || isReplyFormBusy} onClick={() => handleStatusChange("OPEN")}>
              <RotateCcw className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
              다시 열기
            </Button>
          ) : null}
        </div>
      ) : null}

      {/* 관리자 상태 변경 */}
      {isAdmin && !isTrashed ? (
        <div role="group" aria-label="스레드 상태 변경" className="flex flex-wrap items-center gap-3">
          <span aria-hidden="true" className="text-ui text-secondary-foreground">상태 변경</span>
          <div className="inline-flex h-12 items-center gap-0.5 rounded-md bg-muted p-0.5 md:fine-hover:h-8">
            {STATUS_OPTIONS.map((option) => {
              const isCurrent = currentStatus === option;
              return (
                <button
                  key={option}
                  onClick={() => handleStatusChange(option)}
                  type="button"
                  disabled={!loaded || isCurrent || isPending || isReplyFormBusy}
                  aria-pressed={isCurrent}
                  className={cn(
                    "h-11 rounded-sm px-3 text-ui transition-colors touch:min-w-11 md:fine-hover:h-7 duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none disabled:cursor-default",
                    isCurrent
                      ? "bg-background font-medium text-foreground shadow-segment"
                      : "text-secondary-foreground hover:text-foreground disabled:opacity-50",
                  )}
                >
                  {QNA_STATUS_LABELS[option]}
                </button>
              );
            })}
          </div>
          {isPending ? <span role="status" className="text-xs text-muted-foreground">변경 중...</span> : null}
        </div>
      ) : null}
      {statusError ? <p role="alert" className="text-ui text-destructive">{statusError}</p> : null}

      {/* 대화 */}
      <ol className="flex flex-col border-t border-border">
        {initialReplies.map((reply, index) => {
          const canEdit = !isTrashed && Boolean(reply.authorId) && reply.authorId === actorId;
          const editLabel = index === 0 && !isAdmin ? "내 질문" : isAdmin ? "내 답변" : "내 추가 질문";
          return (
            <ReplyCard
              key={reply.id}
              reply={reply}
              action={canEdit && editingReplyId !== reply.id ? (
                <button
                  type="button"
                  onClick={() => setEditingReplyId(reply.id)}
                  aria-label={`${editLabel} 고치기`}
                  className="inline-flex h-11 items-center rounded-sm px-2 text-xs text-secondary-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:fine-hover:h-7"
                >
                  고치기
                </button>
              ) : null}
              editor={canEdit && editingReplyId === reply.id ? (
                <QnaReplyEditForm
                  actorId={actorId}
                  reply={reply}
                  label={editLabel}
                  onClose={() => setEditingReplyId(null)}
                />
              ) : undefined}
            />
          );
        })}
      </ol>

      {queueNext ? <QueueNextBar queueNext={queueNext} kind="qna" /> : null}

      {/* 답변 작성 폼: 넓은 화면은 r10 상자 하나(QnaThread), 좁은 화면은 화면 아래 입력 막대(MobileQnaThread) */}
      {showReplyComposer && !isTrashed && (
        <form
          ref={formRef}
          action={replyAction}
          aria-busy={!loaded || isReplyFormBusy}
          className={cn(
            "sticky-dock sticky bottom-0 z-10 -mx-5 -mb-8 mt-auto flex flex-col gap-2 border-t border-border bg-background px-5 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2",
            "md:static md:z-auto md:mx-0 md:mb-0 md:border-0 md:bg-transparent md:p-0",
          )}
          onKeyDownCapture={handleReplySaveShortcut}
          onSubmit={(event) => {
            if (!loaded || composerLocked || isReplyFormBusy || isEditorUploading || !operationId) {
              event.preventDefault();
              return;
            }
            const latestContentHtml = draft.readHtml();
            if (isRichTextEmpty(latestContentHtml)) {
              event.preventDefault();
              return;
            }
            if (contentInputRef.current) contentInputRef.current.value = latestContentHtml;
            draft.markSubmitted();
          }}
        >
          <input type="hidden" name={CREATION_OPERATION_FIELD} value={operationId} />
          <input ref={contentInputRef} type="hidden" name="contentHtml" value={contentHtml} />
          <p className={cn("text-ui font-semibold text-secondary-foreground", !composerLocked && "sr-only")}>
            {composerLocked
              ? "미전송 초안"
              : isAdmin
                ? "답변 작성"
                : "추가 질문"}
          </p>
          {/* 안내·오류·충돌 선택은 입력란 위에 둔다(좁은 화면에서는 입력 막대 안에서 길어지면 스크롤). */}
          <div className="flex max-h-[40dvh] flex-col gap-2 overflow-y-auto empty:hidden md:max-h-none md:overflow-visible">
            {adminReopensOnReply ? (
              <p role="note" className="px-1 text-xs leading-[18px] text-muted-foreground md:hidden">{reopenNote}</p>
            ) : null}
            {composerLocked ? (
              <p role="status" className="rounded-lg border border-warning-border bg-warning-muted px-3 py-2 text-ui text-foreground">
                스레드가 종료되어 등록할 수 없지만, 작성 중이던 내용은 실시간 작성본에 보존되어 있습니다.{" "}
                {/* 질문 작성자는 위의 "다시 열기"로 직접 열 수 있다(studentCanReopen). */}
                {studentCanReopen
                  ? "위의 “다시 열기”를 누르면 이어서 등록할 수 있습니다."
                  : "내용을 복사하거나 Stann이 다시 열 때 이어서 등록할 수 있습니다."}
              </p>
            ) : null}
            {replyState.error && (!replyState.operationConflict || hasOperationConflict) && (
              <p role="alert" className="text-ui text-destructive">{replyState.error}</p>
            )}
            {attachmentError ? (
              <p role="alert" className="text-ui text-destructive">파일을 업로드하지 못했습니다. {attachmentError}</p>
            ) : null}
            {hasOperationConflict ? (
              <CreationConflictActions
                existingLabel="현재 답변 새로고침"
                separateLabel="별도 답변으로 등록"
                onOpenExisting={() => router.refresh()}
                onSeparate={() => {
                  if (attachmentObjectId) {
                    void abandonMediaUpload(attachmentObjectId).catch(() => undefined);
                  }
                  draft.setField("attachmentUrl", "");
                  draft.setField("attachmentObjectId", "");
                  draft.rotateOperation();
                }}
                disabled={isReplyFormBusy}
              />
            ) : null}
            {replyState.success && !hasReplyDraft ? (
              <p role="status" className="text-ui text-success">등록했습니다.</p>
            ) : null}
          </div>

          {/*
            넓은 화면: [본문][바닥 줄: 파일 첨부 · (도구·초안 상태·등록)] 세로 상자.
            좁은 화면: 바닥 줄을 풀어(contents) 한 grid에 놓는다. 1행 초안 상태, (첨부 칩), 마지막 행 클립·입력란·등록.
          */}
          <div
            className={cn(
              "relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-end gap-x-2 gap-y-1",
              "md:flex md:flex-col md:items-stretch md:gap-0 md:rounded-lg md:border md:border-border md:bg-background md:transition-[border-color,box-shadow] md:duration-[var(--duration-fast)] md:focus-within:border-ring md:focus-within:ring-1 md:focus-within:ring-ring md:motion-reduce:transition-none",
            )}
          >
            <div
              className={cn(
                composerCells.editor,
                // MobileQnaThread 입력란: 44px부터 자라는 선 있는 r8 칸. QnaThread는 상자 안의 선 없는 글 칸(최소 96 + 위아래 14).
                "flex max-h-[40dvh] min-h-11 flex-col rounded-touch border border-border bg-background transition-[border-color,box-shadow] duration-[var(--duration-fast)] focus-within:border-ring focus-within:ring-1 focus-within:ring-ring motion-reduce:transition-none",
                "md:max-h-none md:min-h-[124px] md:rounded-none md:border-0 md:bg-transparent md:focus-within:ring-0",
              )}
            >
              {!isCollabEditorPending(draft.collab) && draft.collaboration ? (
                <FullEditor
                  collaboration={draft.collaboration}
                  onUploadingChange={setIsEditorUploading}
                  variant="bare"
                  toolbar="none"
                  toolsContainer={editorToolsElement}
                  contentClassName={cn("px-3 py-2.5 text-base leading-[22px] md:px-4 md:py-3.5 md:text-md md:leading-6", hasReplyDraft && "max-md:pr-16")}
                  placeholder={isAdmin ? "답변을 입력하세요" : "추가 질문을 입력하세요"}
                  disabled={!loaded || composerLocked || isReplyFormBusy}
                  ariaLabel={isAdmin ? "Q&A 답변 내용" : "Q&A 추가 질문 내용"}
                />
              ) : (
                <CollabEditorPending collab={draft.collab} variant="bare" />
              )}
            </div>

            <div className="contents md:flex md:min-h-12 md:items-center md:justify-between md:gap-3 md:border-t md:border-muted md:py-2 md:pl-3 md:pr-2">
              <div className={composerCells.attachment}>
                <AttachmentField
                  value={attachmentUrl}
                  mediaObjectId={attachmentObjectId}
                  draftOperationId={operationId}
                  onChange={(upload) => {
                    draft.setField("attachmentUrl", upload?.deliveryUrl ?? "");
                    draft.setField("attachmentObjectId", upload?.mediaObjectId ?? "");
                  }}
                  disabled={!loaded || composerLocked || isReplyFormBusy}
                  onUploadingChange={setIsUploading}
                  onErrorChange={setAttachmentError}
                  trigger="composer"
                />
              </div>
              {adminReopensOnReply ? (
                <p role="note" className="hidden min-w-0 flex-[1_1_12rem] text-xs leading-[18px] text-muted-foreground md:block">{reopenNote}</p>
              ) : null}
              <div className="contents md:flex md:shrink-0 md:items-center md:gap-3">
                {/*
                  좁은 화면(B 묶음 ④): 줄을 풀어(contents) 따로 한 줄을 차지하지 않는다. 편집기 도구 자리는 내용이 있을 때만 1행,
                  초안 상태는 쓴 내용이 있을 때만 입력란 안 오른쪽 끝에 작게 둔다.
                */}
                <div className="contents md:flex md:min-w-0 md:items-center md:justify-between md:gap-3">
                  {/* 편집기의 이미지 업로드 상태·마크다운 전환이 들어오는 자리 */}
                  <span
                    ref={setEditorToolsElement}
                    className="col-span-3 row-start-1 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 px-1 text-xs text-muted-foreground empty:hidden md:px-0"
                  />
                  {loaded ? (
                    <span
                      role="status"
                      aria-live="polite"
                      className={cn(
                        "pointer-events-none absolute bottom-3 right-[3.75rem] inline-flex shrink-0 items-center gap-3 text-[11px] text-muted-foreground",
                        "md:pointer-events-auto md:static md:ml-auto md:text-xs",
                        // 내용이 없을 때도 live 영역은 남기고 눈에만 숨긴다(display:none이면 안내를 읽지 못한다).
                        !hasReplyDraft && "max-md:sr-only",
                      )}
                    >
                      <CollabPresence awareness={draft.collab.status === "solo" ? null : draft.collab.provider?.awareness} />
                      <span title={draftView.message}>{draftView.shortMessage}</span>
                    </span>
                  ) : null}
                </div>
                {!composerLocked ? (
                  <Button
                    type="submit"
                    aria-label={submitLabel}
                    disabled={!loaded || isReplyFormBusy || isEditorUploading || !operationId || isRichTextEmpty(contentHtml)}
                    className={cn(composerCells.submit, "size-11 shrink-0 rounded-touch p-0 md:h-8 md:w-auto md:rounded-md md:px-3.5")}
                  >
                    <ArrowUp className="size-[18px] md:hidden" strokeWidth={1.8} aria-hidden="true" />
                    <span className="hidden md:inline">{submitLabel}</span>
                  </Button>
                ) : null}
              </div>
            </div>
          </div>

        </form>
      )}

      {composerLocked && !hasReplyDraft && !isTrashed && (
        <p className="py-4 text-center text-body text-muted-foreground">
          종료된 스레드입니다.
        </p>
      )}
    </div>
  );
}
