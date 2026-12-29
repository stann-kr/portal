"use client";

import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent } from "react";
import { ArrowDown, ArrowUp, GripVertical, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChoiceGroup, type ChoiceOption } from "@/components/ui/choice-group";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { GuideToolProps } from "../types";
import type { CamelotKey } from "../keys/model";
import {
  createInitialTracks,
  evaluateSet,
  EXAMPLE_TRACKS,
  loadSavedSet,
  reorderTracks,
  saveSet,
  type SetRole,
  type SetTrack,
} from "./model";

const ROLE_OPTIONS: readonly ChoiceOption<SetRole>[] = [
  { value: "peak", label: "정점" },
  { value: "opening", label: "오프닝" },
];

const ENERGY_LEVELS: readonly (1 | 2 | 3 | 4 | 5)[] = [1, 2, 3, 4, 5];

function EnergyCurve({ tracks, firstPeakIndex }: { tracks: readonly SetTrack[]; firstPeakIndex: number }) {
  const width = 320;
  const height = 104;
  const padX = 20;
  const padY = 14;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  if (tracks.length === 0) {
    return (
      <div className="flex h-[104px] items-center justify-center bg-background text-xs text-muted-foreground">
        곡을 넣으면 에너지 곡선이 나타납니다.
      </div>
    );
  }

  const points = tracks.map((track, index) => {
    const x = tracks.length === 1 ? width / 2 : padX + (index / (tracks.length - 1)) * innerW;
    const y = padY + ((5 - track.energy) / 4) * innerH;
    return { x, y, track, index };
  });

  const polylinePoints = points.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ");
  const midX = padX + innerW / 2;

  return (
    <div className="bg-background px-3 py-2">
      <div className="mb-1 flex items-center justify-between text-xs text-muted-foreground">
        <span>에너지 곡선 (1–5)</span>
        <span>점선: 셋 가운데</span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full"
        role="img"
        aria-label={`총 ${tracks.length}곡의 에너지 곡선`}
      >
        {[1, 3, 5].map((level) => {
          const y = padY + ((5 - level) / 4) * innerH;
          return (
            <line
              key={level}
              x1={padX}
              x2={width - padX}
              y1={y}
              y2={y}
              stroke="var(--color-border)"
              strokeWidth={1}
            />
          );
        })}
        <line
          x1={midX}
          x2={midX}
          y1={padY - 4}
          y2={height - padY + 4}
          stroke="var(--color-faint)"
          strokeWidth={1}
          strokeDasharray="3 3"
        />
        {points.length > 1 && (
          <polyline
            fill="none"
            stroke="var(--color-foreground)"
            strokeWidth={2}
            points={polylinePoints}
          />
        )}
        {points.map((pt) => {
          const isPeak = pt.index === firstPeakIndex;
          return (
            <g key={pt.track.id}>
              <rect
                x={pt.x - (isPeak ? 4.5 : 3.5)}
                y={pt.y - (isPeak ? 4.5 : 3.5)}
                width={isPeak ? 9 : 7}
                height={isPeak ? 9 : 7}
                fill={isPeak ? "var(--color-highlight)" : "var(--color-foreground)"}
              />
              <text
                x={pt.x}
                y={height - 2}
                textAnchor="middle"
                fill="var(--color-muted-foreground)"
                className="font-mono text-[11px]"
              >
                {pt.index + 1}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

const SERVER_SNAPSHOT = null;
let cachedRaw: string | null = null;
let cachedParsed: { role: SetRole; tracks: SetTrack[] } | null = null;
const storageListeners = new Set<() => void>();

function subscribeSavedSet(listener: () => void) {
  storageListeners.add(listener);
  return () => {
    storageListeners.delete(listener);
  };
}

function getSavedSetSnapshot() {
  try {
    const raw = typeof window !== "undefined" && window.localStorage ? window.localStorage.getItem("stann-guide-tool-set-v1") : null;
    if (raw === cachedRaw) return cachedParsed;
    cachedRaw = raw;
    cachedParsed = loadSavedSet();
    return cachedParsed;
  } catch {
    return null;
  }
}

function writeSavedSet(role: SetRole, tracks: SetTrack[]) {
  saveSet({ role, tracks });
  cachedRaw = null;
  storageListeners.forEach((listener) => listener());
}

export function SetTool({ onMission, completed = [] }: GuideToolProps) {
  const savedSet = useSyncExternalStore(subscribeSavedSet, getSavedSetSnapshot, () => SERVER_SNAPSHOT);
  const [fallbackRole, setFallbackRole] = useState<SetRole>("peak");
  const [fallbackTracks, setFallbackTracks] = useState<SetTrack[]>(() => createInitialTracks());
  const role = savedSet?.role ?? fallbackRole;
  const tracks = savedSet?.tracks ?? fallbackTracks;

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [dragTargetIndex, setDragTargetIndex] = useState<number | null>(null);
  const [customTitle, setCustomTitle] = useState("");
  const [customEnergy, setCustomEnergy] = useState<1 | 2 | 3 | 4 | 5>(3);
  const [triedOpening, setTriedOpening] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);

  const rowRefs = useRef<(HTMLLIElement | null)[]>([]);
  const customTitleId = useId();
  const editTitleId = useId();

  const updateSet = (nextRole: SetRole, nextTracks: SetTrack[]) => {
    setFallbackRole(nextRole);
    setFallbackTracks(nextTracks);
    writeSavedSet(nextRole, nextTracks);
  };

  const evaluation = useMemo(() => evaluateSet(tracks, role), [tracks, role]);

  const missionDurationDone = completed.includes("fit-30min") || evaluation.inTargetDuration;
  const missionPeakDone = completed.includes("peak-after-mid") || evaluation.peakAfterMidpoint;
  const missionOpeningDone = completed.includes("try-opening") || triedOpening || role === "opening";

  useEffect(() => {
    if (evaluation.inTargetDuration) onMission?.("fit-30min");
  }, [evaluation.inTargetDuration, onMission]);

  useEffect(() => {
    if (evaluation.peakAfterMidpoint) onMission?.("peak-after-mid");
  }, [evaluation.peakAfterMidpoint, onMission]);

  useEffect(() => {
    if (triedOpening || role === "opening") onMission?.("try-opening");
  }, [triedOpening, role, onMission]);

  const handleRoleChange = (nextRole: SetRole) => {
    if (nextRole === "opening") setTriedOpening(true);
    updateSet(nextRole, tracks);
  };

  const handleMove = (fromIndex: number, toIndex: number) => {
    updateSet(role, reorderTracks(tracks, fromIndex, toIndex));
  };

  const handleRemove = (id: string) => {
    updateSet(role, tracks.filter((track) => track.id !== id));
    if (editingId === id) setEditingId(null);
  };

  const handleAddExample = (example: SetTrack) => {
    updateSet(role, [...tracks, { ...example }]);
  };

  const handleAddCustom = () => {
    const trimmed = customTitle.trim();
    if (!trimmed) return;
    const nextTrack: SetTrack = {
      id: `custom-${Date.now()}`,
      title: trimmed,
      bpm: 126,
      key: "8A" as CamelotKey,
      energy: customEnergy,
      isExample: false,
    };
    updateSet(role, [...tracks, nextTrack]);
    setCustomTitle("");
    setCustomEnergy(3);
    setShowAddForm(false);
  };

  const handleUpdateTrack = (id: string, patch: Partial<Pick<SetTrack, "title" | "energy">>) => {
    updateSet(role, tracks.map((track) => (track.id === id ? { ...track, ...patch } : track)));
  };

  const handleHandlePointerDown = (event: PointerEvent<HTMLButtonElement>, index: number) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    setDraggingIndex(index);
    setDragTargetIndex(index);
  };

  const handleHandlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (draggingIndex === null || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const y = event.clientY;
    let closest = draggingIndex;
    let minDistance = Number.POSITIVE_INFINITY;
    rowRefs.current.forEach((element, idx) => {
      if (!element) return;
      const rect = element.getBoundingClientRect();
      const center = rect.top + rect.height / 2;
      const distance = Math.abs(y - center);
      if (distance < minDistance) {
        minDistance = distance;
        closest = idx;
      }
    });
    setDragTargetIndex(closest);
  };

  const handleHandlePointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (draggingIndex !== null && dragTargetIndex !== null && draggingIndex !== dragTargetIndex) {
      handleMove(draggingIndex, dragTargetIndex);
    }
    setDraggingIndex(null);
    setDragTargetIndex(null);
  };

  const remainingExamples = EXAMPLE_TRACKS.filter(
    (example) => !tracks.some((track) => track.id === example.id),
  );

  return (
    <div className="@container flex min-w-0 flex-col gap-4 bg-panel p-3.5 @[480px]:p-4">
      {/* 역할 선택 + 초기화 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ChoiceGroup
          label="셋 역할"
          labelHidden
          options={ROLE_OPTIONS}
          value={role}
          onChange={handleRoleChange}
          variant="segment"
        />
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => {
            updateSet("peak", createInitialTracks());
            setEditingId(null);
          }}
        >
          <RotateCcw className="size-3.5" aria-hidden="true" />
          기본 예시로
        </Button>
      </div>

      {/* 핵심 지표 + 한 줄 조언 */}
      <div className="grid grid-cols-1 gap-2 @[460px]:grid-cols-3">
        <div className="bg-background px-3 py-2">
          <span className="text-xs text-muted-foreground">전체 길이 (5분 · 전환 1분 겹침)</span>
          <p className="mt-0.5 font-mono text-md font-semibold text-foreground">
            약 {evaluation.durationMinutes}분{" "}
            <span className="text-xs font-normal text-muted-foreground">({tracks.length}곡)</span>
          </p>
        </div>
        <div className="bg-background px-3 py-2">
          <span className="text-xs text-muted-foreground">가장 센 곡 위치</span>
          <p className="mt-0.5 text-md font-semibold text-foreground">
            {evaluation.firstPeakIndex >= 0 ? `${evaluation.firstPeakIndex + 1}번째` : "—"}
            <span className="ml-1.5 text-xs font-normal text-muted-foreground">
              {evaluation.peakAfterMidpoint ? "가운데 뒤" : "가운데 이전"}
            </span>
          </p>
        </div>
        <div className="bg-background px-3 py-2">
          <span className="text-xs text-muted-foreground">이웃 키 어울림</span>
          <p className="mt-0.5 font-mono text-md font-semibold text-foreground">
            {evaluation.transitions.length > 0
              ? `${evaluation.harmonicMatches}/${evaluation.transitions.length}`
              : "—"}
          </p>
        </div>
      </div>

      <div className="bg-background px-3 py-2.5">
        <p className="text-body text-foreground">{evaluation.advice}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          예시 곡은 연습용 가상 이름입니다. 바꾼 순서와 곡은 이 기기에만 저장합니다.
        </p>
      </div>

      {/* 에너지 곡선 */}
      <EnergyCurve tracks={tracks} firstPeakIndex={evaluation.firstPeakIndex} />

      {/* 현재 셋 목록 */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-ui font-semibold text-secondary-foreground">셋 순서</span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setShowAddForm((prev) => !prev)}
          >
            <Plus className="size-3.5" aria-hidden="true" />
            내 곡 추가
          </Button>
        </div>

        {showAddForm && (
          <div className="flex flex-col gap-2.5 bg-background p-3">
            <div className="flex flex-col gap-1">
              <label htmlFor={customTitleId} className="text-xs font-medium text-secondary-foreground">
                내 곡 이름
              </label>
              <Input
                id={customTitleId}
                value={customTitle}
                onChange={(event) => setCustomTitle(event.target.value)}
                placeholder="예: 내 오프닝 후보 1"
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    handleAddCustom();
                  }
                }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <span className="mr-1 text-xs text-secondary-foreground">에너지</span>
                {ENERGY_LEVELS.map((level) => (
                  <button
                    key={level}
                    type="button"
                    onClick={() => setCustomEnergy(level)}
                    aria-pressed={customEnergy === level}
                    className={cn(
                      "min-h-11 min-w-11 font-mono text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      customEnergy === level
                        ? "bg-foreground text-background"
                        : "bg-muted text-secondary-foreground hover:text-foreground",
                    )}
                  >
                    {level}
                  </button>
                ))}
              </div>
              <div className="flex gap-1.5">
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowAddForm(false)}>
                  취소
                </Button>
                <Button type="button" size="sm" onClick={handleAddCustom} disabled={!customTitle.trim()}>
                  추가
                </Button>
              </div>
            </div>
          </div>
        )}

        <ol className="flex flex-col gap-1">
          {tracks.map((track, index) => {
            const transition = evaluation.transitions[index];
            const isEditing = editingId === track.id;
            const isDragging = draggingIndex === index;
            const isDropTarget = draggingIndex !== null && dragTargetIndex === index && draggingIndex !== index;

            return (
              <li
                key={track.id}
                ref={(element) => {
                  rowRefs.current[index] = element;
                }}
                className="flex flex-col gap-1"
              >
                <div
                  className={cn(
                    "flex flex-col gap-2 px-2.5 py-2 transition-colors duration-[var(--duration-fast)] motion-reduce:transition-none",
                    isDropTarget
                      ? "bg-accent"
                      : isDragging
                        ? "bg-selected"
                        : index % 2 === 1
                          ? "bg-row"
                          : "bg-background",
                  )}
                >
                  <div className="flex flex-col gap-1.5 @[480px]:flex-row @[480px]:items-center @[480px]:gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <button
                        type="button"
                        aria-label={`${track.title} 끌어 옮기기`}
                        onPointerDown={(event) => handleHandlePointerDown(event, index)}
                        onPointerMove={handleHandlePointerMove}
                        onPointerUp={handleHandlePointerUp}
                        onPointerCancel={handleHandlePointerUp}
                        className="flex min-h-11 min-w-11 shrink-0 cursor-grab touch-none items-center justify-center text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
                      >
                        <GripVertical className="size-4" aria-hidden="true" />
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-x-2">
                          <span className="shrink-0 font-mono text-xs text-muted-foreground">{index + 1}</span>
                          <span className="truncate text-body font-medium text-foreground">{track.title}</span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                          <span className="font-mono">{track.bpm} BPM</span>
                          <span>·</span>
                          <span className="font-mono">{track.key}</span>
                          <span>·</span>
                          <span className="font-mono text-foreground">에너지 {track.energy}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center justify-end gap-0.5 pl-11 @[480px]:pl-0">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="min-h-11 min-w-11"
                        aria-label={`${track.title} 위로 옮기기`}
                        disabled={index === 0}
                        onClick={() => handleMove(index, index - 1)}
                      >
                        <ArrowUp className="size-4" aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="min-h-11 min-w-11"
                        aria-label={`${track.title} 아래로 옮기기`}
                        disabled={index === tracks.length - 1}
                        onClick={() => handleMove(index, index + 1)}
                      >
                        <ArrowDown className="size-4" aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="min-h-11 min-w-11"
                        aria-label={`${track.title} 이름·에너지 고치기`}
                        aria-expanded={isEditing}
                        onClick={() => setEditingId(isEditing ? null : track.id)}
                      >
                        <Pencil className="size-4" aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="min-h-11 min-w-11"
                        aria-label={`${track.title} 셋에서 빼기`}
                        onClick={() => handleRemove(track.id)}
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>

                  {isEditing && (
                    <div className="flex flex-col gap-2 bg-panel p-2.5">
                      <div className="flex flex-col gap-1">
                        <label htmlFor={editTitleId} className="text-xs text-secondary-foreground">
                          곡 이름 고치기
                        </label>
                        <Input
                          id={editTitleId}
                          value={track.title}
                          onChange={(event) => handleUpdateTrack(track.id, { title: event.target.value })}
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          <span className="mr-1 text-xs text-secondary-foreground">에너지</span>
                          {ENERGY_LEVELS.map((level) => (
                            <button
                              key={level}
                              type="button"
                              onClick={() => handleUpdateTrack(track.id, { energy: level })}
                              aria-pressed={track.energy === level}
                              className={cn(
                                "min-h-11 min-w-11 font-mono text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                track.energy === level
                                  ? "bg-foreground text-background"
                                  : "bg-muted text-secondary-foreground hover:text-foreground",
                              )}
                            >
                              {level}
                            </button>
                          ))}
                        </div>
                        <Button type="button" size="sm" onClick={() => setEditingId(null)}>
                          완료
                        </Button>
                      </div>
                    </div>
                  )}
                </div>

                {transition && (
                  <div className="flex items-center gap-2 px-3 py-0.5 text-xs text-muted-foreground">
                    <span className="font-mono">
                      {transition.fromKey} → {transition.toKey}
                    </span>
                    <span
                      className={cn(
                        "px-1.5 py-0.5",
                        transition.kind === "other"
                          ? "bg-muted text-muted-foreground"
                          : transition.kind === "boost"
                            ? "bg-warning-muted text-warning"
                            : "bg-accent text-accent-foreground",
                      )}
                    >
                      {transition.label}
                    </span>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </div>

      {/* 남은 예시 곡 후보 */}
      {remainingExamples.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-ui font-semibold text-secondary-foreground">
            예시 곡에서 더 넣기 ({remainingExamples.length})
          </span>
          <div className="grid grid-cols-1 gap-1 @[520px]:grid-cols-2">
            {remainingExamples.map((example) => (
              <button
                key={example.id}
                type="button"
                onClick={() => handleAddExample(example)}
                className="flex min-h-11 items-center justify-between gap-2 bg-background px-3 py-2 text-left transition-colors duration-[var(--duration-fast)] hover:bg-row focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
              >
                <div className="min-w-0">
                  <p className="truncate text-ui font-medium text-foreground">{example.title}</p>
                  <p className="font-mono text-xs text-muted-foreground">
                    {example.bpm} BPM · {example.key} · 에너지 {example.energy}
                  </p>
                </div>
                <Plus className="size-4 shrink-0 text-secondary-foreground" aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 과제 진행 */}
      <div className="flex flex-wrap gap-3 bg-row px-3 py-2 text-xs">
        <span className={missionDurationDone ? "font-medium text-foreground" : "text-muted-foreground"}>
          {missionDurationDone ? "■" : "□"} 28~32분 맞추기
        </span>
        <span className={missionPeakDone ? "font-medium text-foreground" : "text-muted-foreground"}>
          {missionPeakDone ? "■" : "□"} 가장 센 곡을 가운데보다 뒤에 두기
        </span>
        <span className={missionOpeningDone ? "font-medium text-foreground" : "text-muted-foreground"}>
          {missionOpeningDone ? "■" : "□"} 오프닝용으로 바꿔 보기
        </span>
      </div>
    </div>
  );
}
