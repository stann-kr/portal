"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { BasicTools, BOXED_EDITOR_CLASS, BOXED_EDITOR_FOOTER_CLASS, toolbarClass } from "@/components/editor/BoxedEditorLayout";
import { UploadTrigger } from "@/components/upload/UploadTrigger";
import { MobileTopBar } from "@/components/app-shell/AppSidebar";
import { Button, buttonClassName } from "@/components/ui/button";
import { ChoiceGroup, type ChoiceOption } from "@/components/ui/choice-group";
import { Input } from "@/components/ui/input";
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
    <div className="px-5 pt-5 md:px-[clamp(20px,4.5vw,64px)] md:pb-20 md:pt-10">
      {returnTo && backLabel ? <MobileTopBar title={title} back={{ href: returnTo, label: backLabel }} /> : null}
      <div className="flex max-w-[760px] flex-col gap-5 md:gap-7 md:mx-auto">
        <nav aria-label="위치" className="hidden items-center gap-1.5 text-ui md:flex">
          <Link
            href={returnTo ?? "/dashboard"}
            prefetch={returnTo ? undefined : false}
            aria-disabled={isFormBusy}
            tabIndex={isFormBusy ? -1 : undefined}
            className={cn(
              !question && "inline-flex items-center touch:min-h-11 touch:min-w-11",
              "text-secondary-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              isFormBusy && "pointer-events-none opacity-50",
            )}
            onClick={(event) => {
              if (isFormBusy) event.preventDefault();
            }}
          >
            {question ? "Q&A" : "커뮤니티"}
          </Link>
          <span aria-hidden="true" className="text-faint">/</span>
          <span aria-current="page" className="text-foreground">{question ? "새 질문" : "새 게시물"}</span>
        </nav>
        <h1 className="sr-only md:not-sr-only md:text-display md:font-semibold md:tracking-display">{title}</h1>

        {children}
      </div>
    </div>
  );
}

export function ComposerActions({ returnTo, isFormBusy, disabled, pending, children }: {
  returnTo?: string;
  isFormBusy?: boolean;
  disabled: boolean;
  pending?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="sticky bottom-0 -mx-5 border-t border-border bg-background px-5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 md:static md:mx-0 md:flex md:justify-end md:gap-2 md:border-muted md:px-0 md:pb-0 md:pt-2">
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
        className="w-full md:h-9 md:w-auto md:rounded-md md:px-4 md:text-ui"
      >
        {children}
      </Button>
    </div>
  );
}

/** 1차 조회와 작성본 연결 사이에도 채널 선택 줄 한 칸을 남긴다. */
export function ChannelLoading() {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <span className="text-body font-medium text-secondary-foreground md:text-ui">채널</span>
      <div className="flex h-11 items-center gap-2 md:fine-hover:h-[30px]">
        <SkeletonBlock className="h-full w-20 rounded-full" />
        <SkeletonBlock className="h-full w-16 rounded-full" />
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
      <div className={question ? "flex flex-col gap-[18px] md:gap-5" : "flex flex-col gap-5"}>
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
