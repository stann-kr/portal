"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Check } from "lucide-react";
import { useStudentView } from "@/components/student-view/StudentViewContext";
import { ChoiceGroup } from "@/components/ui/choice-group";
import { Button } from "@/components/ui/button";
import { StageMessage, StageSheet, useGuideStage, useStagePanel } from "../GuideStage";
import { bands, mixerOptions, parseMixerModel, type MixerModel } from "./mixer/eq";
import type { GuideToolMission, GuideToolProps } from "./types";

const key = "portal:guide-mixer";
let fallback: MixerModel | null = null;

function subscribe(notify: () => void) {
  window.addEventListener(key, notify);
  window.addEventListener("storage", notify);
  return () => {
    window.removeEventListener(key, notify);
    window.removeEventListener("storage", notify);
  };
}

function read(): MixerModel {
  if (fallback) return fallback;
  try {
    return parseMixerModel(window.localStorage.getItem(key));
  } catch {
    return "xone";
  }
}

export function useMixerChoice(storageKey: string | undefined) {
  const readOnly = useStudentView() !== null || !storageKey;
  const saved = useSyncExternalStore(subscribe, read, (): MixerModel => "xone");
  const [preview, setPreview] = useState<MixerModel | null>(null);
  // 다른 탭의 기기 설정이 바뀌어도 진행 중인 연습의 소리와 채점 기준은 유지한다.
  const [locked, lock] = useState<MixerModel | null>(null);
  const model = locked ?? (readOnly ? preview ?? saved : saved);
  function change(next: MixerModel) {
    if (locked || next === model) return;
    if (readOnly) return setPreview(next);
    try {
      window.localStorage.setItem(key, next);
      fallback = null;
    } catch {
      fallback = next;
    }
    window.dispatchEvent(new Event(key));
  }
  return { model, change, locked, lock };
}

function BandTable({ model }: { model: MixerModel }) {
  const three = bands[model].length === 3;
  const staged = useGuideStage() === "open";
  const table = (
    <div className="w-full text-xs text-secondary-foreground">
      <table aria-label="밴드별 주파수와 조절 범위" className="w-full text-left tabular-nums">
        <thead><tr><th>밴드</th><th>주파수{three && " (추정)"}</th><th>범위</th></tr></thead>
        <tbody>
          {bands[model].map(({ key, label, hz, min, max }) => (
            <tr key={key} className="border-t border-border">
              <th className="py-1.5 font-medium">{label}</th>
              <td>{hz >= 1000 ? `${hz / 1000} kHz` : `${hz} Hz`}</td>
              <td>{min === -Infinity ? "−∞" : `−${-min}`} ~ +{max} dB</td>
            </tr>
          ))}
        </tbody>
      </table>
      {three && <p className="mt-1">제조사가 밴드 경계를 공개하지 않아 공개된 측정값에 맞춘 추정입니다.</p>}
    </div>
  );
  return staged ? table : (
    <details className="text-xs text-secondary-foreground open:w-full">
      <summary className="min-h-11 cursor-pointer py-3 font-medium">밴드별 주파수와 조절 범위</summary>
      {table}
    </details>
  );
}

export function MixerSettings({ choice, missions, completed, onExplain, explainable, message, lockedHint, children }: {
  choice: ReturnType<typeof useMixerChoice>;
  missions: readonly GuideToolMission[];
  message?: string;
  lockedHint?: string;
  children?: ReactNode;
} & Pick<GuideToolProps, "completed" | "onExplain" | "explainable">) {
  const { model, change, locked } = choice;
  const { show } = useStagePanel();
  const three = bands[model].length === 3;
  const name = model === "xone" ? "Xone:96" : model === "v10" ? "DJM-V10" : model === "djm" ? "DJM · EQ" : "DJM · ISO";
  return <>
    <StageMessage action={<Button type="button" variant="ghost" aria-haspopup="dialog"
      aria-label={`${name} · 믹서 설정`} onClick={() => show("settings")}>{name}</Button>}>
      <span>{message ?? missions.find(item => !completed?.includes(item.id))?.text ?? "모든 과제를 마쳤습니다."}</span>
    </StageMessage>
    <StageSheet name="settings" title="실습 설정">
      <div className="@container flex flex-col gap-2">
        <ul aria-label="과제" className="flex flex-wrap gap-x-5 gap-y-1 text-ui">
          {missions.map(({ id, text }) => {
            const done = completed?.includes(id);
            return <li key={id} className="flex items-center gap-2">
              <span className={done ? "bg-primary text-primary-foreground" : "bg-muted"}>
                <Check className={done ? "size-4" : "invisible size-4"} aria-hidden="true" />
              </span>
              {explainable?.includes(id) ? <button type="button" className="text-left underline underline-offset-4 touch:min-h-11"
                aria-label={`${text} · 설명 보기`} onClick={event => onExplain?.(id, event.currentTarget)}>{text}</button> : text}
              {done && <span className="sr-only">해 봄</span>}
            </li>;
          })}
        </ul>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-ui">
          <span className="text-secondary-foreground">믹서</span>
          <div className="min-w-0 @max-[520px]:w-full @max-[520px]:[&_[role=radiogroup]]:w-full @max-[520px]:[&_[role=radiogroup]]:grid @max-[520px]:[&_[role=radiogroup]]:grid-cols-2 @max-[520px]:[&_button:last-child]:col-span-2">
            <ChoiceGroup label="믹서 고르기" labelHidden variant="segment" options={mixerOptions}
              value={three ? "djm" : model} disabled={!!locked} onChange={change} />
          </div>
          {three && <ChoiceGroup label="EQ 방식" labelHidden variant="segment" value={model} disabled={!!locked}
            onChange={change} options={[{ value: "djm", label: "EQ" }, { value: "isolator", label: "ISOLATOR" }]} />}
        </div>
        {locked && <p className="text-xs text-secondary-foreground">{lockedHint ?? "연습을 멈추면 믹서를 바꿀 수 있습니다."}</p>}
        <div className="flex flex-wrap items-start gap-x-5 gap-y-1">
          {children}
          <BandTable model={model} />
        </div>
      </div>
    </StageSheet>
  </>;
}
