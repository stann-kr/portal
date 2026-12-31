"use client";

import { createPortal } from "react-dom";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Hand } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { missionExplanation } from "@/lib/guide-lesson";
import { GUIDE_REVEAL_EVENT } from "./GuideFigureViewer";
import { GuideStage, StageSheet, useStageNavigation } from "./GuideStage";
import { GUIDE_TOOLS } from "./tools/registry";
import type { PracticeEntry } from "@/lib/guide-practice";
import type { GuideTool, PracticeResult } from "./tools/types";

/** 본문의 도구 자리. 레슨 보기는 바로 펼치고, 문서 보기는 누르면 그 자리에서 펼친다. */
export function GuideToolHost({ toolId, label, blockId, expanded, completed, onMission, headings, actorId, results, onResult }: {
  actorId?: string;
  results: readonly PracticeEntry[];
  onResult: (toolId: string, result: PracticeResult) => boolean;
  toolId: string;
  headings: readonly string[];
  label: string;
  blockId: string | null;
  expanded: boolean;
  completed: readonly string[];
  /** 연습 기록을 Stann도 본다고 알릴 차례면 참. */
  onMission: (toolId: string, missionId: string) => boolean;
}) {
  const [opened, setOpened] = useState(false);
  const [tool, setTool] = useState<GuideTool | null>(null);
  const [failed, setFailed] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const stage = useStageNavigation(trigger);
  const mobile = stage.mode !== "inline";
  const open = mobile || expanded || opened;

  useEffect(() => {
    if (!open || tool || failed) return;
    let current = true;
    GUIDE_TOOLS[toolId]?.().then(
      (loaded) => { if (current) setTool(loaded); },
      () => { if (current) setFailed(true); },
    );
    return () => { current = false; };
  }, [open, tool, failed, toolId]);

  const history = useMemo(() => results.filter((row) => row.toolId === toolId), [results, toolId]);
  const [showSharing, setShowSharing] = useState(false);
  useEffect(() => {
    if (!showSharing) return;
    const timeout = window.setTimeout(() => setShowSharing(false), 4500);
    return () => window.clearTimeout(timeout);
  }, [showSharing]);
  const finish = useCallback((result: PracticeResult) => {
    if (onResult(toolId, result)) setShowSharing(true);
  }, [onResult, toolId]);
  const [notice, setNotice] = useState("");
  const [returnPoint, setReturnPoint] = useState<{ slot: HTMLElement; source: HTMLElement } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => () => returnPoint?.slot.remove(), [returnPoint]);
  const report = useCallback((missionId: string) => {
    const mission = tool?.missions.find((item) => item.id === missionId);
    if (!mission || completed.includes(missionId)) return;
    if (onMission(toolId, missionId)) setShowSharing(true);
    setNotice(`해 봄 · ${mission.text}`);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setNotice(""), 2400);
  }, [completed, onMission, tool, toolId]);

  const showExplanation = (title: string, source: HTMLElement) => {
    stage.leave(() => revealExplanation(title, source));
  };
  function revealExplanation(title: string, source: HTMLElement) {
    const step = source.closest("[data-guide-step]");
    const heading = Array.from(step?.querySelectorAll<HTMLElement>("h3") ?? []).find(
      (item) => item.textContent.trim().replace(/\s+/gu, " ") === title,
    );
    if (!heading) return;
    heading.dispatchEvent(new Event(GUIDE_REVEAL_EVENT, { bubbles: true }));
    const slot = document.createElement("div");
    slot.dataset.guideControl = "";
    const fold = heading.closest("[data-guide-fold]");
    if (fold) fold.lastElementChild?.append(slot);
    else {
      let end: Element = heading;
      while (end.nextElementSibling && !end.nextElementSibling.matches("h2,h3")) end = end.nextElementSibling;
      end.after(slot);
    }
    setReturnPoint({ slot, source });
    requestAnimationFrame(() => {
      const target = heading.querySelector("button") ?? heading;
      target.tabIndex = target === heading ? -1 : 0;
      target.focus({ preventScroll: true });
      heading.scrollIntoView({ block: "start" });
    });
  }

  if (!open) {
    return (
      <div data-block-id={blockId ?? undefined}>
        <Button type="button" variant="outline" onClick={() => setOpened(true)}>
          <Hand className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
          {label}
        </Button>
      </div>
    );
  }
  const title = tool?.title ?? (mobile ? label.replace(/^직접 해 보기:\s*/u, "") : label);
  const count = tool?.missions.filter(mission => completed.includes(mission.id)).length;
  const progress = tool?.missions.length ? `과제 ${count}/${tool.missions.length}` : "";
  const announcement = showSharing ? (notice ? "해 봄 · 연습 기록은 Stann도 봅니다." : "연습 기록은 Stann도 봅니다.") : notice;
  const enter = () => { setOpened(true); stage.enter(); };
  const dismissNotice = () => { if (mobile && notice) setNotice(""); };
  return (
    <div data-block-id={blockId ?? undefined} className="min-w-0 scroll-mt-[var(--guide-top)]"
      onPointerDownCapture={dismissNotice} onKeyDownCapture={dismissNotice}>
      {mobile && <div className="flex items-center gap-3 bg-panel p-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold text-foreground">{title}</h3>
          {progress && <p className="text-ui text-secondary-foreground tabular-nums">{progress}</p>}
        </div>
        <Button type="button" ref={trigger} aria-haspopup="dialog" size="touch" onClick={enter}>실습 열기</Button>
      </div>}
      <GuideStage stage={stage} title={title} progress={progress} settings={!!tool?.ownsMissionList}
        notice={announcement} fallback={tool?.missions.find(item => !completed.includes(item.id))?.text ?? (progress ? "모든 과제를 마쳤습니다." : undefined)}>
        {!mobile && <div className="flex min-h-9 items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-base font-semibold text-foreground">
            <Hand className="size-4" strokeWidth={1.6} aria-hidden="true" />
            {title}
          </h3>
          {expanded ? null : <Button type="button" variant="ghost" onClick={() => setOpened(false)}>접기</Button>}
        </div>}
        {tool ? (
          <>
            {!tool.ownsMissionList && tool.missions.length > 0 ? <StageSheet name="settings" title="과제"><ul aria-label="과제" className="flex flex-wrap gap-x-5 gap-y-1.5">
              {tool.missions.map((mission) => {
                const done = completed.includes(mission.id);
                const title = missionExplanation(mission.id, headings);
                return (
                  <li key={mission.id} className={cn("flex items-start gap-1.5 text-ui", done ? "text-foreground" : "text-secondary-foreground")}>
                    <span className={cn(title && "touch:mt-3.5", "mt-[3px] inline-flex size-4 shrink-0 items-center justify-center", done ? "bg-primary text-primary-foreground" : "bg-muted")}>
                      {done ? <Check className="size-3" strokeWidth={2.4} aria-hidden="true" /> : null}
                    </span>
                    <span>{title ? (
                      <button type="button" className={cn("text-left underline underline-offset-4 touch:min-h-11", mobile && "min-h-11")}
                        aria-label={`${mission.text} · ${title} 설명 보기`}
                        onClick={(event) => showExplanation(title, event.currentTarget)}>
                        {mission.text}
                      </button>
                    ) : mission.text}{done ? <span className="sr-only"> (해 봄)</span> : null}</span>
                  </li>
                );
              })}
            </ul></StageSheet> : null}
            {(expanded || opened) && <tool.Component
              onMission={report}
              completed={completed}
              initial={tool.initial}
              storageKey={actorId ? `guide-tool:${actorId}:${toolId}` : undefined}
              onResult={finish}
              results={history}
              explainable={tool.missions.filter(({ id }) => missionExplanation(id, headings)).map(({ id }) => id)}
              onExplain={(id, source) => {
                const title = missionExplanation(id, headings);
                if (title) showExplanation(title, source);
              }}
            />}
            {!mobile && <div role="status" aria-live="polite" className="-mt-3 text-ui">
              {showSharing && <span className="block bg-foreground px-3 py-2 text-background">연습 기록은 Stann도 봅니다.</span>}
              {notice && <span className="block bg-foreground px-3 py-2 text-background">{notice}</span>}
            </div>}
            {returnPoint && createPortal(
              <Button type="button" variant="secondary" className="mt-3" onClick={() => {
                if (mobile) {
                  trigger.current?.scrollIntoView({ block: "center" });
                  enter();
                } else {
                  returnPoint.source.focus({ preventScroll: true });
                  returnPoint.source.closest("section")?.scrollIntoView({ block: "start" });
                }
                setReturnPoint(null);
              }}>실습으로 돌아가기</Button>,
              returnPoint.slot,
            )}
          </>
        ) : failed ? (
          <p role="alert" className="flex flex-wrap items-center gap-2 bg-muted px-3.5 py-2.5 text-ui text-foreground">
            도구를 불러오지 못했습니다.
            <Button type="button" variant="outline" size="sm" onClick={() => setFailed(false)}>다시 불러오기</Button>
          </p>
        ) : (
          <p role="status" className="bg-panel px-3.5 py-16 text-center text-ui text-muted-foreground">도구를 불러오는 중입니다.</p>
        )}
      </GuideStage>
    </div>
  );
}
