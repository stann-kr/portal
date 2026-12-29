"use client";

import { useLinkStatus } from "next/link";
import { LEDGER_ADD_ROW_CLASS } from "@/components/student-portal/today/HomeSection";
import Link from "@/components/ui/app-link";
import { ButtonSpinner } from "@/components/ui/button";
import { PAST_ROWS_MAX, PAST_ROWS_STEP } from "@/lib/past-rows";
import { TruncatedNote } from "@/components/ui/truncated-note";

function PendingSpinner() {
  return useLinkStatus().pending ? <><ButtonSpinner /><span role="status" className="sr-only">불러오는 중</span></> : null;
}

/**
 * 지난 목록 끝의 "지난 과제 30개 더 보기 · 남은 120". 같은 화면에서 주소의 `past`만 바꾸고 스크롤은 그대로 둔다.
 * 남은 줄이 없으면 그리지 않고, 상한까지 펼쳤으면 이유를 한 줄로 알린다.
 */
export function PastMoreLink({ label, unit = "개", rows, shown, total, nextHref }: {
  label: string;
  unit?: string;
  /** 지금 주소의 줄 수. */
  rows: number;
  shown: number;
  total: number;
  /** 다음 줄 수로 여는 주소. */
  nextHref: string;
}) {
  const left = total - shown;
  if (left <= 0) return null;
  if (rows >= PAST_ROWS_MAX) return <TruncatedNote>최근 {PAST_ROWS_MAX}{unit}까지 보입니다. 남은 {left}{unit}는 학생을 골라 좁혀 보거나 학생 상세에서 볼 수 있습니다.</TruncatedNote>;
  return (
    <Link href={nextHref} replace scroll={false} prefetch={false} className={LEDGER_ADD_ROW_CLASS}>
      <span>{label} {Math.min(PAST_ROWS_STEP, left)}{unit} 더 보기 · 남은 <span className="tabular-nums">{left}</span></span>
      <PendingSpinner />
    </Link>
  );
}
