/**
 * 변경 이력·휴지통 화면의 공통 틀(NoteHistory·NotesTrash 보드). 노트·Q&A·게시물이 같은 모양을 쓴다.
 * hook과 셸 의존 없이 표시만 하므로 server page에서 바로 렌더한다.
 */
import { LayoutLink } from "@/components/ui/layout-link";
import { GuideTrashButtons } from "@/components/guide/GuideTrashButtons";
import { SkeletonText } from "@/components/ui/skeleton";
import { MobileTopBar } from "@/components/app-shell/AppSidebar";
import type { ReactNode } from "react";
import { ChevronDown, ChevronLeft, Trash2, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const RECORD_PAGES = {
  "post-history": { width: "history", title: "변경 이력", back: "게시물로 돌아가기", description: "과거 버전을 복원해도 기존 기록은 유지되고 새 현재 버전이 추가됩니다." },
  "qna-history": { width: "history", title: "변경 이력", back: "질문으로 돌아가기", description: "질문 생성, 답변 추가, 상태 변경과 휴지통 작업을 발생 순서대로 보존합니다. 고친 글은 처음 올린 글과 고친 본문을 모두 남깁니다." },
  "note-history": { width: "history", title: "변경 이력", back: "노트로 돌아가기", description: "과거 버전을 복원하면 기존 기록을 덮어쓰지 않고 새 현재 버전이 추가됩니다." },
  "guide-history": { width: "history", title: "변경 이력", back: "페이지로 돌아가기", description: "고치기 전 판을 10분에 한 번 남깁니다. 이전 판으로 되돌려도 지금 판은 이력에 남습니다." },
  "post-trash": { width: "trash", title: "게시물 휴지통", back: "커뮤니티로 돌아가기", description: "삭제한 게시물과 댓글은 30일 동안 보존되며, 만료 뒤에는 Stann만 영구 삭제할 수 있습니다." },
  "qna-trash": { width: "trash", title: "1:1 질문 휴지통", back: "1:1 질문 목록으로 돌아가기", description: "삭제한 스레드와 답변은 30일 동안 보존되며, 만료 뒤에는 Stann만 영구 삭제할 수 있습니다." },
  "guide-trash": { width: "trash", title: "가이드 휴지통", back: "가이드로 돌아가기", description: "삭제한 가이드 페이지는 되살릴 때까지 학생에게 보이지 않습니다. 되살리면 질문 위치와 학생 열람 설정이 다시 이어집니다." },
  "note-trash": { width: "trash", title: "노트 휴지통", back: "이전 작업으로 돌아가기", description: "삭제한 노트는 30일 동안 보존되며, 만료 뒤에는 Stann만 영구 삭제할 수 있습니다." },
  drafts: { width: "trash", title: "이전 초안 보관함", back: "홈으로 돌아가기", description: null },
} as const;

export type RecordKind = keyof typeof RECORD_PAGES;

export function DraftIntroduction() {
  return (
    <p className="text-body text-secondary-foreground">
      문서 편집이 실시간 공동 편집으로 바뀌어 예전 초안은 더 이상 편집 화면에 자동으로 뜨지 않습니다. 필요한 내용은 복사해 문서에 붙여 넣으세요.{" "}
      지금 작성 중인 댓글·제출은 계정 메뉴의 ‘초안’에서 확인하세요.
    </p>
  );
}

export const DRAFT_HEADINGS = { local: "이 기기에 남은 초안", server: "계정에 남은 초안" } as const;

export function DraftSection({ heading, children }: { heading: string; children?: ReactNode }) {
  return (
    <section className="flex flex-col gap-3" aria-label={heading}>
      <h2 className="band text-ui font-semibold tracking-[0.02em] text-foreground">{heading}</h2>
      {children ?? <DraftMessage><SkeletonText /></DraftMessage>}
    </section>
  );
}

export function DraftMessage({ children }: { children: ReactNode }) {
  return <p className="px-3.5 text-ui text-secondary-foreground">{children}</p>;
}

/** 이력 행 오른쪽 위 칸(복원 버튼·상태). 복원 버튼은 확인 영역이 행 전체 폭에 열리도록 이 칸에 직접 놓인다. */
export const RECORD_ACTION_CELL = "col-start-2 row-start-1 justify-self-end";
/** 이력 행의 전체 폭 칸(복원 확인·오류·저장된 내용). */
export const RECORD_FULL_ROW = "col-span-2";
/** 이력 복원 확인(NoteHistory 보드): 옅은 사이드바 면 r8. 넓은 화면은 문구 왼쪽·버튼 오른쪽 한 줄, 좁은 화면은 ConfirmPanel대로 버튼이 줄을 채운다. */
export const RESTORE_CONFIRM_CLASS =
  "space-y-0 border-0 bg-muted px-3.5 py-3 md:flex-wrap md:items-center md:justify-between md:gap-2.5 [&>p]:text-ui";

/**
 * 돌아가기·제목·설명과 목록. 돌아가기 링크도 머리말(`<header>`) 안에 둔다.
 * history 760px, trash 880px 열(넓은 화면 위 40·아래 80, 좁은 화면 좌우 20).
 */
export function RecordPageFrame({
  kind, backHref, title, subtitle, description, children,
}: {
  kind: RecordKind;
  backHref?: string;
  title?: string;
  subtitle?: ReactNode;
  description?: ReactNode;
  children: ReactNode;
}) {
  const page = RECORD_PAGES[kind];
  const { width } = page;
  const details = description ?? page.description;
  return (
    <div
      className={cn(
        "flex flex-col gap-7 px-5 pb-10 pt-6 md:box-content md:px-[clamp(20px,4.5vw,64px)] md:pb-20 md:pt-10",
        width === "history" ? "max-w-[760px]" : "max-w-[880px]",
        "md:mx-auto",
      )}
    >
      {/* 좁은 화면 위쪽 막대의 뒤로도 같은 복귀 주소로(주소 기본값은 목록 첫 화면이라 고른 탭·검색을 잃었다). */}
      {backHref ? <MobileTopBar back={{ href: backHref, label: page.back }} /> : null}
      {/* 좁은 화면은 위쪽 막대의 뒤로만 둔다(같은 행동 두 번 반복 금지, 다른 모바일 상세와 같다). */}
      <header className="flex flex-col gap-7">
        <LayoutLink
          href={backHref}
          className="-ml-1 hidden h-11 items-center gap-1.5 self-start md:inline-flex rounded-md pl-1 pr-2 text-ui text-secondary-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:fine-hover:h-8"
        >
          <ChevronLeft className="size-4" strokeWidth={1.8} aria-hidden="true" />
          {page.back}
        </LayoutLink>
        <div className="flex flex-col gap-1.5">
          <h1 className="text-mobile-title font-semibold md:text-display tracking-display text-foreground">{title ?? page.title}</h1>
          {subtitle ? <p className="text-body text-secondary-foreground">{subtitle}</p> : null}
          {details ? (
            <p className={width === "history" ? "mt-1 text-ui text-muted-foreground" : "text-body text-secondary-foreground"}>
              {details}
            </p>
          ) : null}
        </div>
      </header>
      {children}
    </div>
  );
}

/** 줄 번갈아 톤으로 나눈 기록 목록. 이력은 순서가 있는 `ol`, 휴지통은 `ul`. */
export function RecordList({ ordered = false, label, children }: { ordered?: boolean; label?: string; children: ReactNode }) {
  const List = ordered ? "ol" : "ul";
  return (
    <List aria-label={label} className="rows-alt flex flex-col">
      {children}
    </List>
  );
}

/**
 * 변경 이력 한 행: "4번 · 내용 수정"과 오른쪽 위 조작, 아래 시각·작성자 줄, 그 아래 확인·저장된 내용.
 * `action`은 `RECORD_ACTION_CELL`(조작)과 `RECORD_FULL_ROW`(확인 영역) 칸에 직접 놓이는 grid 항목이다.
 */
export function HistoryRecordItem({
  number,
  changeLabel,
  meta,
  action,
  children,
}: {
  number: number | null;
  changeLabel: ReactNode;
  meta: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-3.5 py-4">
      <p className="col-start-1 row-start-1 min-w-0 text-body font-medium text-foreground">
        {number === null ? <SkeletonText className="w-40" /> : <><span className="font-mono">{number}번</span> · {changeLabel}</>}
      </p>
      {action}
      <p className={cn(RECORD_FULL_ROW, "label-ko row-start-2 text-muted-foreground")}>{meta}</p>
      {children}
    </li>
  );
}

/** 이력 시각(Mono)·작성자·덧붙임 줄. */
export function RecordMeta({ time, actor, extra }: { time: string; actor: string; extra?: string }) {
  return (
    <>
      <span className="font-mono">{time}</span> · {actor}
      {extra ? ` · ${extra}` : ""}
    </>
  );
}

/** 저장된 내용 펼치기(옅은 사이드바 면 r8). */
export function RecordDetails({ summary, children, onOpen }: {
  summary: ReactNode;
  children: ReactNode;
  onOpen?: () => void;
}) {
  return (
    <details
      className={cn(RECORD_FULL_ROW, "group/record")}
      onToggle={onOpen ? (event) => { if (event.currentTarget.open) onOpen(); } : undefined}
      // hydration 전에 이미 펼친 경우에도 내용을 받는다.
      ref={onOpen ? (element) => { if (element?.open) onOpen(); } : undefined}
    >
      <summary className="flex w-full cursor-pointer list-none items-center gap-2 rounded-sm text-ui text-secondary-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring touch:min-h-11 [&::-webkit-details-marker]:hidden">
        <ChevronDown className="size-4 shrink-0 group-open/record:rotate-180" strokeWidth={1.6} aria-hidden="true" />
        <span>{summary}</span>
      </summary>
      <div className="mt-2.5 flex flex-col gap-2 rounded-touch bg-sidebar px-4 py-3.5 text-body text-secondary-foreground">
        {children}
      </div>
    </details>
  );
}

/** 휴지통 한 행: 제목 링크·삭제 정보·복원 기한(만료는 경고색)과 오른쪽 조작. */
export function TrashRecordItem({
  title,
  href,
  pendingLink,
  meta,
  badge,
  state,
  expired,
  actions,
}: {
  title: ReactNode;
  /** 제목 링크. 휴지통에서 열어 볼 수 없는 문서(가이드 페이지)는 없다. */
  href?: string;
  pendingLink?: boolean;
  meta: ReactNode;
  /** 메타 줄 끝에 붙는 작은 표시(예: "Stann이 지움"). */
  badge?: string;
  state: ReactNode;
  expired: boolean;
  actions: ReactNode;
}) {
  const label = (
    <>
      <span className="break-words text-md font-medium text-foreground">{title} <span aria-hidden="true" className="text-muted-foreground group-hover:text-foreground">→</span></span>
      <span className="inline-flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        {meta}
        {badge ? (
          <span className="inline-flex h-5 items-center bg-muted px-1.5 text-xs font-medium text-secondary-foreground">{badge}</span>
        ) : null}
      </span>
    </>
  );
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-3.5 py-4">
      <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-1">
        {href || pendingLink ? (
          <LayoutLink
            href={href}
            className="group flex min-h-11 flex-col justify-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {label}
          </LayoutLink>
        ) : label}
        <span className={cn("text-xs", expired ? "text-warning" : "text-secondary-foreground")}>{state}</span>
      </div>
      {actions}
    </li>
  );
}

/** 비어 있는 기록(States 보드 빈 화면). */
export function RecordEmpty({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 bg-panel px-6 py-10 md:px-8 md:py-12">
      <span className="flex size-9 items-center justify-center bg-muted text-muted-foreground">
        <Icon className="size-[18px]" strokeWidth={1.6} aria-hidden="true" />
      </span>
      <p className="max-w-[300px] text-body text-secondary-foreground">{children}</p>
    </div>
  );
}

export function NoteTrashChoice() {
  return <RecordEmpty icon={Trash2}>학생 노트는 학생 노트 화면에서 학생을 고른 뒤 휴지통을 열어 주세요.</RecordEmpty>;
}

export function RecordLoading({ kind, chooseStudent }: { kind: RecordKind; chooseStudent?: boolean }) {
  const history = RECORD_PAGES[kind].width === "history";
  return (
    <RecordPageFrame kind={kind} subtitle={history ? <SkeletonText className="w-60" /> : undefined}>
      {kind === "note-trash" && chooseStudent ? <NoteTrashChoice /> : kind === "drafts" ? (
        <div className="flex flex-col gap-8">
          <DraftIntroduction />
          {Object.values(DRAFT_HEADINGS).map((heading) => <DraftSection key={heading} heading={heading} />)}
        </div>
      ) : (
        <RecordList ordered={history}>
          {[0, 1, 2].map((index) => history ? (
            <HistoryRecordItem
              key={index}
              number={null}
              changeLabel={null}
              meta={<span className="font-mono"><SkeletonText /></span>}
              action={(
                <span className={cn(RECORD_ACTION_CELL, "inline-flex h-7 items-center text-xs", kind !== "qna-history" && "max-md:h-11")}>
                  <SkeletonText className="w-16" />
                </span>
              )}
            >
              {kind === "qna-history" || kind === "guide-history" ? (
                <p className={cn(RECORD_FULL_ROW, "text-ui")}><SkeletonText className="w-[64%]" /></p>
              ) : null}
              {kind !== "qna-history" ? (
                <RecordDetails summary={kind === "guide-history" ? "이 판 본문 보기" : "저장된 내용 보기"}>
                  <SkeletonText />
                </RecordDetails>
              ) : null}
            </HistoryRecordItem>
          ) : (
            <TrashRecordItem
              key={index}
              pendingLink={kind !== "guide-trash"}
              title={<SkeletonText className="w-56" />}
              meta={<span><SkeletonText /></span>}
              state={<SkeletonText className="w-48" />}
              expired={false}
              actions={kind === "guide-trash" ? <GuideTrashButtons /> : (
                <span className="inline-flex h-11 items-center text-ui md:fine-hover:h-8"><SkeletonText className="w-20" /></span>
              )}
            />
          ))}
        </RecordList>
      )}
    </RecordPageFrame>
  );
}
