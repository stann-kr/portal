import type { ReactNode } from "react";
import { SkeletonText } from "@/components/ui/skeleton";
import { ASSIGNMENT_FORMAT_LABELS } from "@/lib/assignment-recurrence";
import { AnalysisFields } from "./AnalysisFields";
import { AssignmentBriefFrame } from "./AssignmentBriefFrame";
import { AssignmentCrumb } from "./SubmissionLayout";

export function AnalysisLayout({ topBar, listHref, title, dueLabel, brief, children }: {
  topBar?: ReactNode;
  listHref?: string;
  title: ReactNode;
  dueLabel: ReactNode;
  brief?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col md:gap-7 md:px-[clamp(20px,4.5vw,64px)] md:pb-20 md:pt-10">
      {topBar}
      <AssignmentCrumb breadcrumb={{ href: listHref, label: "과제" }} title={title} />
      <header className="hidden flex-col gap-1 md:flex">
        <h1 className="text-display font-semibold tracking-display">{title}</h1>
        <p className="text-ui text-muted-foreground">{dueLabel} · {ASSIGNMENT_FORMAT_LABELS.ANALYSIS}</p>
      </header>
      {brief}
      {children}
    </div>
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
      brief={<AssignmentBriefFrame open className="hidden max-w-[880px] md:block" />}
    >
      <AnalysisFields title={title} dueLabel={dueLabel} brief={<AssignmentBriefFrame open className="mt-3" />} />
    </AnalysisLayout>
  );
}
