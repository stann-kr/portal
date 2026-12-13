import type { ReactNode } from "react";
import { LayoutLink } from "@/components/ui/layout-link";
import { SkeletonText } from "@/components/ui/skeleton";
import { ADMIN_WORK_QUEUE_PATH } from "@/lib/admin-work-queue";
import { safeReturnPath } from "@/lib/safe-return-path";
import { cn } from "@/lib/utils";

/** 관리자 위치 표시: 들어온 화면 이름(전체 과제·업무함·학생 과제 탭), 모르면 "이전 화면". */
export function adminReturnLabel(returnTo: string): string {
  const path = returnTo.split(/[?#]/u)[0];
  if (path === "/dashboard/admin/assignments") return "과제";
  if (returnTo === "/dashboard/admin" || returnTo.startsWith("/dashboard/admin?section=work")) return "업무함";
  if (/^\/dashboard\/admin\/students\/[^/]+$/u.test(path) && returnTo.includes("tab=assignments")) return "학생 과제";
  return "이전 화면";
}

type Crumb = { href?: string; label: string };

export function AssignmentCrumb({ breadcrumb, title }: { breadcrumb: Crumb; title: ReactNode }) {
  return (
    <nav aria-label="위치" className="hidden min-w-0 items-center gap-1.5 text-ui md:flex">
      <LayoutLink
        href={breadcrumb.href}
        className="shrink-0 rounded-sm inline-flex items-center touch:min-h-11 touch:min-w-11 text-secondary-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {breadcrumb.label}
      </LayoutLink>
      <span aria-hidden="true" className="text-faint">/</span>
      <span aria-current="page" className="truncate text-foreground">{title}</span>
    </nav>
  );
}

type SubmissionHead = { title: ReactNode; meta: ReactNode; review?: ReactNode };

function SubmissionHeader({ layout, title, meta, review }: SubmissionHead & { layout: "wide" | "narrow" }) {
  return (
    <header className={cn("flex flex-col gap-0.5 px-5 pt-4 md:gap-1 md:px-0 md:pt-0", layout === "narrow" ? "md:hidden" : "max-md:hidden")}>
      <h1 className="text-xl font-semibold tracking-title md:text-display md:tracking-display">{title}</h1>
      <p className="flex flex-wrap items-center gap-x-2 text-ui text-muted-foreground md:gap-x-0">
        {meta}
      </p>
      {review ? <div className="pt-2.5 md:pt-2">{review}</div> : null}
    </header>
  );
}

export function SubmissionLayout({ topBar, breadcrumb, title, meta, review, player, children }: SubmissionHead & {
  topBar?: ReactNode;
  breadcrumb: Crumb;
  player?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="@container flex flex-col pb-8 md:gap-7 md:px-[clamp(20px,4.5vw,64px)] md:pb-20 md:pt-10">
      {topBar}
      <AssignmentCrumb breadcrumb={breadcrumb} title={title} />
      <SubmissionHeader layout="wide" title={title} meta={meta} review={review} />

      {/* 두 열이 들어갈 때만 플레이어를 고정한다. 900px부터는 기존 520:340에 남는 폭을 3:2로 나눈다.
          한 열은 플레이어·모바일 머리·피드백 순서, 글만 낸 과제는 항상 한 열이다. */}
      <div className={player
        ? "contents md:@min-[720px]:grid md:@min-[720px]:grid-cols-[minmax(0,1.3fr)_minmax(320px,1fr)] md:@min-[720px]:items-start md:@min-[720px]:gap-7 md:@min-[900px]:grid-cols-[minmax(0,1fr)_minmax(340px,calc(40%_-_20px))] md:@min-[900px]:gap-10"
        : "contents md:flex md:max-w-[720px] md:flex-col md:gap-7"}>
        {player}
        <SubmissionHeader layout="narrow" title={title} meta={meta} review={review} />
        <div className="flex min-w-0 flex-col gap-6 px-5 pt-4 md:px-0 md:pt-0">
          {children}
        </div>
      </div>
    </div>
  );
}

export function SubmissionBrief({ meta, children }: { meta: ReactNode; children: ReactNode }) {
  return (
    <section aria-label="과제 내용" className="flex flex-col gap-2 rounded-lg border border-border p-4">
      <p className="text-xs text-muted-foreground">{meta}</p>
      {children}
    </section>
  );
}

export function SubmissionText({ children }: { children: ReactNode }) {
  return (
    <section aria-labelledby="assignment-text-heading" className="flex flex-col gap-2">
      <h2 id="assignment-text-heading" className="border-b border-border pb-2 text-ui font-semibold text-secondary-foreground">
        제출한 글
      </h2>
      {children}
    </section>
  );
}

/** 외부 미디어의 존재는 권한 확인 전 알 수 없으므로 기본 한 열로 시작한다. */
export function SubmissionLoading({ admin, search }: { admin: boolean; search: URLSearchParams }) {
  const returnTo = safeReturnPath(search.get("returnTo"), ADMIN_WORK_QUEUE_PATH);
  return (
    <SubmissionLayout
      title={<SkeletonText className="w-48" />}
      breadcrumb={{ label: admin ? adminReturnLabel(returnTo) : "과제" }}
      meta={<span><SkeletonText className="w-44" /></span>}
      review={admin ? <div className="flex h-11 items-center md:h-8"><SkeletonText className="w-52" /></div> : undefined}
    >
      <SubmissionBrief meta={<SkeletonText className="w-56" />}>
        <p className="text-body leading-6"><SkeletonText className="w-2/3" /></p>
      </SubmissionBrief>
      <SubmissionText>
        <p className="text-md leading-7 md:text-body"><SkeletonText className="w-1/2" /></p>
      </SubmissionText>
    </SubmissionLayout>
  );
}
