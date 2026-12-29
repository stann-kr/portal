"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Hand } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { GUIDE_TOOLS } from "./tools/registry";
import type { GuideTool } from "./tools/types";

/** 본문의 도구 자리. 레슨 보기는 바로 펼치고, 문서 보기는 누르면 그 자리에서 펼친다. */
export function GuideToolHost({ toolId, label, blockId, expanded, completed, onMission }: {
  toolId: string;
  label: string;
  blockId: string | null;
  expanded: boolean;
  completed: readonly string[];
  onMission: (toolId: string, missionId: string) => void;
}) {
  const [opened, setOpened] = useState(false);
  const [tool, setTool] = useState<GuideTool | null>(null);
  const [failed, setFailed] = useState(false);
  const open = expanded || opened;

  useEffect(() => {
    if (!open || tool || failed) return;
    let current = true;
    GUIDE_TOOLS[toolId]?.().then(
      (loaded) => { if (current) setTool(loaded); },
      () => { if (current) setFailed(true); },
    );
    return () => { current = false; };
  }, [open, tool, failed, toolId]);

  const report = useCallback((missionId: string) => onMission(toolId, missionId), [onMission, toolId]);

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
  return (
    <section aria-label={tool?.title ?? label} data-block-id={blockId ?? undefined} className="flex min-w-0 flex-col gap-3">
      <div className="flex min-h-9 items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-base font-semibold text-foreground">
          <Hand className="size-4" strokeWidth={1.6} aria-hidden="true" />
          {tool?.title ?? label}
        </h3>
        {expanded ? null : <Button type="button" variant="ghost" onClick={() => setOpened(false)}>접기</Button>}
      </div>
      {tool ? (
        <>
          {tool.missions.length > 0 ? <ul aria-label="과제" className="flex flex-wrap gap-x-5 gap-y-1.5">
            {tool.missions.map((mission) => {
              const done = completed.includes(mission.id);
              return (
                <li key={mission.id} className={cn("flex items-start gap-1.5 text-ui", done ? "text-foreground" : "text-secondary-foreground")}>
                  <span className={cn("mt-[3px] inline-flex size-4 shrink-0 items-center justify-center", done ? "bg-primary text-primary-foreground" : "bg-muted")}>
                    {done ? <Check className="size-3" strokeWidth={2.4} aria-hidden="true" /> : null}
                  </span>
                  <span>{mission.text}{done ? <span className="sr-only"> (해 봄)</span> : null}</span>
                </li>
              );
            })}
          </ul> : null}
          <tool.Component onMission={report} completed={completed} initial={tool.initial} />
        </>
      ) : failed ? (
        <p role="alert" className="flex flex-wrap items-center gap-2 bg-muted px-3.5 py-2.5 text-ui text-foreground">
          도구를 불러오지 못했습니다.
          <Button type="button" variant="outline" size="sm" onClick={() => setFailed(false)}>다시 불러오기</Button>
        </p>
      ) : (
        <p role="status" className="bg-panel px-3.5 py-16 text-center text-ui text-muted-foreground">도구를 불러오는 중입니다.</p>
      )}
    </section>
  );
}
