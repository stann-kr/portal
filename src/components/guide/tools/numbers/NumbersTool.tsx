"use client";

import { useMemo, useState } from "react";
import { ChoiceGroup, type ChoiceOption } from "@/components/ui/choice-group";
import type { GuideToolProps } from "../types";
import {
  calcLoopRepeats,
  calcTempoRange,
  evaluateSoundExposure,
  LOOP_EXTRA_BAR_PRESETS,
  SOUND_DBA_PRESETS,
  TEMPO_BPM_PRESETS,
  type LoopBeats,
  type NumbersTab,
  type TempoRangeKey,
} from "./model";

const TAB_OPTIONS: readonly ChoiceOption<NumbersTab>[] = [
  { value: "tempo", label: "템포 범위" },
  { value: "loop", label: "루프 길이" },
  { value: "sound", label: "소리 크기와 시간" },
];

const BPM_OPTIONS: readonly ChoiceOption<string>[] = TEMPO_BPM_PRESETS.map((bpm) => ({
  value: String(bpm),
  label: `${bpm} BPM`,
}));

const RANGE_OPTIONS: readonly ChoiceOption<TempoRangeKey>[] = [
  { value: "6", label: "±6%" },
  { value: "10", label: "±10%" },
  { value: "16", label: "±16%" },
  { value: "WIDE", label: "WIDE" },
];

const BAR_OPTIONS: readonly ChoiceOption<string>[] = LOOP_EXTRA_BAR_PRESETS.map((bars) => ({
  value: String(bars),
  label: `${bars}마디`,
}));

const LOOP_BEAT_OPTIONS: readonly ChoiceOption<string>[] = [
  { value: "4", label: "4박 (1마디)" },
  { value: "8", label: "8박 (2마디)" },
  { value: "16", label: "16박 (4마디)" },
];

const DBA_OPTIONS: readonly ChoiceOption<string>[] = SOUND_DBA_PRESETS.map((dba) => ({
  value: String(dba),
  label: `${dba} dBA`,
}));

export function NumbersTool({ onMission, completed = [] }: GuideToolProps) {
  const [tab, setTab] = useState<NumbersTab>("tempo");
  const [bpm, setBpm] = useState<number>(124);
  const [range, setRange] = useState<TempoRangeKey>("10");
  const [extraBars, setExtraBars] = useState<number>(8);
  const [loopBeats, setLoopBeats] = useState<LoopBeats>(4);
  const [dba, setDba] = useState<number>(85);

  const [checkedTempoMission, setCheckedTempoMission] = useState(false);
  const [checkedLoopMission, setCheckedLoopMission] = useState(false);

  const tempoResult = useMemo(() => calcTempoRange(bpm, range), [bpm, range]);
  const loopResult = useMemo(() => calcLoopRepeats(extraBars, loopBeats), [extraBars, loopBeats]);
  const soundResult = useMemo(() => evaluateSoundExposure(dba), [dba]);

  const tempoMissionDone = completed.includes("tempo-128-6") || checkedTempoMission;
  const loopMissionDone = completed.includes("loop-8beat-16bar") || checkedLoopMission;

  const checkMissions = (
    nextTab: NumbersTab,
    nextBpm: number,
    nextRange: TempoRangeKey,
    nextExtraBars: number,
    nextLoopBeats: LoopBeats,
  ) => {
    if (nextTab === "tempo" && nextBpm === 128 && nextRange === "6") {
      setCheckedTempoMission(true);
      onMission?.("tempo-128-6");
    }
    if (nextTab === "loop" && nextExtraBars === 16 && nextLoopBeats === 8) {
      setCheckedLoopMission(true);
      onMission?.("loop-8beat-16bar");
    }
  };

  const handleTabChange = (nextTab: NumbersTab) => {
    setTab(nextTab);
    checkMissions(nextTab, bpm, range, extraBars, loopBeats);
  };

  const handleBpmChange = (value: string) => {
    const nextBpm = Number(value);
    setBpm(nextBpm);
    checkMissions(tab, nextBpm, range, extraBars, loopBeats);
  };

  const handleRangeChange = (nextRange: TempoRangeKey) => {
    setRange(nextRange);
    checkMissions(tab, bpm, nextRange, extraBars, loopBeats);
  };

  const handleExtraBarsChange = (value: string) => {
    const nextBars = Number(value);
    setExtraBars(nextBars);
    checkMissions(tab, bpm, range, nextBars, loopBeats);
  };

  const handleLoopBeatsChange = (value: string) => {
    const nextBeats = Number(value) as LoopBeats;
    setLoopBeats(nextBeats);
    checkMissions(tab, bpm, range, extraBars, nextBeats);
  };

  const repeatBlocks = Math.min(16, Math.max(0, Math.round(loopResult.repeats)));

  return (
    <div className="@container flex min-w-0 flex-col gap-4 bg-panel p-3.5 @[480px]:p-4">
      <ChoiceGroup
        label="계산 종류"
        labelHidden
        options={TAB_OPTIONS}
        value={tab}
        onChange={handleTabChange}
        variant="segment"
      />

      {tab === "tempo" && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-3 bg-background p-3">
            <ChoiceGroup
              label="원래 곡 BPM"
              options={BPM_OPTIONS}
              value={String(bpm)}
              onChange={handleBpmChange}
              variant="chips"
            />
            <ChoiceGroup
              label="CDJ TEMPO 범위"
              options={RANGE_OPTIONS}
              value={range}
              onChange={handleRangeChange}
              variant="segment"
            />
          </div>

          <div className="grid grid-cols-1 gap-2 @[440px]:grid-cols-2">
            <div className="bg-background px-3 py-2.5">
              <span className="text-xs text-muted-foreground">최소 조절 폭</span>
              <p className="mt-0.5 font-mono text-xl font-semibold text-foreground">
                {tempoResult.stepPercent}%
              </p>
              <p className="mt-0.5 font-mono text-xs text-secondary-foreground">
                {bpm} BPM 기준 약 {tempoResult.stepBpm} BPM씩
              </p>
            </div>
            <div className="bg-background px-3 py-2.5">
              <span className="text-xs text-muted-foreground">움직이는 폭 ({tempoResult.rangeLabel})</span>
              <p className="mt-0.5 font-mono text-xl font-semibold text-foreground">
                {tempoResult.isWide
                  ? "±100%"
                  : `약 ${tempoResult.minBpm}–${tempoResult.maxBpm}`}
              </p>
              <p className="mt-0.5 font-mono text-xs text-secondary-foreground">
                {tempoResult.isWide ? `${tempoResult.minBpm}–${tempoResult.maxBpm} BPM` : "BPM"}
              </p>
            </div>
          </div>

          <p className="bg-background px-3 py-2.5 text-body text-secondary-foreground">
            {tempoResult.note}
          </p>
        </div>
      )}

      {tab === "loop" && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-3 bg-background p-3">
            <ChoiceGroup
              label="더 벌고 싶은 길이"
              options={BAR_OPTIONS}
              value={String(extraBars)}
              onChange={handleExtraBarsChange}
              variant="chips"
            />
            <ChoiceGroup
              label="루프 길이"
              options={LOOP_BEAT_OPTIONS}
              value={String(loopBeats)}
              onChange={handleLoopBeatsChange}
              variant="segment"
            />
          </div>

          <div className="flex flex-col gap-2 bg-background px-3 py-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-xs text-muted-foreground">
                {loopBeats}박({loopResult.barsPerLoop}마디) 루프로 {extraBars}마디 늘리기
              </span>
              <span className="font-mono text-xl font-semibold text-foreground">
                원래 구간보다 {loopResult.repeats}번 더 반복
              </span>
            </div>

            <div className="flex flex-wrap gap-1 pt-1" aria-hidden="true">
              {Array.from({ length: repeatBlocks }).map((_, index) => (
                <div
                  key={index}
                  className="flex h-6 min-w-8 items-center justify-center bg-foreground px-1.5 font-mono text-[11px] text-background"
                >
                  +{loopResult.barsPerLoop}
                </div>
              ))}
            </div>
          </div>

          <p className="bg-background px-3 py-2.5 text-body text-secondary-foreground">
            {loopResult.note}
          </p>
        </div>
      )}

      {tab === "sound" && (
        <div className="flex flex-col gap-3">
          <div className="bg-background p-3">
            <ChoiceGroup
              label="소리 크기 (dBA)"
              options={DBA_OPTIONS}
              value={String(dba)}
              onChange={(value) => setDba(Number(value))}
              variant="chips"
            />
          </div>

          <div className="flex flex-col gap-2 bg-background px-3 py-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-xs text-muted-foreground">
                {dba} dBA · NIOSH 하루 직업 소음 권고량 도달 시간
              </span>
              <span className="font-mono text-xl font-semibold text-foreground">
                {soundResult.formatted}
              </span>
            </div>

            <div className="h-3 w-full bg-muted" aria-hidden="true">
              <div
                className="h-full bg-highlight transition-[width] duration-[var(--duration-fast)] motion-reduce:transition-none"
                style={{ width: `${Math.max(4, Math.round(soundResult.ratioOfEightHours * 100))}%` }}
              />
            </div>
            <div className="flex justify-between font-mono text-xs text-muted-foreground">
              <span>0분</span>
              <span>8시간 (85 dBA 기준)</span>
            </div>
          </div>

          <div className="flex flex-col gap-1.5 bg-background px-3 py-2.5 text-body text-secondary-foreground">
            <p>
              미국 국립산업안전보건연구원(NIOSH)의 직업 소음 권고 한계입니다. 3 dB 커질 때마다 권고 시간이 절반으로 줄어듭니다.
            </p>
            <p className="text-xs text-muted-foreground">
              이 표는 의료 판단 기준이 아니며 표의 시간 안에도 개인에 따라 위험이 있습니다. 믹서의 레벨 미터로 귀가 듣는 dBA를 알 수는 없습니다. 이명이 계속되거나 갑자기 귀가 잘 안 들리면 기다리지 말고 바로 진료를 받으세요.
            </p>
          </div>
        </div>
      )}

      {/* 과제 진행 */}
      <div className="flex flex-wrap gap-3 bg-row px-3 py-2 text-xs">
        <span className={tempoMissionDone ? "font-medium text-foreground" : "text-muted-foreground"}>
          {tempoMissionDone ? "■" : "□"} 128 BPM ±6%의 폭 보기
        </span>
        <span className={loopMissionDone ? "font-medium text-foreground" : "text-muted-foreground"}>
          {loopMissionDone ? "■" : "□"} 8박 루프로 16마디 늘리기
        </span>
      </div>
    </div>
  );
}
