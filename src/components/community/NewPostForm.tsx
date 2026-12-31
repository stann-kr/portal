/**
 * @file src/components/community/NewPostForm.tsx
 * @description 새 게시물 작성(캔버스 CommunityNew 보드). 게시판 유형·채널·제목·본문(믹스셋은 오디오)을
 * 한 초안으로 보존하고, 게시는 "게시하기" 버튼으로만 한다.
 * 믹스셋은 업로드한 오디오 파일 또는 YouTube·SoundCloud 링크 중 하나를 고른다. 두 값은 각각 보존하고
 * 고른 방식의 값만 전송한다(전환해도 업로드한 파일을 잃지 않는다).
 * WAV·AIFF·FLAC은 브라우저에서 MP3(192kbps, 길면 95MB 안으로 낮춤)로 바꿔 올리고, 변환 중 만든 파형은
 * `onAudioPrepared`(src/lib/audio/on-audio-prepared.ts)로 넘긴다. 그대로 올린 MP3는 업로드 직후 같은 파일로
 * 파형을 만들어 저장한다(`savePeaksForUploadedMp3`, 기다리지 않음).
 */
"use client";

import { MentionAudience } from "@/components/community/MentionCandidates";
import { AudienceChoice } from "@/components/community/AudienceChoice";
import { NotifyStudentsOption, useNotifyStudents } from "@/components/push/NotifyStudentsOption";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { StudentViewWriteShape } from "@/components/student-view/StudentViewLock";
import { useStudentView } from "@/components/student-view/StudentViewContext";
import { CollabNotices } from "@/components/editor/CollabNotices";
import dynamic from "next/dynamic";
import { ComposerActions, ComposerAttachment, ComposerBody, ComposerLayout, ComposerPendingEditor, POST_HEIGHT, TITLE_FIELD_CLASS, TITLE_LABEL_CLASS, BOARD_TYPES, ChannelLoading, MIXSET_MEDIA_MODES, type MixsetMediaMode, missingFieldsHint } from "@/components/community/ComposerLayout";
import { useProgressRouter } from "@/components/app-shell/NavigationProgress";
import { useTabLocation } from "@/components/app-shell/tabs/tab-location";
import { Music2, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { ChoiceGroup } from "@/components/ui/choice-group";
import { FileUploader } from "@/components/upload/FileUploader";
import { CollabDraftStatus } from "@/components/editor/CollabDraftStatus";
import { useEditorExtensions } from "@/components/editor/useEditorExtensions";
import { createPost, type CreatePostState } from "@/lib/actions/posts";
import { getCategories } from "@/lib/actions/categories";
import { useCollabDraftBusy, useCollabFormDraft } from "@/lib/collab/client/useCollabFormDraft";
import { useDocumentSaveShortcut } from "@/lib/hooks/useDocumentSaveShortcut";
import { isRichTextEmpty } from "@/lib/rich-text";
import { CREATION_OPERATION_FIELD } from "@/lib/creation-operation";
import { CreationConflictActions } from "@/components/editor/CreationConflictActions";
import { abandonMediaUpload } from "@/lib/actions/upload";
import { MIXSET_LINK_FIELD, normalizeMixsetLinkUrl } from "@/lib/community-mixset-media";
import { isImplicitSubmitEnter } from "@/components/community/empty-title-enter";
import { CollabEditorPending } from "@/components/editor/CollabEditorPending";
import { isCollabEditorPending } from "@/lib/collab/client/collab-status";
import { onAudioPrepared } from "@/lib/audio/on-audio-prepared";
import { savePeaksForUploadedMp3 } from "@/components/player/compute-audio-peaks";
import { MP3_DEFAULT_BITRATE_KBPS } from "@/lib/audio/mp3-bitrate";

const EMPTY_TITLE_ERROR = "제목을 입력해 주세요.";

const FullEditor = dynamic(
  () => import("@/components/editor/FullEditor").then((module) => ({ default: module.FullEditor })),
  { ssr: false, loading: () => <ComposerPendingEditor><CollabEditorPending variant="bare" /></ComposerPendingEditor> },
);

export type PostBoardType = "ANNOUNCEMENT" | "GENERAL" | "FEEDBACK";

type NewPostFormProps = {
  actorId: string;
  isAdmin: boolean;
  defaultBoardType: PostBoardType;
  defaultCategory: string;
  returnTo: string;
};

export function NewPostForm(props: NewPostFormProps) {
  if (useStudentView()) {
    return (
      <ComposerLayout returnTo={props.returnTo} backLabel="이전 화면으로">
        <StudentViewWriteShape title="제목을 입력하세요" body="내용을 입력하세요" submit="게시" />
      </ComposerLayout>
    );
  }
  return <NewPostFormContent key={props.actorId} {...props} />;
}

function NewPostFormContent({
  actorId,
  isAdmin,
  defaultBoardType,
  defaultCategory,
  returnTo,
}: NewPostFormProps) {
  const titleInputId = useId();
  // 같은 사람의 새 게시물 작성본은 기기와 관계없이 하나다(room `draft:post:<본인>:new`).
  const getExtensions = useEditorExtensions();
  const draft = useCollabFormDraft({
    ownerId: actorId,
    room: { draftKind: "post", ownerId: actorId, scope: "new" },
    fields: {
      boardType: defaultBoardType,
      audience: "ALL",
      category: defaultCategory,
      isPinned: "false",
      title: "",
      mediaUrl: "",
      mediaObjectId: "",
      mixsetMediaMode: "audio",
      mixsetLinkUrl: "",
    },
    extensions: getExtensions,
  });
  const boardType: PostBoardType =
    draft.fields.boardType === "ANNOUNCEMENT" && !isAdmin
      ? "GENERAL"
      : draft.fields.boardType === "ANNOUNCEMENT" || draft.fields.boardType === "FEEDBACK" || draft.fields.boardType === "GENERAL"
        ? draft.fields.boardType
        : defaultBoardType;
  const audience = draft.fields.audience === "ENROLLED" ? "ENROLLED" : "ALL";
  const category = draft.fields.category;
  const isPinned = draft.fields.isPinned === "true";
  const title = draft.fields.title;
  const mediaUrl = draft.fields.mediaUrl;
  const mediaObjectId = draft.fields.mediaObjectId;
  const mixsetMediaMode: MixsetMediaMode = draft.fields.mixsetMediaMode === "link" ? "link" : "audio";
  const mixsetLinkUrl = draft.fields.mixsetLinkUrl;
  const setBoardType = (value: PostBoardType) => draft.setField("boardType", value);
  const setCategory = (value: string) => draft.setField("category", value);
  const setIsPinned = (value: boolean) => draft.setField("isPinned", value ? "true" : "false");
  const setTitle = (value: string) => draft.setField("title", value);
  const setMediaUrl = (value: string) => draft.setField("mediaUrl", value);
  const setMediaObjectId = (value: string) => draft.setField("mediaObjectId", value);
  const setMixsetMediaMode = (value: MixsetMediaMode) => draft.setField("mixsetMediaMode", value);
  const setMixsetLinkUrl = (value: string) => draft.setField("mixsetLinkUrl", value);
  const { contentHtml, operationId } = draft;
  const { canSubmit } = draft;
  const [categories, setCategories] = useState<{ id: string; slug: string; name: string }[]>([]);
  const [linkError, setLinkError] = useState("");
  // 링크 방식이면 form이 noValidate라 브라우저 필수 안내가 뜨지 않으므로 빈 제목은 직접 알린다.
  const [titleError, setTitleError] = useState("");
  const titleInputRef = useRef<HTMLInputElement>(null);
  const titleErrorId = useId();
  const visibleTitleError = title.trim() ? "" : titleError;
  const linkInputRef = useRef<HTMLInputElement>(null);
  const linkFieldId = useId();
  const [uploadError, setUploadError] = useState("");
  // 길이 때문에 비트레이트를 낮춰 변환했으면 그 값을 알린다(이 화면에서 올린 경우만).
  const [loweredBitrate, setLoweredBitrate] = useState<{ mediaObjectId: string; kbps: number } | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  // 본문 이미지가 올라가는 동안에는 제출하지 않는다. 편집기는 계속 쓸 수 있다.
  const [isEditorUploading, setIsEditorUploading] = useState(false);
  const push = useNotifyStudents();
  const [state, formAction, isPending] = useActionState<CreatePostState, FormData>(async (previous, data) => {
    try {
      const result = await createPost(previous, data);
      if (result.success) push.reset();
      return result;
    } catch {
      return { error: "저장 결과를 확인하지 못했습니다. 작성 내용은 유지됩니다. 다시 시도해 주세요." };
    }
  }, {});
  const formRef = useRef<HTMLFormElement>(null);
  const contentInputRef = useRef<HTMLInputElement>(null);
  const handledPostIdRef = useRef<string | null>(null);
  const router = useProgressRouter();
  const finishDraft = useTabLocation()?.finishDraft;
  // 등록에 성공하면 상세 화면으로 넘어갈 때까지 계속 막아 두 번 등록하지 않게 한다.
  const isRedirecting = Boolean(state.postId);
  const isFormBusy = isPending || isUploading || isRedirecting;
  // 등록에 성공한 뒤에는 이탈 막기를 풀어, 하드 이동(배포 버전 차이 등)에서 나가기 확인이 뜨거나 링크가 막히지 않게 한다.
  useCollabDraftBusy(isPending || isUploading || isEditorUploading, draft.setParkingBlocked);

  const isLinkMode = boardType === "FEEDBACK" && mixsetMediaMode === "link";
  const reupload = draft.needsReupload && !isLinkMode;
  const heldAudio = useRef("");
  const isSubmitBlocked = reupload || !canSubmit || isFormBusy || isEditorUploading || !operationId;
  const isSubmitDisabled =
    isSubmitBlocked ||
    !title.trim() ||
    isRichTextEmpty(contentHtml);
  // 작성본은 입력하는 대로 실시간 보관되므로 Cmd/Ctrl+S는 따로 할 일이 없다(브라우저 저장 창만 막는다).
  const handleSaveShortcut = useDocumentSaveShortcut({ disabled: !canSubmit, onSave: () => undefined });

  const [categoriesLoading, setCategoriesLoading] = useState(true);
  useEffect(() => {
    getCategories()
      .then(setCategories)
      .catch(() => undefined)
      .finally(() => setCategoriesLoading(false));
  }, []);

  useEffect(() => {
    if (!state.postId || handledPostIdRef.current === state.postId) return;
    handledPostIdRef.current = state.postId;
    // 링크로 게시했으면 보관만 하던 업로드 오디오는 게시물에 붙지 않았으므로 정리한다.
    if (heldAudio.current) {
      void abandonMediaUpload(heldAudio.current).catch((error: unknown) => {
        console.warn("게시 후 사용하지 않은 오디오 정리 실패", error instanceof Error ? error.name : "unknown");
      });
    }
    // 게시한 작성본은 모든 기기에서 비운다(제출 뒤 바뀐 입력이 있으면 남긴다).
    draft.clearSubmitted();
    const href = `/community/${encodeURIComponent(state.postId)}?returnTo=${encodeURIComponent(returnTo)}`;
    if (finishDraft) finishDraft(href, title.trim() || "게시물");
    else router.replace(href);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- 게시 성공(postId)에만 반응한다.
  }, [state.postId]);

  const hasOperationConflict = Boolean(
    state.operationConflict &&
    state.conflictedOperationId === operationId &&
    state.existingId,
  );

  const backLabel = returnTo.startsWith("/community") ? "커뮤니티 목록으로" : "이전 화면으로";
  const changeBoardType = (value: PostBoardType) => {
    if (value !== "FEEDBACK" && mediaObjectId) {
      void abandonMediaUpload(mediaObjectId).catch(() => undefined);
      setMediaUrl("");
      setMediaObjectId("");
    }
    if (value !== "FEEDBACK") {
      // 오디오와 같이 믹스셋 전용 링크도 다른 게시판으로 옮길 때 비운다(보이지 않는 값이 초안에 남지 않게).
      setMixsetMediaMode("audio");
      setMixsetLinkUrl("");
      setLinkError("");
    }
    if (value !== "ANNOUNCEMENT") draft.setField("audience", "ALL");
    setBoardType(value);
  };
  const changeMixsetMediaMode = (value: MixsetMediaMode) => {
    // 업로드한 파일과 입력한 링크는 그대로 두고, 게시할 때 고른 방식의 값만 보낸다.
    setLinkError("");
    setMixsetMediaMode(value);
  };
  const linkHintId = `${linkFieldId}-hint`;
  const linkHeldAudioId = `${linkFieldId}-held-audio`;
  const linkErrorId = `${linkFieldId}-error`;

  return (
    <ComposerLayout returnTo={returnTo} backLabel={backLabel} isFormBusy={isFormBusy}>
      <form
        ref={formRef}
        action={formAction}
        aria-busy={!draft.canEdit || isFormBusy}
        noValidate={isLinkMode || undefined}
        className="flex flex-col gap-5"
        onKeyDownCapture={handleSaveShortcut}
        onKeyDown={(event) => {
          // 빈 제목이면 제출 버튼이 disabled라 Enter가 아무 일도 하지 않는다. 버튼 제출과 같은 안내를 보인다.
          if (isFormBusy || isEditorUploading || title.trim() || !isImplicitSubmitEnter(event)) return;
          event.preventDefault();
          setTitleError(EMPTY_TITLE_ERROR);
          titleInputRef.current?.focus();
        }}
        onSubmit={(event) => {
          if (isSubmitBlocked) {
            event.preventDefault();
            return;
          }
          const latestContentHtml = draft.readHtml();
          if (!title.trim()) {
            event.preventDefault();
            setTitleError(EMPTY_TITLE_ERROR);
            titleInputRef.current?.focus();
            return;
          }
          if (isRichTextEmpty(latestContentHtml)) {
            event.preventDefault();
            return;
          }
          if (isLinkMode) {
            const normalizedLink = normalizeMixsetLinkUrl(mixsetLinkUrl);
            if (!normalizedLink.ok) {
              event.preventDefault();
              setLinkError(normalizedLink.error);
              linkInputRef.current?.focus();
              return;
            }
          }
          if (contentInputRef.current) contentInputRef.current.value = latestContentHtml;
          heldAudio.current = isLinkMode ? mediaObjectId : "";
          draft.markSubmitted(mediaObjectId);
        }}
      >
        <CollabNotices collab={draft.collab} />
        <input type="hidden" name={CREATION_OPERATION_FIELD} value={operationId} />
        <input type="hidden" name="returnTo" value="community-editor" />
        <input type="hidden" name="boardType" value={boardType} />
        <input type="hidden" name="category" value={category} />
        <input ref={contentInputRef} type="hidden" name="contentHtml" value={contentHtml} />
        {/* 링크 방식이면 업로드 오디오 칸을 보내지 않는다(서버는 둘을 함께 받지 않는다). */}
        {isLinkMode ? null : (
          <>
            <input type="hidden" name="mediaUrl" value={mediaUrl} />
            <input type="hidden" name="mediaObjectId" value={mediaObjectId} />
          </>
        )}
        {isPinned ? <input type="hidden" name="isPinned" value="true" /> : null}

        {reupload ? <p role="alert" className="text-ui text-destructive">이전 글을 올리는 동안 첨부한 파일입니다. 빼고 다시 올려 주세요.</p> : null}
        {state.error && (!state.operationConflict || hasOperationConflict) ? (
          <p role="alert" className="bg-destructive-muted p-3 text-ui text-destructive">
            {state.error}
          </p>
        ) : null}

        {hasOperationConflict && state.existingId ? (
          <CreationConflictActions
            existingHref={`/community/${state.existingId}?returnTo=${encodeURIComponent(returnTo)}`}
            existingLabel="기존 게시물 열기"
            separateLabel="별도 게시물로 저장"
            onSeparate={() => {
              if (mediaObjectId) {
                void abandonMediaUpload(mediaObjectId).catch(() => undefined);
              }
              setMediaUrl("");
              setMediaObjectId("");
              draft.rotateOperation();
            }}
            disabled={isFormBusy}
          />
        ) : null}

        <ChoiceGroup
          label="게시판 유형"
          variant="segment"
          options={BOARD_TYPES.filter(({ value }) => value !== "ANNOUNCEMENT" || isAdmin)}
          value={boardType}
          onChange={changeBoardType}
          disabled={!canSubmit || isFormBusy}
        />

        {boardType === "GENERAL" && categoriesLoading ? (
          <div role="status" aria-label="채널을 불러오는 중"><ChannelLoading /></div>
        ) : null}
        {boardType === "GENERAL" && categories.length > 0 ? (
          <ChoiceGroup
            label="채널"
            variant="chips"
            options={categories.map((item) => ({ value: item.slug, label: `# ${item.name}` }))}
            value={category}
            onChange={setCategory}
            disabled={!canSubmit || isFormBusy}
          />
        ) : null}

        {boardType === "ANNOUNCEMENT" ? (
          <label className="flex min-h-11 cursor-pointer items-center gap-2 self-start text-body text-foreground md:min-h-0 md:text-ui">
            <input
              type="checkbox"
              checked={isPinned}
              onChange={(event) => setIsPinned(event.target.checked)}
              className="size-4 rounded-sm border-faint accent-primary"
              disabled={!canSubmit || isFormBusy}
            />
            공지 상단 고정
          </label>
        ) : null}

        {boardType === "FEEDBACK" ? (
          <ChoiceGroup
            label="믹스셋 첨부 방식"
            variant="segment"
            options={MIXSET_MEDIA_MODES}
            value={mixsetMediaMode}
            onChange={changeMixsetMediaMode}
            disabled={!canSubmit || isFormBusy}
          />
        ) : null}

        {isLinkMode ? (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={linkFieldId} className="text-body font-medium text-secondary-foreground md:text-ui">
              믹스셋 링크 <span className="sr-only">필수</span>
            </label>
            <Input
              ref={linkInputRef}
              id={linkFieldId}
              name={MIXSET_LINK_FIELD}
              type="url"
              inputMode="url"
              autoComplete="off"
              required
              placeholder="YouTube 또는 SoundCloud 링크 붙여넣기"
              value={mixsetLinkUrl}
              onChange={(event) => {
                setMixsetLinkUrl(event.target.value);
                setLinkError("");
              }}
              onBlur={() => {
                // 입력 도중에는 막지 않고, 칸을 떠날 때 값이 있으면 형식을 알려 준다.
                if (!mixsetLinkUrl.trim()) return;
                const normalizedLink = normalizeMixsetLinkUrl(mixsetLinkUrl);
                setLinkError(normalizedLink.ok ? "" : normalizedLink.error);
              }}
              disabled={!draft.canEdit || isFormBusy}
              aria-invalid={linkError ? true : undefined}
              aria-describedby={[linkHintId, mediaUrl ? linkHeldAudioId : null, linkError ? linkErrorId : null].filter(Boolean).join(" ")}
              className="h-12 px-3.5 font-normal md:h-10 md:px-3"
            />
            <p id={linkHintId} className="text-xs text-muted-foreground">
              YouTube 영상·Shorts·라이브와 SoundCloud 트랙·세트 링크를 올릴 수 있습니다.
            </p>
            {mediaUrl ? (
              <p id={linkHeldAudioId} className="text-xs text-muted-foreground">
                업로드한 오디오 파일은 보관 중입니다. 링크로 게시하면 오디오 파일은 첨부되지 않습니다.
              </p>
            ) : null}
            {linkError ? (
              <p id={linkErrorId} role="alert" className="text-ui text-destructive">{linkError}</p>
            ) : null}
          </div>
        ) : null}

        {boardType === "FEEDBACK" && !isLinkMode ? (
          <ComposerAttachment audio>
            {mediaUrl ? (
              <div role="status" className="flex flex-wrap items-center gap-2">
                <span className="inline-flex h-11 items-center gap-1 rounded-touch bg-muted pl-3 text-ui md:h-8 md:rounded-md md:pl-2.5 md:pr-1 md:text-xs">
                  <Music2 className="size-3.5 shrink-0 text-secondary-foreground" strokeWidth={1.6} aria-hidden="true" />
                  <span className="ml-1 text-foreground">업로드 완료</span>
                  <button
                    type="button"
                    aria-label="오디오 파일 제거"
                    onClick={() => {
                      const abandonedId = mediaObjectId;
                      setMediaUrl("");
                      setMediaObjectId("");
                      if (abandonedId) {
                        void abandonMediaUpload(abandonedId).catch(() => undefined);
                      }
                    }}
                    disabled={isFormBusy}
                    className="flex size-11 shrink-0 items-center justify-center rounded-touch text-secondary-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 md:size-6 md:rounded-sm"
                  >
                    <X className="size-3.5 md:size-3" strokeWidth={1.8} aria-hidden="true" />
                  </button>
                </span>
                {loweredBitrate && loweredBitrate.mediaObjectId === mediaObjectId ? (
                  <span className="text-xs text-muted-foreground">
                    길이가 길어 95MB 안에 들도록 MP3 {loweredBitrate.kbps}kbps로 바꿔 올렸습니다.
                  </span>
                ) : null}
              </div>
            ) : (
              <FileUploader
                accept="audio/*,.wav,.wave,.aif,.aiff,.aifc,.flac,.mp3,.m4a,.ogg"
                purpose="COMMUNITY_POST_AUDIO"
                draftOperationId={operationId}
                label="오디오 파일 선택 (MP3, WAV, FLAC)"
                convertAudio
                onUploadComplete={(upload) => {
                  setMediaUrl(upload.deliveryUrl);
                  setMediaObjectId(upload.mediaObjectId);
                  setUploadError("");
                  const bitrate = upload.audio?.bitrateKbps;
                  setLoweredBitrate(bitrate && bitrate < MP3_DEFAULT_BITRATE_KBPS ? { mediaObjectId: upload.mediaObjectId, kbps: bitrate } : null);
                  if (upload.audio?.peaks) void onAudioPrepared(upload.audio.peaks, upload.mediaObjectId);
                  // 그대로 올린 MP3는 같은 파일로 파형을 만들어 저장한다(기다리지 않음, 첫 재생 때 다시 만들지 않게).
                  else if (upload.audio && !upload.audio.converted) void savePeaksForUploadedMp3(upload.audio.file, upload.mediaObjectId);
                }}
                onError={setUploadError}
                onUploadingChange={(uploading) => {
                  if (uploading) setUploadError("");
                  setIsUploading(uploading);
                }}
                disabled={!canSubmit || isFormBusy}
              />
            )}
            {uploadError ? <p role="alert" className="text-ui text-destructive">{uploadError}</p> : null}
          </ComposerAttachment>
        ) : null}

        <div className="flex flex-col gap-1.5">
          <label className={TITLE_LABEL_CLASS} htmlFor={titleInputId}>
            <span>
              제목 <span className="sr-only">필수</span>
            </span>
            <Input
              ref={titleInputRef}
              id={titleInputId}
              name="title"
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                setTitleError("");
              }}
              placeholder="게시물 제목"
              required
              disabled={!draft.canEdit || isFormBusy}
              aria-invalid={visibleTitleError ? true : undefined}
              aria-describedby={visibleTitleError ? titleErrorId : undefined}
              className={TITLE_FIELD_CLASS}
            />
          </label>
          {visibleTitleError ? <p id={titleErrorId} role="alert" className="text-ui text-destructive">{visibleTitleError}</p> : null}
        </div>

        <ComposerBody>
          {!isCollabEditorPending(draft.collab) && draft.collaboration ? (
            <MentionAudience.Provider value={isAdmin && boardType === "ANNOUNCEMENT" ? audience : "ALL"}>
              <FullEditor
                collaboration={draft.collaboration}
                allowImageUpload={canSubmit}
                onUploadingChange={setIsEditorUploading}
                placeholder="게시물 내용을 작성하세요…"
                disabled={!draft.canEdit || isFormBusy}
                minHeight={POST_HEIGHT}
                pendingView={<ComposerPendingEditor />}
                ariaLabel="커뮤니티 게시물 내용"
                toolbar="none"
                footer={<CollabDraftStatus draft={draft} />}
              />
            </MentionAudience.Provider>
          ) : (
            <ComposerPendingEditor><CollabEditorPending collab={draft.collab} variant="bare" /></ComposerPendingEditor>
          )}
        </ComposerBody>

        {isAdmin && boardType === "ANNOUNCEMENT" ? (
          <>
            <input type="hidden" name="audience" value={audience} />
            <AudienceChoice value={audience} onChange={(value) => draft.setField("audience", value)} disabled={!draft.canEdit || isFormBusy} />
          </>
        ) : null}

        {/* 좁은 화면은 아래 고정 막대의 48px 주 버튼, 넓은 화면은 오른쪽 정렬 취소·게시 */}
        <ComposerActions
          returnTo={returnTo}
          isFormBusy={isFormBusy}
          disabled={isSubmitDisabled}
          pending={isPending || isRedirecting}
          option={isAdmin ? <NotifyStudentsOption label="알림 보내기" choice={push} disabled={isFormBusy} /> : null}
          hint={isSubmitBlocked ? undefined : missingFieldsHint(title, isRichTextEmpty(contentHtml), "게시")}
        >
          {isUploading || isEditorUploading ? "업로드 완료 대기…" : isPending || isRedirecting ? "게시 중…" : "게시하기"}
        </ComposerActions>
      </form>
    </ComposerLayout>
  );
}
