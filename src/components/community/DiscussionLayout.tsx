import type { ReactNode, Ref } from "react";
import { CopyLinkButton } from "@/components/ui/CopyLinkButton";
import type { QnaStatus } from "@/db/schema";
import { QNA_STATUS_LABELS } from "@/lib/qna-status";
import { buttonClassName } from "@/components/ui/button";
import { SkeletonCircle, SkeletonLines, SkeletonText } from "@/components/ui/skeleton";
import { PendingReply } from "@/components/qna/ReplyLayout";
import { cn } from "@/lib/utils";

export function DiscussionFrame({ question, children }: { question?: boolean; children: ReactNode }) {
  return (
    <div className={cn("flex min-h-[calc(100dvh-var(--app-topbar-height))] flex-col md:block md:min-h-0 px-5 pt-5 md:px-[clamp(20px,4.5vw,64px)] md:pb-20 md:pt-10", question && "pb-8")}>
      <div className="flex max-w-[760px] flex-1 flex-col md:block md:mx-auto">
        {children}
      </div>
    </div>
  );
}

export const THREAD_BODY = "flex flex-1 flex-col gap-4 md:gap-7";
export const POST_BODY = "flex flex-1 flex-col gap-4 md:gap-6";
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

export function DiscussionHead({ question, titleRef, title, children, actions }: {
  question?: boolean;
  titleRef?: Ref<HTMLHeadingElement>;
  title: ReactNode;
  children: ReactNode;
  actions: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className={cn("flex min-w-0 flex-col gap-1.5", !question && "md:gap-2")}>
        <h1
          ref={titleRef}
          tabIndex={question ? -1 : undefined}
          className={cn("break-words text-xl font-semibold tracking-title md:tracking-display", question ? "focus:outline-none md:text-2xl" : "md:text-display")}
        >
          {title}
        </h1>
        {children}
      </div>
      <div className={cn("hidden shrink-0 items-center gap-1 md:flex", question && "touch:gap-2")}>{actions}</div>
    </header>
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
  );
}

export function DiscussionLoading({ question, admin, fromWork }: { question: boolean; admin: boolean; fromWork: boolean }) {
  const copy = <CopyLinkButton inactive />;
  return (
    <DiscussionFrame question={question}>
      <div className={question ? THREAD_BODY : POST_BODY}>
        <nav aria-label="위치" className="hidden items-center gap-1.5 text-ui md:flex">
          {question && fromWork ? <span className="inline-flex h-8 items-center">업무함으로</span> : (
            <><span className="inline-flex items-center touch:min-h-11">{question ? "Q&A" : "커뮤니티"}</span> / <SkeletonText /></>
          )}
        </nav>
        <DiscussionHead
          question={question}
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
          <p className={cn("text-ui", admin && !question && "min-h-6")}><SkeletonText className="w-48" /></p>
          {!question ? <div className="-ml-2.5 self-start md:hidden">{copy}</div> : null}
        </DiscussionHead>
        {question ? (
          <>
            <div className="flex w-full justify-end md:hidden">{copy}</div>
            {admin ? <ThreadStatusActions /> : null}
            <ol className="flex flex-col border-t border-border">
              <PendingReply own={!admin} />
              <PendingReply own={admin} />
            </ol>
          </>
        ) : (
          <>
            <div className="rich-text flex flex-col border-b border-border pb-5 text-base leading-7 md:pb-8">
              <span><SkeletonText className="w-3/4" /></span>
              <span><SkeletonText className="w-1/2" /></span>
            </div>
            <section className="flex flex-col">
              <h2 className="mb-1 text-ui font-semibold text-secondary-foreground">댓글 <SkeletonText className="w-4" /></h2>
              <SkeletonLines />
            </section>
          </>
        )}
      </div>
    </DiscussionFrame>
  );
}
