/**
 * @file src/components/qna/NewQnaForm.tsx
 * @description 새 Q&A 질문 작성(캔버스 QnaNew·MobileQnaNew 보드).
 * 제목·본문·첨부는 실시간 작성본(여러 기기에서 같은 작성본, 선택창 없음)에 보관하고, 등록은 "질문 등록" 버튼으로만 한다.
 */
"use client";

import { useActionState, useEffect, useRef, useState, useId } from "react";
import { StudentViewWriteShape } from "@/components/student-view/StudentViewLock";
import { useStudentView } from "@/components/student-view/StudentViewContext";
import { CollabNotices } from "@/components/editor/CollabNotices";
import dynamic from "next/dynamic";
import { ComposerActions, ComposerAttachment, ComposerBody, ComposerLayout, ComposerPendingEditor, QUESTION_HEIGHT, TITLE_FIELD_CLASS, TITLE_LABEL_CLASS, missingFieldsHint } from "@/components/community/ComposerLayout";
import { useProgressRouter } from "@/components/app-shell/NavigationProgress";
import { Input } from "@/components/ui/input";
import { AttachmentField } from "@/components/qna/AttachmentField";
import { CollabDraftStatus } from "@/components/editor/CollabDraftStatus";
import { createQnaThread, type CreateThreadState } from "@/lib/actions/qna";
import { useTabLocation } from "@/components/app-shell/tabs/tab-location";
import { useCollabDraftBusy, useCollabFormDraft } from "@/lib/collab/client/useCollabFormDraft";
import { useEditorExtensions } from "@/components/editor/useEditorExtensions";
import { isRichTextEmpty } from "@/lib/rich-text";
import { useDocumentSaveShortcut } from "@/lib/hooks/useDocumentSaveShortcut";
import { CREATION_OPERATION_FIELD } from "@/lib/creation-operation";
import { CreationConflictActions } from "@/components/editor/CreationConflictActions";
import { abandonMediaUpload } from "@/lib/actions/upload";
import { CollabEditorPending } from "@/components/editor/CollabEditorPending";
import { isCollabEditorPending } from "@/lib/collab/client/collab-status";

const FullEditor = dynamic(
  () => import("@/components/editor/FullEditor").then((module) => ({ default: module.FullEditor })),
  { ssr: false, loading: () => <ComposerPendingEditor question><CollabEditorPending variant="bare" /></ComposerPendingEditor> },
);

export function NewQnaForm(props: { actorId: string; returnTo: string }) {
  if (useStudentView()) {
    return (
      <ComposerLayout question returnTo={props.returnTo} backLabel="이전 화면으로">
        <StudentViewWriteShape title="질문 제목을 입력하세요" body="질문 내용을 자세히 작성하세요." submit="질문 등록" />
      </ComposerLayout>
    );
  }
  return <NewQnaFormContent key={props.actorId} {...props} />;
}

const QNA_FIELDS = { title: "", attachmentUrl: "", attachmentObjectId: "" };

function NewQnaFormContent({ actorId, returnTo }: { actorId: string; returnTo: string }) {
  const titleInputId = useId();
  // 같은 사람의 새 질문 작성본은 기기와 관계없이 하나다(room `draft:qna-thread:<본인>:new`).
  const getExtensions = useEditorExtensions();
  const draft = useCollabFormDraft({
    ownerId: actorId,
    room: { draftKind: "qna-thread", ownerId: actorId, scope: "new" },
    fields: QNA_FIELDS,
    extensions: getExtensions,
  });
  const { title, attachmentUrl, attachmentObjectId } = draft.fields;
  // 아무것도 쓰지 않은 작성본 옆의 "보관됨"은 무엇을 보관했는지 헷갈리게 하므로 눈에서만 숨긴다(B-11).
  const draftEmpty = !title.trim() && isRichTextEmpty(draft.contentHtml) && !attachmentUrl && !attachmentObjectId;
  const { contentHtml, operationId } = draft;
  const { canSubmit } = draft;
  const [isUploading, setIsUploading] = useState(false);
  // 본문 이미지가 올라가는 동안에는 제출하지 않는다. 편집기는 계속 쓸 수 있다.
  const [isEditorUploading, setIsEditorUploading] = useState(false);
  const [state, formAction, isPending] = useActionState<CreateThreadState, FormData>(
    async (previous, data) => {
      try {
        return await createQnaThread(previous, data);
      } catch {
        return { error: "저장 결과를 확인하지 못했습니다. 작성 내용은 유지됩니다. 다시 시도해 주세요." };
      }
    },
    {},
  );
  const formRef = useRef<HTMLFormElement>(null);
  const contentInputRef = useRef<HTMLInputElement>(null);
  const handledThreadIdRef = useRef<string | null>(null);
  const router = useProgressRouter();
  const finishDraft = useTabLocation()?.finishDraft;
  // 등록에 성공하면 상세 화면으로 넘어갈 때까지 계속 막아 두 번 등록하지 않게 한다.
  const isRedirecting = Boolean(state.thread?.id);
  const isFormBusy = isPending || isUploading || isRedirecting;
  // 등록에 성공한 뒤에는 이탈 막기를 풀어, 하드 이동(배포 버전 차이 등)에서 나가기 확인이 뜨거나 링크가 막히지 않게 한다.
  useCollabDraftBusy(isPending || isUploading, draft.setParkingBlocked);
  // 작성본은 입력하는 대로 실시간 보관되므로 Cmd/Ctrl+S는 따로 할 일이 없다(브라우저 저장 창만 막는다).
  const handleSaveShortcut = useDocumentSaveShortcut({ disabled: !canSubmit, onSave: () => undefined });

  useEffect(() => {
    if (!state.thread?.id || handledThreadIdRef.current === state.thread.id) return;
    handledThreadIdRef.current = state.thread.id;
    // 등록한 작성본은 모든 기기에서 비운다(제출 뒤 바뀐 입력이 있으면 남긴다).
    draft.clearSubmitted();
    const href = `/dashboard/qna/${encodeURIComponent(state.thread.id)}?returnTo=${encodeURIComponent(returnTo)}`;
    // 다른 칸을 보는 사이 등록이 끝나도 이 작업만 등록한 질문으로 바꾼다.
    if (finishDraft) finishDraft(href, title.trim() || "1:1 질문");
    else router.replace(href);
  }, [draft, finishDraft, title, returnTo, router, state.thread?.id]);

  const hasOperationConflict = Boolean(
    state.operationConflict &&
    state.conflictedOperationId === operationId &&
    state.existingId,
  );

  const backLabel = returnTo.startsWith("/dashboard/qna") ? "1:1 질문 목록으로" : "이전 화면으로";

  return (
    <ComposerLayout question returnTo={returnTo} backLabel={backLabel} isFormBusy={isFormBusy}>
      <form
        ref={formRef}
        action={formAction}
        aria-busy={!draft.canEdit || isFormBusy}
        className="flex flex-col gap-5"
        onKeyDownCapture={handleSaveShortcut}
        onSubmit={(event) => {
          if (!canSubmit || isFormBusy || isEditorUploading || draft.needsReupload || !operationId) {
            event.preventDefault();
            return;
          }
          const latestContentHtml = draft.readHtml();
          if (!title.trim() || isRichTextEmpty(latestContentHtml)) {
            event.preventDefault();
            return;
          }
          if (contentInputRef.current) contentInputRef.current.value = latestContentHtml;
          draft.markSubmitted(attachmentObjectId);
        }}
      >
        <CollabNotices collab={draft.collab} />
        <input type="hidden" name={CREATION_OPERATION_FIELD} value={operationId} />
        <input ref={contentInputRef} type="hidden" name="contentHtml" value={contentHtml} />

        {state.error && (!state.operationConflict || hasOperationConflict) ? (
          <p role="alert" className="bg-destructive-muted p-3 text-ui text-destructive">
            {state.error}
          </p>
        ) : null}

        {hasOperationConflict && state.existingId ? (
          <CreationConflictActions
            existingHref={`/dashboard/qna/${state.existingId}?returnTo=${encodeURIComponent(returnTo)}`}
            existingLabel="기존 질문 열기"
            separateLabel="별도 질문으로 저장"
            onSeparate={() => {
              if (attachmentObjectId) {
                void abandonMediaUpload(attachmentObjectId).catch(() => undefined);
              }
              draft.setField("attachmentUrl", "");
              draft.setField("attachmentObjectId", "");
              draft.rotateOperation();
            }}
            disabled={isFormBusy}
          />
        ) : null}

        <label className={TITLE_LABEL_CLASS} htmlFor={titleInputId}>
          <span>
            제목 <span className="sr-only">필수</span>
          </span>
          <Input
            id={titleInputId}
            name="title"
            value={title}
            onChange={(event) => draft.setField("title", event.target.value)}
            placeholder="질문 제목을 입력하세요"
            required
            disabled={!draft.canEdit || isFormBusy}
            className={TITLE_FIELD_CLASS}
          />
        </label>

        <ComposerBody question>
          {!isCollabEditorPending(draft.collab) && draft.collaboration ? (
            <FullEditor
              collaboration={draft.collaboration}
              allowImageUpload={canSubmit}
              onUploadingChange={setIsEditorUploading}
              placeholder="질문 내용을 자세히 작성하세요. 믹스 녹음, 스크린샷, 트랙 링크를 함께 올릴 수 있습니다."
              disabled={!draft.canEdit || isFormBusy}
              minHeight={QUESTION_HEIGHT}
              pendingView={<ComposerPendingEditor question />}
              ariaLabel="질문 내용"
              toolbar="compact"
              footer={<div className={draftEmpty ? "sr-only" : undefined}><CollabDraftStatus draft={draft} /></div>}
            />
          ) : (
            <ComposerPendingEditor question><CollabEditorPending collab={draft.collab} variant="bare" /></ComposerPendingEditor>
          )}
        </ComposerBody>

        <ComposerAttachment>
          <AttachmentField
            value={attachmentUrl}
            mediaObjectId={attachmentObjectId}
            needsReupload={draft.needsReupload}
            draftOperationId={operationId}
            onChange={(upload) => {
              draft.setField("attachmentUrl", upload?.deliveryUrl ?? "");
              draft.setField("attachmentObjectId", upload?.mediaObjectId ?? "");
            }}
            disabled={!canSubmit || isFormBusy}
            onUploadingChange={setIsUploading}
            trigger="inline"
          />
        </ComposerAttachment>

        {/* 좁은 화면은 아래 고정 막대의 48px 주 버튼, 넓은 화면은 오른쪽 정렬 취소·등록 */}
        <ComposerActions
          returnTo={returnTo}
          isFormBusy={isFormBusy}
          disabled={!canSubmit || isFormBusy || isEditorUploading || draft.needsReupload || !operationId || !title.trim() || isRichTextEmpty(contentHtml)}
          pending={isPending || isRedirecting}
          hint={!canSubmit || isFormBusy || isEditorUploading || draft.needsReupload || !operationId ? undefined : missingFieldsHint(title, isRichTextEmpty(contentHtml), "등록")}
        >
          {isUploading || isEditorUploading ? "업로드 완료 대기…" : isPending || isRedirecting ? "등록 중…" : "질문 등록"}
        </ComposerActions>
      </form>
    </ComposerLayout>
  );
}
