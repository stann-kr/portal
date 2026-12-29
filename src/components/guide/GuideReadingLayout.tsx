import { useId } from "react";
import { CircleHelp } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { SkeletonText } from "@/components/ui/skeleton";

export const GUIDE_READING_COLUMN = "flex flex-col gap-10";
export const GUIDE_READING_CONTENT = "relative md:pr-12";

export function GuideQuestions({ showStudentNames, canAsk, onAsk, children }: {
  showStudentNames: boolean;
  canAsk: boolean;
  onAsk?: () => void;
  children?: ReactNode;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex max-w-[760px] flex-col gap-3 pt-6">
      <div className="band flex-wrap justify-between gap-2">
        <h2 id={headingId} className="text-ui font-semibold tracking-[0.02em] text-foreground">
          {showStudentNames ? "학생 질문" : "내 질문"}
        </h2>
        {canAsk ? (
          <Button
            type="button"
            variant="outline"
            onClick={onAsk}
          >
            <CircleHelp className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
            이 페이지에 질문
          </Button>
        ) : null}
      </div>
      {canAsk ? (
        <p className="px-3.5 text-ui text-muted-foreground">본문에서 궁금한 부분을 드래그해 고르면 그 위치에 질문을 남길 수 있습니다. 질문은 나와 Stann만 봅니다.</p>
      ) : null}
      {children ?? <p className="px-3.5 text-ui"><SkeletonText className="w-36" /></p>}
    </section>
  );
}
