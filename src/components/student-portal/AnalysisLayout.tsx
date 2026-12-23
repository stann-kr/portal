import type { ReactNode } from "react";
import { BackLink, PageFrame, PageHeader } from "@/components/ui/page-frame";
import { SkeletonText } from "@/components/ui/skeleton";
import { ASSIGNMENT_FORMAT_LABELS } from "@/lib/assignment-recurrence";
import { AnalysisFields } from "./AnalysisFields";
import { AssignmentBriefFrame } from "./AssignmentBriefFrame";

export function AnalysisLayout({ topBar, listHref, title, dueLabel, brief, children }: {
  topBar?: ReactNode;
  listHref?: string;
  title: ReactNode;
  dueLabel: ReactNode;
  brief?: ReactNode;
  children: ReactNode;
}) {
  return (
    // 좁은 화면은 플레이어가 화면 폭 가득 맨 위로 가고 제목은 폼 안에 있으므로 틀의 여백을 폼이 맡는다.
    <PageFrame back className="max-md:px-0 max-md:pb-0 max-md:pt-0" columnClassName="max-md:gap-0">
      {topBar}
      <PageHeader
        title={title}
        back={<BackLink href={listHref}>과제</BackLink>}
        description={<p className="text-ui text-muted-foreground">{dueLabel} · {ASSIGNMENT_FORMAT_LABELS.ANALYSIS}</p>}
        className="max-md:hidden"
      />
      {brief}
      {children}
    </PageFrame>
  );
}

/** 작성자의 초안·플레이어·계정 저장을 시작하지 않고 같은 폼과 열을 보여 준다. */
export function AnalysisLoading() {
  const title = <SkeletonText className="w-48" />;
  const dueLabel = <SkeletonText className="w-32" />;
  return (
    <AnalysisLayout
      title={title}
      dueLabel={dueLabel}
      brief={<AssignmentBriefFrame open className="hidden md:block" />}
    >
      <AnalysisFields title={title} dueLabel={dueLabel} brief={<AssignmentBriefFrame open className="mt-3" />} />
    </AnalysisLayout>
  );
}
