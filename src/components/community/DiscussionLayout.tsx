import type { ReactNode, Ref } from "react";
import { CopyLinkButton } from "@/components/ui/CopyLinkButton";
import type { QnaStatus } from "@/db/schema";
import { QNA_STATUS_LABELS } from "@/lib/qna-status";
import { BackLink, PageFrame, PageHeader } from "@/components/ui/page-frame";
import { buttonClassName } from "@/components/ui/button";
import { SkeletonCircle, SkeletonLines, SkeletonText } from "@/components/ui/skeleton";
import { PendingReply } from "@/components/qna/ReplyLayout";
import { cn } from "@/lib/utils";

export function DiscussionFrame({ question, children }: { question?: boolean; children: ReactNode }) {
  return (
    <PageFrame
      width="doc"
      back
      // 좁은 화면은 아래에 붙는 입력란이 화면 끝에 닿도록 본문 높이를 채운다.
      className={cn("flex min-h-[calc(100dvh-var(--app-topbar-height))] flex-col md:block md:min-h-0", !question && "max-md:pb-0")}
      columnClassName="flex-1 md:block"
    >
      {children}
    </PageFrame>
  );
}

export const THREAD_BODY = "flex flex-1 flex-col gap-5 md:gap-7";
export const POST_BODY = "flex flex-1 flex-col gap-5 md:gap-7";
export const POST_ACTION_LABEL = { edit: "수정", history: "이력" } as const;

/** 권한에 따라 달라지는 버튼은 내용을 보이지 않고 실제 글꼴로 폭만 잡는다. */
function PendingAction({ label }: { label?: string }) {
  return (
    <span className={buttonClassName({ variant: "ghost", size: label ? "default" : "icon" })}>
      {label ? (
        <span className="relative inline-flex items-center">
          <span className="invisible">{label}</span>
          <SkeletonText className="absolute w-full" />
        </span>
      ) : <SkeletonCircle className="size-4" />}
    </span>
  );
}

/** 상세 머리: 돌아가기·제목·메타와 오른쪽 조작. 좁은 화면의 조작은 위쪽 막대 … 메뉴와 메타 줄이 맡는다. */
export function DiscussionHead({ back, titleRef, title, children, actions, leadingKey = false }: {
  back: ReactNode;
  titleRef?: Ref<HTMLHeadingElement>;
  title: ReactNode;
  children: ReactNode;
  actions: ReactNode;
  /** 조작 줄의 첫 버튼이 면 있는 키면 true. 면 없는 버튼이면 안쪽 여백만큼 당겨, 줄이 제목 아래로 내려와도 글자가 제목 왼쪽 선에 맞는다. */
  leadingKey?: boolean;
}) {
  return (
    <PageHeader
      titleOnMobile
      back={back}
      title={title}
      titleRef={titleRef}
      className={cn("max-md:[&>div>div]:w-full max-md:[&>div>div+div]:hidden", !leadingKey && "md:[&>div>div+div]:-ml-2.5")}
      description={<div className="flex flex-col gap-1.5 text-ui text-muted-foreground">{children}</div>}
      actions={actions}
    />
  );
}

/** 메타 줄: 좁은 화면은 오른쪽 끝에 링크 복사를 함께 둔다. 누르는 곳(44px)이 줄 높이를 벌리지 않게 위아래로 겹친다. */
export function DiscussionMeta({ children, copy }: { children: ReactNode; copy?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">{children}</div>
      {copy ? <div className="-my-2 -mr-2.5 shrink-0 md:hidden">{copy}</div> : null}
    </div>
  );
}

const STATUS_OPTIONS: readonly QnaStatus[] = ["OPEN", "ANSWERED", "CLOSED"];

export function ThreadStatusActions({ currentStatus, onChange, disabled, isPending }: {
  currentStatus?: QnaStatus;
  onChange?: (status: QnaStatus) => void;
  disabled?: boolean;
  isPending?: boolean;
}) {
  return (
    <div role="group" aria-label="스레드 상태 변경" className="flex flex-wrap items-center gap-3">
      <span aria-hidden="true" className="text-ui text-secondary-foreground">상태 변경</span>
      <div className="inline-flex h-12 items-center gap-0.5 rounded-md bg-muted p-0.5 md:fine-hover:h-8">
        {STATUS_OPTIONS.map((option) => {
          const isCurrent = currentStatus === option;
          return (
            <button
              key={option}
              onClick={() => onChange?.(option)}
              type="button"
              disabled={disabled || isCurrent || isPending}
              aria-pressed={isCurrent}
              className={cn(
                "h-11 rounded-sm px-3 text-ui transition-colors touch:min-w-11 md:fine-hover:h-7 duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none disabled:cursor-default",
                isCurrent
                  ? "bg-foreground font-medium text-background"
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
  );
}

export function DiscussionLoading({ question, admin, fromWork }: { question: boolean; admin: boolean; fromWork: boolean }) {
  const copy = <CopyLinkButton inactive />;
  return (
    <DiscussionFrame question={question}>
      <div className={question ? THREAD_BODY : POST_BODY}>
        <DiscussionHead
          back={<BackLink>{question ? (fromWork ? "업무함" : "1:1 질문") : "커뮤니티"}</BackLink>}
          title={<SkeletonText className={question ? "w-60" : "w-72"} />}
          actions={(
            <>
              {copy}
              {question ? (
                <span className={buttonClassName({ variant: "ghost" })}>변경 이력</span>
              ) : (
                <>
                  <PendingAction label={POST_ACTION_LABEL.edit} />
                  <PendingAction label={POST_ACTION_LABEL.history} />
                </>
              )}
              <PendingAction />
            </>
          )}
        >
          <DiscussionMeta copy={copy}>
            <p className={cn(admin && !question && "min-h-6")}><SkeletonText className="w-48" /></p>
          </DiscussionMeta>
        </DiscussionHead>
        {question ? (
          <>
            {admin ? <ThreadStatusActions /> : null}
            <ol className="rows-alt flex flex-col">
              <PendingReply own={!admin} />
              <PendingReply own={admin} />
            </ol>
          </>
        ) : (
          <>
            <div className="rich-text flex flex-col pb-5 text-base leading-7 md:pb-8">
              <span><SkeletonText className="w-3/4" /></span>
              <span><SkeletonText className="w-1/2" /></span>
            </div>
            <section className="flex flex-col">
              <h2 className="band text-ui font-semibold tracking-[0.02em] text-foreground">댓글 <SkeletonText className="w-4" /></h2>
              <SkeletonLines />
            </section>
          </>
        )}
      </div>
    </DiscussionFrame>
  );
}
