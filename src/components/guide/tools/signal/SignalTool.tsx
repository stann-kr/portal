"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChoiceGroup, type ChoiceOption } from "@/components/ui/choice-group";
import { cn } from "@/lib/utils";
import style from "./signal.module.css";
import { MixerSettings, useMixerChoice } from "../MixerChoice";
import { bands } from "../mixer/eq";
import { EqKnob } from "../mixer/MixerControls";
import hardware from "../hardware.module.css";
import type { GuideToolProps } from "../types";
import {
  createFaultState,
  DEFAULT_SIGNAL_STATE,
  evaluateSignal,
  isFaultSolved,
  isHeadphoneOnlyCue,
  SIGNAL_FAULTS,
  signalStages,
  signalMissions,
  faultResolution,
  type CrossfaderAssign,
  type CrossfaderPos,
  type InputSource,
  type SignalStageId,
  type SignalState,
} from "./model";

type ToolMode = "flow" | "fault";

const MODE_OPTIONS: readonly ChoiceOption<ToolMode>[] = [
  { value: "flow", label: "신호 흐름 보기" },
  { value: "fault", label: "고장 찾기" },
];

const INPUT_OPTIONS: readonly ChoiceOption<InputSource>[] = [
  { value: "LINE", label: "LINE" },
  { value: "DIGITAL", label: "DIGITAL" },
  { value: "PHONO", label: "PHONO" },
];

const XONE_INPUTS: readonly ChoiceOption<InputSource>[] = [
  { value: "USB 1", label: "USB 1" }, { value: "PHONO", label: "PHONO" },
  { value: "LINE", label: "LINE" }, { value: "USB 2", label: "USB 2" },
];

const CF_ASSIGN_OPTIONS: readonly ChoiceOption<CrossfaderAssign>[] = [
  { value: "A", label: "A" },
  { value: "THRU", label: "THRU" },
  { value: "B", label: "B" },
];

const CF_POS_OPTIONS: readonly ChoiceOption<CrossfaderPos>[] = [
  { value: "A", label: "A 쪽" },
  { value: "CENTER", label: "가운데" },
  { value: "B", label: "B 쪽" },
];

function StudioSlider({
  label,
  value,
  onChange,
  valueText,
  step = 5,
}: {
  label: string;
  value: number;
  onChange: (next: number) => void;
  valueText: string;
  step?: number;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const labelId = useId();

  const updateFromClientX = useCallback(
    (clientX: number) => {
      const rect = trackRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const raw = Math.round((ratio * 100) / step) * step;
      onChange(Math.max(0, Math.min(100, raw)));
    },
    [onChange, step],
  );

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    updateFromClientX(event.clientX);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    updateFromClientX(event.clientX);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      event.preventDefault();
      onChange(Math.min(100, value + step));
    } else if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      event.preventDefault();
      onChange(Math.max(0, value - step));
    } else if (event.key === "Home") {
      event.preventDefault();
      onChange(0);
    } else if (event.key === "End") {
      event.preventDefault();
      onChange(100);
    }
  };

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <span id={labelId} className="text-xs font-medium text-secondary-foreground">
          {label}
        </span>
        <span className="font-mono text-xs text-foreground">{valueText}</span>
      </div>
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-labelledby={labelId}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        aria-valuetext={valueText}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onContextMenu={(event) => event.preventDefault()}
        onKeyDown={handleKeyDown}
        className="relative flex min-h-11 cursor-pointer touch-none items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="relative h-2.5 w-full bg-muted">
          <div
            className="h-full bg-foreground transition-[width] duration-[var(--duration-fast)] motion-reduce:transition-none"
            style={{ width: `${value}%` }}
          />
          <div
            className="absolute top-1/2 h-5 w-2 -translate-x-1/2 -translate-y-1/2 bg-foreground"
            style={{ left: `${value}%` }}
          />
        </div>
      </div>
    </div>
  );
}

function MeterBar({ label, level, active }: { label: string; level: number; active: boolean }) {
  const segments = 10;
  const litCount = Math.round((level / 100) * segments);
  return (
    <div className="flex flex-col gap-1 bg-row px-2.5 py-2">
      <div className="flex items-center justify-between gap-1">
        <span className="text-xs text-secondary-foreground">{label}</span>
        <span className={cn("font-mono text-xs", active ? "text-foreground" : "text-muted-foreground")}>
          {active ? `${level}%` : "무음"}
        </span>
      </div>
      <div className="grid grid-cols-10 gap-0.5" aria-hidden="true">
        {Array.from({ length: segments }).map((_, index) => {
          const lit = index < litCount;
          const isHot = index >= 8;
          return (
            <div
              key={index}
              className={cn(
                "h-2 transition-colors duration-[var(--duration-fast)] motion-reduce:transition-none",
                lit ? (isHot ? "bg-highlight" : "bg-foreground") : "bg-muted",
              )}
            />
          );
        })}
      </div>
    </div>
  );
}

export function SignalTool({ onMission, ...props }: GuideToolProps) {
  const device = useMixerChoice(props.storageKey);
  const { model, lock } = device;
  const xone = model === "xone";
  const stages = signalStages(model);
  const [mode, setMode] = useState<ToolMode>("flow");
  const [state, setState] = useState<SignalState>(DEFAULT_SIGNAL_STATE);
  const [selectedStage, setSelectedStage] = useState<SignalStageId>("cdj");
  const [faultIndex, setFaultIndex] = useState(0);
  const [solvedFaults, setSolvedFaults] = useState<string[]>([]);
  const [showHint, setShowHint] = useState(false);

  const [lastModel, setLastModel] = useState(model);
  if (model !== lastModel) {
    setLastModel(model);
    setState(DEFAULT_SIGNAL_STATE);
    if (selectedStage === "filter") setSelectedStage("eq");
  }

  const evaluation = useMemo(() => evaluateSignal(state, model), [state, model]);
  const currentFault = SIGNAL_FAULTS[faultIndex];
  const faultSolved = mode === "fault" && isFaultSolved(currentFault, state, model);

  const stageInfo = stages.find((item) => item.id === selectedStage) ?? stages[0];

  useEffect(() => {
    if (isHeadphoneOnlyCue(state, model)) {
      onMission?.("headphone-cue");
    }
  }, [state, onMission, model]);

  useEffect(() => {
    if (solvedFaults.length >= 2) {
      onMission?.("fix-two-faults");
    }
  }, [solvedFaults.length, onMission]);

  const switchMode = (nextMode: ToolMode) => {
    lock(nextMode === "fault" ? model : null);
    setMode(nextMode);
    setShowHint(false);
    if (nextMode === "fault") {
      setState(createFaultState(SIGNAL_FAULTS[faultIndex]));
    } else {
      setState(DEFAULT_SIGNAL_STATE);
    }
  };

  const selectFault = (index: number) => {
    setFaultIndex(index);
    setShowHint(false);
    setState(createFaultState(SIGNAL_FAULTS[index]));
  };

  const updateState = <K extends keyof SignalState>(key: K, value: SignalState[K]) => {
    setState((prev) => {
      const next = { ...prev, [key]: value };
      if (mode === "fault" && isFaultSolved(currentFault, next, model)) {
        setSolvedFaults((list) => (list.includes(currentFault.id) ? list : [...list, currentFault.id]));
      }
      return next;
    });
  };

  const inactive = (id: SignalStageId) => selectedStage !== id && style.inactive;
  const mainPathStages = stages.filter(stage => stage.id !== "cue");

  return (
    <div data-mode={mode} data-xone={xone} className={cn(style.root, "@container flex min-w-0 flex-col gap-4 bg-panel p-3.5 @[480px]:p-4")}>
      <MixerSettings {...props} choice={device} missions={signalMissions}
        lockedHint="신호 흐름 보기에서 믹서를 바꿀 수 있습니다." />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ChoiceGroup
          label="보기 방식"
          labelHidden
          options={MODE_OPTIONS}
          value={mode}
          onChange={switchMode}
          variant="segment"
        />
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => {
            if (mode === "fault") {
              setState(createFaultState(currentFault));
            } else {
              setState(DEFAULT_SIGNAL_STATE);
            }
          }}
        >
          <RotateCcw className="size-3.5" aria-hidden="true" />
          초기화
        </Button>
      </div>

      {mode === "fault" && (
        <div className={cn(style.fault, "flex flex-col gap-2.5 bg-background p-3")}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1">
              {SIGNAL_FAULTS.map((fault, index) => {
                const isCurrent = index === faultIndex;
                const isDone = solvedFaults.includes(fault.id);
                return (
                  <button
                    key={fault.id}
                    type="button"
                    aria-label={isDone ? `${fault.title} 해결` : fault.title}
                    onClick={() => selectFault(index)}
                    aria-pressed={isCurrent}
                    className={cn(
                      "min-h-11 min-w-11 px-2.5 text-xs font-medium transition-colors duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
                      isCurrent
                        ? "bg-foreground text-background"
                        : isDone
                          ? "bg-accent text-accent-foreground"
                          : "bg-muted text-secondary-foreground hover:text-foreground",
                    )}
                  >
                    <span className={style.full}>{fault.title}</span>
                    <span className={style.short}>{index + 1}</span>
                    {isDone ? " ✓" : ""}
                  </button>
                );
              })}
            </div>
            <span className="font-mono text-xs text-muted-foreground">
              해결 {solvedFaults.length}/{SIGNAL_FAULTS.length}
            </span>
          </div>

          <p className="text-body text-foreground">
            <span className="font-semibold">증상: </span>
            {currentFault.symptom}
          </p>

          {faultSolved ? (
            <div role="status" className="flex flex-wrap items-center justify-between gap-2 bg-accent px-3 py-2">
              <p className="text-ui font-medium text-accent-foreground">
                원인을 찾았습니다. {faultResolution(currentFault, model)}
              </p>
              <Button
                type="button"
                size="sm"
                onClick={() => selectFault((faultIndex + 1) % SIGNAL_FAULTS.length)}
              >
                다음 고장
              </Button>
            </div>
          ) : (
            <div className={cn(style.hint, "flex flex-wrap items-center justify-between gap-2")}>
              <p className="text-xs text-muted-foreground">
                미터와 증상을 보고 아래 조작에서 막힌 곳을 고칩니다.
              </p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowHint((prev) => !prev)}
              >
                {showHint ? "힌트 숨기기" : "힌트 보기"}
              </Button>
            </div>
          )}

          {showHint && !faultSolved && (
            <p className="bg-warning-muted px-3 py-2 text-xs text-warning">{currentFault.hint}</p>
          )}
        </div>
      )}

      {/* 신호 흐름 도식 */}
      <div className={cn(style.diagram, "flex flex-col gap-2")}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-ui font-semibold text-secondary-foreground">신호 경로</span>
          <span className="text-xs text-muted-foreground">단계를 누르면 그 자리의 역할이 나옵니다</span>
        </div>

        <div className={cn(style.route, "grid grid-cols-2 gap-1.5 @[460px]:grid-cols-4", xone ? "@[640px]:grid-cols-8" : "@[640px]:grid-cols-7")}>
          {mainPathStages.map((info, index) => {
            const stageId = info.id;
            const active = evaluation.stageActive[stageId];
            const selected = selectedStage === stageId;
            return (
              <button
                key={stageId}
                type="button"
                onClick={() => setSelectedStage(stageId)}
                aria-pressed={selected}
                className={cn(
                  "flex min-h-11 flex-col items-start justify-between gap-1 px-2.5 py-2 text-left transition-colors duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
                  selected
                    ? "bg-accent text-accent-foreground ring-2 ring-foreground"
                    : active
                      ? "bg-foreground text-background"
                      : "bg-muted text-muted-foreground hover:text-foreground",
                )}
              >
                <span className="flex w-full items-center justify-between gap-1 font-mono text-[11px]">
                  <span>0{index + 1}</span>
                  <span
                    className={cn(
                      "inline-block size-1.5",
                      selected ? "bg-highlight" : "bg-transparent",
                    )}
                    aria-hidden="true"
                  />
                </span>
                <span className="text-xs font-medium leading-tight">{info.shortLabel}</span>
              </button>
            );
          })}
        </div>

        {/* POST EQ에 따라 헤드폰 CUE 분기점이 바뀐다. */}
        <div className={cn(style.branch, "flex flex-wrap items-center gap-2 bg-row px-3 py-2")}>
          <span className="text-xs text-muted-foreground">EQ {xone && !state.postEq ? "앞" : "뒤"} 갈림길 →</span>
          <button
            type="button"
            onClick={() => setSelectedStage("cue")}
            aria-pressed={selectedStage === "cue"}
            className={cn(
              "flex min-h-11 items-center gap-2 px-3 text-xs font-medium transition-colors duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
              selectedStage === "cue"
                ? "bg-accent text-accent-foreground ring-2 ring-foreground"
                : evaluation.stageActive.cue
                  ? "bg-foreground text-background"
                  : "bg-muted text-muted-foreground hover:text-foreground",
            )}
          >
            <span
              className={cn("inline-block size-1.5", selectedStage === "cue" ? "bg-highlight" : "bg-transparent")}
              aria-hidden="true"
            />
            {xone ? "CUE → 헤드폰" : "CUE · 채널 미터 → 헤드폰"}
          </button>
          <span className="text-xs text-muted-foreground">
            {evaluation.headphoneCueActive
              ? "페이더 앞 신호가 헤드폰으로 갑니다."
              : "헤드폰 CUE 신호가 꺼져 있습니다."}
          </span>
        </div>

        {/* 누른 단계 바로 아래 설명 */}
        <div className={cn(style.description, "bg-background px-3 py-2.5")}>
          <p className="text-ui font-semibold text-foreground">{stageInfo.label}</p>
          <p className="mt-0.5 text-body text-secondary-foreground">{stageInfo.summary}</p>
        </div>
      </div>

      <div className={style.console}>
      {/* 미터 4종 */}
      <div className={cn(style.meters, "sticky top-[var(--guide-top)] z-10 grid grid-cols-2 gap-1.5 bg-panel py-1 @[520px]:grid-cols-4")}>
        <MeterBar label="채널 미터" level={evaluation.channelMeter} active={evaluation.channelMeter > 0} />
        <MeterBar label="헤드폰" level={evaluation.headphoneOut} active={evaluation.headphoneOut > 0} />
        <MeterBar label="마스터 (플로어)" level={evaluation.masterOut} active={evaluation.masterOut > 0} />
        <MeterBar label="부스" level={evaluation.boothOut} active={evaluation.boothOut > 0} />
      </div>

      {/* 조작부 */}
      <div className={cn(style.controls, "grid grid-cols-1 gap-3 @[540px]:grid-cols-2")}>
        {/* 들어오는 길 */}
        <div className="flex flex-col gap-3 bg-background p-3">
          <span className="text-ui font-semibold text-secondary-foreground">1. 들어오는 길</span>

          <div className={cn(inactive("cdj"), "flex items-center justify-between gap-2")}>
            <span className="text-xs font-medium text-secondary-foreground">CDJ 재생</span>
            <Button
              type="button"
              variant={state.cdjPlaying ? "default" : "secondary"}
              size="sm"
              className="min-h-11 px-3"
              aria-pressed={state.cdjPlaying}
              onClick={() => updateState("cdjPlaying", !state.cdjPlaying)}
            >
              {state.cdjPlaying ? (
                <>
                  <Pause className="size-3.5" aria-hidden="true" />
                  재생 중
                </>
              ) : (
                <>
                  <Play className="size-3.5" aria-hidden="true" />
                  일시정지
                </>
              )}
            </Button>
          </div>

          <div className={cn("contents", style.input, inactive("input"))}>
            <ChoiceGroup
              label="입력 선택 (CDJ는 LINE 연결)"
              options={xone ? XONE_INPUTS : INPUT_OPTIONS}
              value={state.inputSource}
              onChange={(next) => updateState("inputSource", next)}
              variant="segment"
            />
          </div>

          <div className={cn("contents", inactive("trim"))}>
            <StudioSlider
              label={xone ? "GAIN" : "TRIM"}
              value={state.trim}
              onChange={(next) => updateState("trim", next)}
              valueText={`${state.trim}%`}
            />
          </div>

          <div className={cn(inactive("eq"), style.eq, hardware.hardware, "flex justify-evenly")}>
            {bands[model].map(band => <EqKnob key={band.key} channelLabel="채널 EQ" band={band}
              value={state.eq[band.key]} onChange={value => updateState("eq", { ...state.eq, [band.key]: value })} />)}
          </div>
        </div>

        {/* 미리 듣는 길 + 내보내는 길 */}
        <div className="flex flex-col gap-3 bg-background p-3">
          <span className="text-ui font-semibold text-secondary-foreground">2. 미리 듣기와 내보내기</span>

          <div className={cn(inactive("cue"), "flex items-center justify-between gap-2")}>
            {xone ? <Button type="button" variant={state.postEq ? "default" : "secondary"} size="sm"
              className="min-h-11" aria-pressed={state.postEq} onClick={() => updateState("postEq", !state.postEq)}>
              POST EQ {state.postEq ? "켬" : "끔"}
            </Button> : <span className="text-xs font-medium text-secondary-foreground">채널 CUE</span>}
            <Button
              type="button"
              variant={state.cueOn ? "default" : "secondary"}
              size="sm"
              className="min-h-11 px-3"
              aria-pressed={state.cueOn}
              onClick={() => updateState("cueOn", !state.cueOn)}
            >
              {state.cueOn ? "CUE 켜짐" : "CUE 꺼짐"}
            </Button>
          </div>

          <div className={cn(inactive("cue"), "grid grid-cols-2 gap-2")}>
            <StudioSlider
              label={xone ? "CUE/MST" : "헤드폰 MIX"}
              value={state.headphoneMix}
              onChange={(next) => updateState("headphoneMix", next)}
              valueText={state.headphoneMix <= 10 ? "CUE" : state.headphoneMix >= 90 ? (xone ? "MST" : "MASTER") : `${state.headphoneMix}%`}
              step={10}
            />
            <StudioSlider
              label="헤드폰 LEVEL"
              value={state.headphoneLevel}
              onChange={(next) => updateState("headphoneLevel", next)}
              valueText={`${state.headphoneLevel}%`}
            />
          </div>

          <div className={cn("contents", inactive("fader"))}>
            <StudioSlider
              label="채널 페이더"
              value={state.channelFader}
              onChange={(next) => updateState("channelFader", next)}
              valueText={`${state.channelFader}%`}
            />
          </div>

          <div className={cn(inactive("crossfader"), style.cross, "flex flex-col gap-2")}>
            <ChoiceGroup
              label={xone ? "XFADER 할당" : "크로스페이더 할당"}
              options={xone ? [{ value: "A", label: "X" }, { value: "THRU", label: "OFF" }, { value: "B", label: "Y" }] : CF_ASSIGN_OPTIONS}
              value={state.crossfaderAssign}
              onChange={(next) => updateState("crossfaderAssign", next)}
              variant="segment"
            />
            {state.crossfaderAssign !== "THRU" && (
              <ChoiceGroup
                label="크로스페이더 위치"
                options={xone ? [{ value: "A", label: "X 쪽" }, { value: "CENTER", label: "가운데" }, { value: "B", label: "Y 쪽" }] : CF_POS_OPTIONS}
                value={state.crossfaderPos}
                onChange={(next) => updateState("crossfaderPos", next)}
                variant="segment"
              />
            )}
          </div>

          {xone && <div className={cn(inactive("filter"), style.cross)}>
            <ChoiceGroup label="FILTER 할당" variant="segment" value={state.filter}
              options={[{ value: "1", label: "1" }, { value: "OFF", label: "OFF" }, { value: "2", label: "2" }]}
              onChange={next => updateState("filter", next)} />
          </div>}

          <div className={cn(inactive("output"), "grid grid-cols-2 gap-2")}>
            <StudioSlider
              label="MASTER"
              value={state.masterLevel}
              onChange={(next) => updateState("masterLevel", next)}
              valueText={`${state.masterLevel}%`}
            />
            <StudioSlider
              label="BOOTH"
              value={state.boothLevel}
              onChange={(next) => updateState("boothLevel", next)}
              valueText={`${state.boothLevel}%`}
            />
          </div>
        </div>
      </div>
      </div>
    </div>
  );
}
