"use client";

import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";
import type { GuideToolProps } from "../types";
import {
  CAMELOT_NUMBERS,
  classifyKeyPair,
  describePairRelation,
  formatCamelotKey,
  getCamelotRelations,
  isStandardMatch,
  parseCamelotKey,
  wrapCamelotNumber,
  type CamelotKey,
  type CamelotLetter,
  type CamelotNumber,
} from "./model";

const CENTER = 180;
const OUTER_R = 166;
const MID_R = 112;
const INNER_R = 54;

function polarToCartesian(cx: number, cy: number, radius: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

function sectorPath(innerR: number, outerR: number, startAngle: number, endAngle: number): string {
  const outerStart = polarToCartesian(CENTER, CENTER, outerR, startAngle);
  const outerEnd = polarToCartesian(CENTER, CENTER, outerR, endAngle);
  const innerEnd = polarToCartesian(CENTER, CENTER, innerR, endAngle);
  const innerStart = polarToCartesian(CENTER, CENTER, innerR, startAngle);
  return [
    `M ${outerStart.x.toFixed(2)} ${outerStart.y.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 0 1 ${outerEnd.x.toFixed(2)} ${outerEnd.y.toFixed(2)}`,
    `L ${innerEnd.x.toFixed(2)} ${innerEnd.y.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 0 0 ${innerStart.x.toFixed(2)} ${innerStart.y.toFixed(2)}`,
    "Z",
  ].join(" ");
}

/** 12가 위쪽(0도), 시계 방향으로 1..11 배치 */
function sectorAngles(num: CamelotNumber): { start: number; end: number; mid: number } {
  const index = num % 12; // 12 -> 0, 1 -> 1 ...
  const mid = index * 30;
  return { start: mid - 14.2, end: mid + 14.2, mid };
}

export function KeysTool({ onMission, completed = [] }: GuideToolProps) {
  const [baseKey, setBaseKey] = useState<CamelotKey>("8A");
  const [comparedKey, setComparedKey] = useState<CamelotKey>("8A");
  const [pickedFor8A, setPickedFor8A] = useState<CamelotKey[]>([]);
  const [found12Next, setFound12Next] = useState(false);

  const relations = useMemo(() => getCamelotRelations(baseKey), [baseKey]);
  const baseParsed = parseCamelotKey(baseKey);
  const activeDescription = useMemo(
    () => describePairRelation(baseKey, comparedKey),
    [baseKey, comparedKey],
  );

  const mission8ADone = completed.includes("pick-8a-three") || pickedFor8A.length >= 3;
  const mission12ADone = completed.includes("next-after-12a") || found12Next;

  useEffect(() => {
    if (pickedFor8A.length >= 3) onMission?.("pick-8a-three");
  }, [pickedFor8A.length, onMission]);

  useEffect(() => {
    if (found12Next) onMission?.("next-after-12a");
  }, [found12Next, onMission]);

  const recordComparison = (from: CamelotKey, target: CamelotKey) => {
    if (from === "8A" && isStandardMatch("8A", target)) {
      setPickedFor8A((prev) => (prev.includes(target) ? prev : [...prev, target]));
    }
    if (from === "12A" && target === "1A") {
      setFound12Next(true);
    }
  };

  const handleWheelSelect = (key: CamelotKey) => {
    recordComparison(baseKey, key);
    setBaseKey(key);
    setComparedKey(key);
  };

  const handleCompareClick = (target: CamelotKey) => {
    recordComparison(baseKey, target);
    setComparedKey(target);
  };

  const handleWheelKeyDown = (event: KeyboardEvent<SVGGElement>, num: CamelotNumber, letter: CamelotLetter) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      handleWheelSelect(formatCamelotKey(num, letter));
      return;
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      handleWheelSelect(formatCamelotKey(wrapCamelotNumber(num + 1), letter));
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      handleWheelSelect(formatCamelotKey(wrapCamelotNumber(num - 1), letter));
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      handleWheelSelect(formatCamelotKey(num, letter === "A" ? "B" : "A"));
    }
  };

  const renderSector = (num: CamelotNumber, letter: CamelotLetter) => {
    const key = formatCamelotKey(num, letter);
    const kind = classifyKeyPair(baseKey, key);
    const isCompared = comparedKey === key && comparedKey !== baseKey;
    const { start, end, mid } = sectorAngles(num);
    const inner = letter === "A" ? INNER_R : MID_R + 2;
    const outer = letter === "A" ? MID_R - 2 : OUTER_R;
    const labelPos = polarToCartesian(CENTER, CENTER, (inner + outer) / 2, mid);

    let fill = "var(--color-muted)";
    let textFill = "var(--color-secondary-foreground)";
    let stroke = "var(--color-panel)";
    let strokeWidth = 1.5;
    let strokeDasharray: string | undefined;

    if (kind === "same") {
      fill = "var(--color-highlight)";
      textFill = "var(--color-highlight-foreground)";
    } else if (kind === "minus1" || kind === "plus1" || kind === "relative") {
      fill = "var(--color-foreground)";
      textFill = "var(--color-background)";
    } else if (kind === "boost") {
      fill = "var(--color-warning-muted)";
      textFill = "var(--color-warning)";
      stroke = "var(--color-warning)";
      strokeWidth = 1.5;
      strokeDasharray = "3 2";
    }

    if (isCompared) {
      stroke = "var(--color-highlight)";
      strokeWidth = 2.5;
      strokeDasharray = undefined;
    }

    return (
      <g
        key={key}
        role="button"
        tabIndex={key === baseKey ? 0 : -1}
        aria-label={`${key} ${letter === "A" ? "단조" : "장조"}${kind === "same" ? ", 선택됨" : kind === "boost" ? ", 실험용 +2" : kind !== "other" ? ", 어울리는 후보" : ""}`}
        onClick={() => handleWheelSelect(key)}
        onKeyDown={(event) => handleWheelKeyDown(event, num, letter)}
        className="cursor-pointer focus:outline-none"
      >
        <path
          d={sectorPath(inner, outer, start, end)}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeDasharray={strokeDasharray}
        />
        <text
          x={labelPos.x}
          y={labelPos.y}
          textAnchor="middle"
          dominantBaseline="central"
          fill={textFill}
          className="pointer-events-none select-none font-mono text-xs font-semibold"
        >
          {key}
        </text>
      </g>
    );
  };

  return (
    <div className="@container flex min-w-0 flex-col gap-4 bg-panel p-3.5 @[480px]:p-4">
      <div className="grid grid-cols-1 items-start gap-4 @[560px]:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
        {/* 카멜롯 원판 */}
        <div className="flex flex-col items-center gap-2">
          <svg
            viewBox="0 0 360 360"
            className="h-auto w-full max-w-[320px]"
            role="group"
            aria-label="카멜롯 원판 1부터 12, 안쪽 A 단조와 바깥쪽 B 장조"
          >
            {CAMELOT_NUMBERS.map((num) => renderSector(num, "B"))}
            {CAMELOT_NUMBERS.map((num) => renderSector(num, "A"))}
            <circle cx={CENTER} cy={CENTER} r={INNER_R - 4} fill="var(--color-background)" />
            <text
              x={CENTER}
              y={CENTER - 6}
              textAnchor="middle"
              dominantBaseline="central"
              fill="var(--color-foreground)"
              className="font-mono text-xl font-semibold"
            >
              {baseKey}
            </text>
            <text
              x={CENTER}
              y={CENTER + 15}
              textAnchor="middle"
              dominantBaseline="central"
              fill="var(--color-muted-foreground)"
              className="text-xs"
            >
              {baseParsed.letter === "A" ? "단조 (A)" : "장조 (B)"}
            </text>
          </svg>

          <div className="flex flex-wrap justify-center gap-3 text-xs text-secondary-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block size-2.5 bg-highlight" aria-hidden="true" />
              기준 키
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block size-2.5 bg-foreground" aria-hidden="true" />
              어울리는 키 (±1 · A↔B)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block size-2.5 border border-dashed border-warning bg-warning-muted" aria-hidden="true" />
              +2 실험용
            </span>
          </div>
        </div>

        {/* 기준 키와 후보 설명 */}
        <div className="flex min-w-0 flex-col gap-3">
          <div className="bg-background px-3 py-2.5">
            <p className="text-ui font-semibold text-foreground">
              {baseKey} · {baseParsed.letter === "A" ? "단조(마이너)" : "장조(메이저)"}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              원판에서 키를 누르거나 화살표 키로 옮깁니다. 12 다음은 1로 이어집니다.
            </p>
          </div>

          <div className="flex flex-col gap-1">
            {relations.map((entry) => {
              const active = comparedKey === entry.key;
              return (
                <button
                  key={entry.kind}
                  type="button"
                  onClick={() => handleCompareClick(entry.key)}
                  aria-pressed={active}
                  className={cn(
                    "flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
                    active
                      ? "bg-accent text-accent-foreground"
                      : entry.experimental
                        ? "bg-warning-muted text-warning hover:bg-accent"
                        : "bg-background text-foreground hover:bg-row",
                  )}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        "inline-flex min-w-10 justify-center px-1.5 py-0.5 font-mono text-xs font-semibold",
                        entry.kind === "same"
                          ? "bg-highlight text-highlight-foreground"
                          : entry.experimental
                            ? "border border-dashed border-warning text-warning"
                            : "bg-foreground text-background",
                      )}
                    >
                      {entry.key}
                    </span>
                    <span className="text-ui font-medium">{entry.label}</span>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {entry.experimental ? "변화 실험" : "기본 후보"}
                  </span>
                </button>
              );
            })}
          </div>

          {/* 바로 아래 한 줄 설명 */}
          <div className="bg-background px-3 py-2.5">
            <p className="text-body text-foreground">{activeDescription}</p>
            <p className="mt-1.5 text-xs text-muted-foreground">
              키는 후보를 좁히는 도구일 뿐입니다. 마지막 판단은 헤드폰으로 들어 보고 합니다.
            </p>
          </div>
        </div>
      </div>

      {/* 과제 진행 */}
      <div className="flex flex-wrap gap-3 bg-row px-3 py-2 text-xs">
        <span className={mission8ADone ? "font-medium text-foreground" : "text-muted-foreground"}>
          {mission8ADone ? "■" : "□"} 8A와 어울리는 키 세 가지 고르기 ({Math.min(3, pickedFor8A.length)}/3)
        </span>
        <span className={mission12ADone ? "font-medium text-foreground" : "text-muted-foreground"}>
          {mission12ADone ? "■" : "□"} 12A에서 다음 숫자(1A) 찾기
        </span>
      </div>
    </div>
  );
}
