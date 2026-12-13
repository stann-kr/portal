import React, { type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * 스켈레톤 기본 조각. 색·빛 띠·나타나기·움직임 줄이기 규칙은 skeleton.css가 갖는다.
 * 막대 하나하나는 화면 읽기 프로그램에 보이지 않고, 감싸는 SkeletonRegion이 "불러오는 중"을 한 번 알린다.
 */
export function SkeletonBar({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("skeleton-bar h-3.5", className)} />;
}

export function SkeletonCircle({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("skeleton-bar shrink-0 rounded-full", className)} />;
}

/** 파형·입력칸·카드처럼 면적이 있는 조각. */
export function SkeletonBlock({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("skeleton-bar rounded-lg", className)} />;
}

/** 한 줄의 높이는 실제 부모 글꼴·행간에 맡기고 그 안의 글자만 가린다. */
export function SkeletonText({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex w-28 max-w-full align-middle", className)} aria-hidden="true">
      <SkeletonBar className="h-[0.75em] w-full" />
    </span>
  );
}

/** 제목·보조 정보 두 줄의 기본값. 행의 높이와 여백은 부모가 지정한다. */
export function SkeletonLines() {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span className="text-md md:text-body"><SkeletonText className="w-[64%]" /></span>
      <span className="text-ui leading-[18px] md:text-xs"><SkeletonText className="w-[38%]" /></span>
    </span>
  );
}

/** 데이터 행의 반복만 맡는다. 목록 컨테이너·행 높이·열은 각 화면이 정한다. */
export function SkeletonRows({ count = 3, className, children }: {
  count?: number;
  className: string;
  children?: ReactNode;
}) {
  return Array.from({ length: count }, (_, index) => (
    <li key={index} className={className}>
      {children ?? <SkeletonText className={index % 2 ? "w-[42%]" : "w-[60%]"} />}
    </li>
  ));
}

/** 스켈레톤 전체를 감싸 접근 가능한 불러오기 상태로 알린다. 앱 안 이동이면 120ms 동안 또렷해지고, 첫 진입이면 바로 나타난다. */
export function SkeletonRegion({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div role="status" aria-live="polite" aria-busy="true" aria-label={label} className={cn("skeleton-region", className)}>
      <div aria-hidden="true" inert className="contents">
        {children}
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}
