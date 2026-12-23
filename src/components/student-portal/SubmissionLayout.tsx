import { useId } from "react";
import type { ReactNode } from "react";
import { BackLink, PageFrame, PageHeader } from "@/components/ui/page-frame";
import { SkeletonText } from "@/components/ui/skeleton";
import { ADMIN_WORK_QUEUE_PATH } from "@/lib/admin-work-queue";
import { safeReturnPath } from "@/lib/safe-return-path";

/** 관리자 위치 표시: 들어온 화면 이름(전체 과제·업무함·학생 과제 탭), 모르면 "이전 화면". */
export function adminReturnLabel(returnTo: string): string {
  const path = returnTo.split(/[?#]/u)[0];
  if (path === "/dashboard/admin/assignments") return "과제";
  if (returnTo === "/dashboard/admin" || returnTo.startsWith("/dashboard/admin?section=work")) return "업무함";
  if (/^\/dashboard\/admin\/students\/[^/]+$/u.test(path) && returnTo.includes("tab=assignments")) return "학생 과제";
  return "이전 화면";
}

type Crumb = { href?: string; label: string };


type SubmissionHead = { title: ReactNode; meta: ReactNode; review?: ReactNode };

function SubmissionHeader({ layout, title, meta, review, back }: SubmissionHead & { layout: "wide" | "narrow"; back?: ReactNode }) {
  return (
    <PageHeader
      titleOnMobile
      back={back}
      title={title}
      className={layout === "narrow" ? "px-5 pt-5 md:hidden" : "max-md:hidden"}
      description={(
        <>
          <p className="flex flex-wrap items-center gap-x-2 text-ui text-muted-foreground md:gap-x-0">{meta}</p>
          {review ? <div className="pt-2">{review}</div> : null}
        </>
      )}
    />
  );
}

export function SubmissionLayout({ topBar, breadcrumb, title, meta, review, player, children }: SubmissionHead & {
  topBar?: ReactNode;
  breadcrumb: Crumb;
  player?: ReactNode;
  children: ReactNode;
}) {
  return (
    // 좁은 화면은 플레이어를 화면 폭 가득 맨 위에 두므로 틀의 좌우·위 여백을 안쪽 칸이 맡는다.
    <PageFrame back className="@container max-md:px-0 max-md:pt-0" columnClassName="max-md:gap-0">
      {topBar}
      <SubmissionHeader layout="wide" title={title} meta={meta} review={review} back={<BackLink href={breadcrumb.href}>{breadcrumb.label}</BackLink>} />

      {/* 두 열이 들어갈 때만 플레이어를 고정한다. 900px부터는 기존 520:340에 남는 폭을 3:2로 나눈다.
          한 열은 플레이어·모바일 머리·피드백 순서, 글만 낸 과제는 항상 한 열이다. */}
      <div className={player
        ? "contents md:@min-[720px]:grid md:@min-[720px]:grid-cols-[minmax(0,1.3fr)_minmax(320px,1fr)] md:@min-[720px]:items-start md:@min-[720px]:gap-7 md:@min-[900px]:grid-cols-[minmax(0,1fr)_minmax(340px,calc(40%_-_20px))] md:@min-[900px]:gap-10"
        : "contents md:flex md:max-w-[760px] md:flex-col md:gap-7"}>
        {player}
        <SubmissionHeader layout="narrow" title={title} meta={meta} review={review} />
        <div className="flex min-w-0 flex-col gap-5 px-5 pt-5 md:gap-7 md:px-0 md:pt-0">
          {children}
        </div>
      </div>
    </PageFrame>
  );
}

export function SubmissionBrief({ meta, children }: { meta: ReactNode; children: ReactNode }) {
  return (
    <section aria-label="과제 내용" className="flex flex-col gap-2 bg-panel p-3.5">
      <p className="label-ko text-muted-foreground">{meta}</p>
      {children}
    </section>
  );
}

export function SubmissionText({ children }: { children: ReactNode }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col">
      <h2 id={headingId} className="band text-ui font-semibold tracking-[0.02em] text-foreground">
        제출한 글
      </h2>
      <div className="px-3.5 py-3">{children}</div>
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
