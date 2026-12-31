"use client";

import { memo } from "react";
import style from "./practice.module.css";
import { Button } from "@/components/ui/button";

/** CDJ 전체 파형과 같은 대역 비율로 선택한 범위만 그린다. 진행선은 별도로 옮긴다. */
export const PracticeWave = memo(function PracticeWave({ wave, start, end }: {
  wave?: Uint8Array | null;
  start: number;
  end: number;
}) {
  if (!wave) return <div className="h-full bg-muted" />;
  const columns = 384;
  const cell = (x: number) => Math.floor((start + (end - start) * x / columns) * 16);
  const heights = Array.from({ length: columns }, (_, i) => {
    let sum = 0;
    const first = cell(i), last = cell(i + 1);
    for (let j = first * 3; j < last * 3; j += 3) {
      sum += wave[j]! * 0.42 + wave[j + 1]! * 0.38 + wave[j + 2]! * 0.2;
    }
    return sum / (last - first);
  });
  const peak = Math.max(1, ...heights);
  const bars = heights.map((height, i) => {
    const half = Math.max(0.5, Math.round(18 * (height / peak) ** 1.4));
    return `M${i + 0.5} ${20 - half}v${2 * half}`;
  });
  return (
    <svg aria-hidden="true" viewBox="0 0 384 40" preserveAspectRatio="none" className="size-full">
      <path d={bars.join("")} strokeWidth="0.8" className="stroke-secondary-foreground" />
    </svg>
  );
});

export function TrackStatus({ message, canRetry, retry }: {
  message: string;
  canRetry: boolean;
  retry: () => void;
}) {
  return message ? (
    <div role="status" className={`${style.status} flex flex-wrap items-center gap-2 text-ui text-secondary-foreground`}>
      {message}
      {canRetry && <Button type="button" variant="secondary" onClick={retry}>다시 받기</Button>}
    </div>
  ) : null;
}
