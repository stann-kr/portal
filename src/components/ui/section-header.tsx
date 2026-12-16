import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * 섹션 머리(캔버스 FamilyLook1217 ②): 구역 폭 전체에 걸친 36px 키 띠 위에 13/20 600 제목과 숫자(tabular-nums),
 * 오른쪽 12px 보조 행동. 선 대신 바탕 톤으로 구역을 나눈다. 설명은 띠 아래에 둔다.
 */
export function SectionHeader({
  title,
  titleId,
  count,
  description,
  action,
  className,
}: {
  title: string;
  titleId?: string;
  /** 제목 옆 Mono 개수(예: 오늘 2, 커리큘럼 3 / 8). */
  count?: ReactNode;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex min-h-9 items-center justify-between gap-4 bg-muted px-3.5">
        <h2 id={titleId} className="min-w-0 text-ui font-semibold tracking-[0.02em] text-foreground">
          {title}
          {count !== undefined && count !== null ? (
            <span className="ml-1.5 font-mono font-normal text-muted-foreground">{count}</span>
          ) : null}
        </h2>
        {/* 링크의 44px 터치 영역이 머리줄 높이를 키우지 않게 위아래로 겹친다(섹션마다 같은 높이). */}
        {action ? <div className="-my-1 shrink-0 text-xs text-secondary-foreground">{action}</div> : null}
      </div>
      {description ? (
        <p className="max-w-[60ch] px-3.5 text-xs text-muted-foreground">{description}</p>
      ) : null}
    </div>
  );
}
