"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { usePhoneViewport } from "@/lib/hooks/usePhoneViewport";
import { keyboardInsetPx } from "@/components/editor/keyboard-inset";
import Link from "@/components/ui/app-link";
import { BasicTools, BOXED_EDITOR_CLASS, BOXED_EDITOR_FOOTER_CLASS, toolbarClass } from "@/components/editor/BoxedEditorLayout";
import { UploadTrigger } from "@/components/upload/UploadTrigger";
import { MobileTopBar } from "@/components/app-shell/AppSidebar";
import { Button, buttonClassName } from "@/components/ui/button";
import { ChoiceGroup, type ChoiceOption } from "@/components/ui/choice-group";
import { Input } from "@/components/ui/input";
import { BackLink, PageFrame, PageHeader } from "@/components/ui/page-frame";
import { SkeletonBlock, SkeletonText } from "@/components/ui/skeleton";
import { resolveCommunityBoardType, type CommunityBoardType as PostBoardType } from "@/lib/community-location";
import { cn } from "@/lib/utils";

export const BOARD_TYPES: readonly ChoiceOption<PostBoardType>[] = [
  { value: "GENERAL", label: "자유" },
  { value: "FEEDBACK", label: "믹스셋" },
  { value: "ANNOUNCEMENT", label: "공지" },
];

export type MixsetMediaMode = "audio" | "link";

export const MIXSET_MEDIA_MODES: readonly ChoiceOption<MixsetMediaMode>[] = [
  { value: "audio", label: "오디오 파일" },
  { value: "link", label: "링크 (YouTube·SoundCloud)" },
];

export const TITLE_FIELD_CLASS = "h-12 px-3.5 font-normal md:h-10 md:px-3 md:text-md";
export const TITLE_LABEL_CLASS = "flex flex-col gap-1.5 text-body font-medium text-secondary-foreground md:text-ui";

export function ComposerLayout({ question = false, returnTo, backLabel, isFormBusy, children }: {
  question?: boolean;
  returnTo?: string;
  backLabel?: string;
  isFormBusy?: boolean;
  children: ReactNode;
}) {
  const title = question ? "새 질문 작성" : "새 게시물";
  return (
    <PageFrame width="doc" back className="max-md:pb-0">
      {returnTo && backLabel ? <MobileTopBar title={title} back={{ href: returnTo, label: backLabel }} /> : null}
        <PageHeader
          title={title}
          back={(
            <BackLink href={returnTo} busy={isFormBusy}>
              {returnTo && !returnTo.startsWith(question ? "/dashboard/qna" : "/community") ? "이전 화면" : question ? "1:1 질문" : "커뮤니티"}
            </BackLink>
          )}
        />

        {children}
    </PageFrame>
  );
}

/** 등록 버튼이 꺼진 까닭. 빠진 칸이 없으면 아무 말도 하지 않는다. */
export function missingFieldsHint(title: string, contentEmpty: boolean, action: "등록" | "게시"): string | undefined {
  const missing = !title.trim() ? (contentEmpty ? "제목과 내용을" : "제목을") : contentEmpty ? "내용을" : null;
  return missing ? `${missing} 적으면 ${action}할 수 있습니다.` : undefined;
}

export function ComposerActions({ returnTo, isFormBusy, disabled, pending, hint, option, children }: {
  returnTo?: string;
  isFormBusy?: boolean;
  disabled: boolean;
  pending?: boolean;
  hint?: string;
  option?: ReactNode;
  children: ReactNode;
}) {
  const mobile = usePhoneViewport();
  const actions = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bar = actions.current;
    const form = bar?.closest("form");
    const viewport = window.visualViewport;
    if (!mobile || !form || !bar || !viewport) return;
    let frame = 0;
    const reveal = () => {
      const field = document.activeElement;
      const editing = field instanceof HTMLElement && form.contains(field) && field.matches("input, textarea, [contenteditable=true]");
      const inset = editing ? keyboardInsetPx(window.innerHeight, viewport) : 0;
      // 키보드가 떠 있을 때 등록 줄은 문서 끝으로 돌아가고 마지막 줄까지 스크롤할 여백을 둔다.
      bar.toggleAttribute("data-keyboard", inset > 0);
      bar.style.marginBottom = inset ? `${inset}px` : "";
      if (!inset || !editing) return;
      const selection = window.getSelection();
      const range = selection?.rangeCount && field.contains(selection.focusNode) ? selection.getRangeAt(0) : null;
      const rect = range?.getClientRects()[0] ?? field.getBoundingClientRect();
      const bottom = viewport.offsetTop + viewport.height - 12;
      if (rect.bottom > bottom) window.scrollBy(0, rect.bottom - bottom);
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(reveal);
    };
    viewport.addEventListener("resize", schedule);
    viewport.addEventListener("scroll", schedule);
    form.addEventListener("focusin", schedule);
    form.addEventListener("focusout", schedule);
    document.addEventListener("selectionchange", schedule);
    return () => {
      cancelAnimationFrame(frame);
      bar.removeAttribute("data-keyboard");
      bar.style.marginBottom = "";
      viewport.removeEventListener("resize", schedule);
      viewport.removeEventListener("scroll", schedule);
      form.removeEventListener("focusin", schedule);
      form.removeEventListener("focusout", schedule);
      document.removeEventListener("selectionchange", schedule);
    };
  }, [mobile]);
  return (
    <>
      {mobile ? option : null}
      <div ref={actions} className="sticky bottom-0 max-sm:flex max-sm:items-center max-sm:justify-end max-sm:gap-2 max-sm:pt-1.5 max-sm:pb-[max(0.375rem,env(safe-area-inset-bottom))] max-sm:data-keyboard:static -mx-5 bg-panel px-5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 md:static md:mx-0 md:flex md:flex-wrap md:justify-end md:gap-2 md:bg-transparent md:px-0 md:pb-0 md:pt-2">
        {hint ? <p className="mb-2 text-ui text-muted-foreground max-sm:mb-0 max-sm:flex-1 max-sm:text-xs md:mb-0 md:mr-auto md:self-center">{hint}</p> : null}
        {mobile ? null : option}
        <Link
          href={returnTo ?? "/dashboard"}
          prefetch={returnTo ? undefined : false}
          aria-disabled={isFormBusy}
          tabIndex={isFormBusy ? -1 : undefined}
          className={cn(buttonClassName({ variant: "outline", className: "hidden h-9 md:inline-flex" }), isFormBusy && "pointer-events-none opacity-50")}
          onClick={(event) => {
            if (isFormBusy) event.preventDefault();
          }}
        >
          취소
        </Link>
        <Button
          type="submit"
          size="touch"
          disabled={disabled}
          pending={pending}
          className={cn("w-full max-sm:h-11 md:h-9 md:w-auto md:rounded-md md:px-4 md:text-ui", hint && "max-sm:w-auto max-sm:shrink-0 max-sm:px-3")}
        >
          {children}
        </Button>
      </div>
    </>
  );
}

/** 1차 조회와 작성본 연결 사이에도 채널 선택 줄 한 칸을 남긴다. */
export function ChannelLoading() {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <span className="text-body font-medium text-secondary-foreground md:text-ui">채널</span>
      <div className="flex h-11 items-center gap-2 md:fine-hover:h-[30px]">
        <SkeletonBlock className="h-full w-20" />
        <SkeletonBlock className="h-full w-16" />
      </div>
    </div>
  );
}

export function ComposerBody({ question, children }: { question?: boolean; children?: ReactNode }) {
  return (
    <div className={cn("flex flex-col gap-1.5", question && "[--qna-body-min-h:15.25rem] md:[--qna-body-min-h:14.25rem]")}>
      <span className="text-body font-medium text-secondary-foreground md:text-ui">
        내용 <span className="sr-only">필수</span>
      </span>
      {children ?? <ComposerPendingEditor question={question} />}
    </div>
  );
}

export const QUESTION_HEIGHT = "var(--qna-body-min-h)";
export const POST_HEIGHT = "15rem";

/** 데이터·편집기 코드·공동 편집 연결을 차례로 기다려도 등록 버튼이 올라오지 않게 한다. */
export function ComposerPendingEditor({ question, children }: { question?: boolean; children?: ReactNode }) {
  return (
    <div className={BOXED_EDITOR_CLASS}>
      {question ? (
        <fieldset disabled aria-hidden="true" className={toolbarClass(true)}>
          <BasicTools compact />
        </fieldset>
      ) : null}
      <div style={{ minHeight: question ? QUESTION_HEIGHT : POST_HEIGHT }}>
        {children ?? (
          <div className="flex flex-col gap-4 px-3.5 py-3 md:px-4 md:py-3.5">
            <SkeletonText className="w-3/4" />
            <SkeletonText className="w-1/2" />
          </div>
        )}
      </div>
      <div className={BOXED_EDITOR_FOOTER_CLASS}>
        <span className="flex min-h-7 items-center"><SkeletonText className="w-24" /></span>
        <SkeletonText className="w-16" />
      </div>
    </div>
  );
}

export function ComposerAttachment({ audio, children }: { audio?: boolean; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-body font-medium text-secondary-foreground md:text-ui">
        {audio ? <>오디오 파일 <span className="font-normal text-muted-foreground">(선택)</span></> : "첨부 파일"}
      </span>
      {children ?? (
        <div className="flex flex-col items-start gap-2">
          <UploadTrigger inline={!audio}>{audio ? "오디오 파일 선택 (MP3, WAV, FLAC)" : "파일 첨부"}</UploadTrigger>
        </div>
      )}
    </div>
  );
}

export function ComposerLoading({ question, admin, search }: { question: boolean; admin: boolean; search: URLSearchParams }) {
  const requested = resolveCommunityBoardType(search.get("boardType"));
  const board = !admin && requested === "ANNOUNCEMENT" ? "GENERAL" : requested;
  return (
    <ComposerLayout question={question}>
      <div className="flex flex-col gap-5">
        {!question ? (
          <>
            <ChoiceGroup label="게시판 유형" variant="segment" options={BOARD_TYPES.filter(({ value }) => value !== "ANNOUNCEMENT" || admin)} value={board} onChange={() => {}} />
            {board === "GENERAL" ? <ChannelLoading /> : board === "ANNOUNCEMENT" ? (
              <label className="flex min-h-11 items-center gap-2 text-body md:min-h-0 md:text-ui">
                <input type="checkbox" readOnly className="size-4" />공지 상단 고정
              </label>
            ) : (
              <>
                <ChoiceGroup label="믹스셋 첨부 방식" variant="segment" options={MIXSET_MEDIA_MODES} value="audio" onChange={() => {}} />
                <ComposerAttachment audio />
              </>
            )}
          </>
        ) : null}
        <label className={TITLE_LABEL_CLASS}>
          <span>제목</span>
          <Input name="title" readOnly placeholder={question ? "질문 제목을 입력하세요" : "게시물 제목"} className={TITLE_FIELD_CLASS} />
        </label>
        <ComposerBody question={question} />
        {question ? <ComposerAttachment /> : null}
        <ComposerActions disabled>{question ? "질문 등록" : "게시하기"}</ComposerActions>
      </div>
    </ComposerLayout>
  );
}
