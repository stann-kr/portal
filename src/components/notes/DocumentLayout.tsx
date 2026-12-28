import Link from "@/components/ui/app-link";
import type { ReactNode, Ref } from "react";
import { CalendarDays, ChevronLeft, Clock3, Trash2, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { NoteDocumentBody, NoteProperties, NoteProperty } from "./NoteDocumentChrome";

/** 계정과 문서 확인을 마친 뒤에만 실제 수업 도구와 녹음·편집 상태를 연결한다. */
export function LessonColumns({
  children,
  contentRef,
  tools,
  liveBarVisible = Boolean(tools),
  contentInert = false,
}: {
  children: ReactNode;
  contentRef?: Ref<HTMLDivElement>;
  tools?: ReactNode;
  liveBarVisible?: boolean;
  contentInert?: boolean;
}) {
  return (
    <div className="xl:flex xl:items-start">
      <div
        ref={contentRef}
        inert={contentInert || undefined}
        className={cn("min-w-0 xl:flex-1", liveBarVisible && "max-xl:pb-[var(--lesson-live-height)]")}
      >
        {children}
      </div>
      {tools}
    </div>
  );
}

export const LESSON_PANEL_WIDTH = "xl:w-[340px] xl:shrink-0";

export function NewNoteStrip({ returnTo, busy, status, spaceLabel, tools, trashHref }: {
  returnTo?: string;
  busy?: boolean;
  status: ReactNode;
  spaceLabel?: ReactNode;
  tools?: ReactNode;
  trashHref?: string;
}) {
  return (
    <div data-note-strip="" className="flex h-11 items-center justify-between gap-3 bg-panel px-5 md:sticky md:top-0 md:z-20 md:h-[52px] md:px-6">
      <Link
        href={returnTo ?? "/dashboard"}
        prefetch={returnTo ? undefined : false}
        aria-disabled={busy}
        tabIndex={busy ? -1 : undefined}
        className={cn(
          "-ml-1 hidden h-8 shrink-0 items-center touch:min-h-11 gap-1.5 rounded-md pl-1 pr-2 text-ui text-secondary-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:inline-flex",
          busy && "pointer-events-none opacity-50",
        )}
        onClick={(event) => {
          if (busy) event.preventDefault();
        }}
      >
        <ChevronLeft className="size-4" strokeWidth={1.8} aria-hidden="true" />
        돌아가기
      </Link>
      <div data-note-strip-actions="" className="flex min-w-0 flex-1 items-center justify-between gap-3 md:flex-none md:justify-end">
        {status}
        <div className="flex shrink-0 items-center gap-3">
          {spaceLabel ? <p className="hidden text-xs text-muted-foreground md:block">{spaceLabel}</p> : null}
          <span className="hidden md:inline-flex">{tools}</span>
          <Link
            href={trashHref ?? "/dashboard"}
            prefetch={trashHref ? undefined : false}
            aria-label="휴지통"
            className="-mr-2 inline-flex size-11 items-center justify-center gap-1.5 rounded-touch text-ui text-secondary-foreground transition-colors hover:bg-plate-key hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:mr-0 md:fine-hover:h-8 md:w-auto md:rounded-md md:px-2.5"
          >
            <Trash2 className="size-[18px] md:size-3.5" strokeWidth={1.6} aria-hidden="true" />
            <span className="hidden md:inline">휴지통</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

export function NoteFields({ heading, title, date, dateInputId, author, updated, extra, children }: {
  heading?: ReactNode;
  title: ReactNode;
  date: ReactNode;
  dateInputId?: string;
  author?: ReactNode;
  updated?: ReactNode;
  extra?: ReactNode;
  children: ReactNode;
}) {
  return (
    <NoteDocumentBody>
      {heading}
      {title}
      <NoteProperties>
        <NoteProperty icon={CalendarDays} label="날짜" htmlFor={dateInputId} tall>{date}</NoteProperty>
        {author ? <NoteProperty icon={UserRound} label="작성자">{author}</NoteProperty> : null}
        {updated ? <NoteProperty icon={Clock3} label="수정">{updated}</NoteProperty> : null}
        {extra}
      </NoteProperties>
      {children}
    </NoteDocumentBody>
  );
}

export function GuideEditNotice() {
  return (
    <p className="text-ui text-muted-foreground">
      모든 학생이 같은 내용을 봅니다. 문단을 지워도 그 문단에 남은 질문은 &lsquo;위치가 바뀐 질문&rsquo;으로 남습니다.
    </p>
  );
}
