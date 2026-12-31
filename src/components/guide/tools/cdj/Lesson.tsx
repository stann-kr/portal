import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useGuideStage } from "../../GuideStage";
import { cn } from "@/lib/utils";
import type { GuideToolProps } from "../types";
import type { Action, Deck } from "./deck";
import { inLevel, judge, levels, startRound, type Level, type Mission, type Round } from "./practice";

function first(level: Level, round: Round) {
  const list = inLevel(level);
  return list.find(m => !round.done.includes(m.id)) ?? list[0]!;
}

export function useLesson({ completed, onMission, onResult }: GuideToolProps) {
  const stage = useGuideStage();
  const rounds = useRef(new Map<Level, Round>());
  const [level, setLevel] = useState<Level>("basic");
  const [round, setRound] = useState(() => startRound(completed));
  const [mission, setMission] = useState<Mission>(() => first("basic", round).id);
  const list = inLevel(level);
  const active = list.find(m => m.id === mission)!;
  const done = round.done.includes(mission);
  const finished = list.every(m => round.done.includes(m.id));
  const next = levels[levels.findIndex(l => l.id === level) + 1];
  const upcoming = list.slice(list.indexOf(active) + 1).find(m => !round.done.includes(m.id));

  function choose(id: Level, selected?: Mission, restart = false) {
    const saved = rounds.current.get(id);
    const nextRound = restart ? startRound() : saved ? { ...saved, last: id === level ? saved.last : undefined,
      reason: undefined, evidence: id === level ? saved.evidence : {} } : startRound(completed);
    rounds.current.set(id, nextRound);
    setLevel(id);
    setRound(nextRound);
    setMission(selected ?? first(id, nextRound).id);
  }
  function pause() {
    const current = rounds.current.get(level);
    if (current) {
      const paused = { ...current, last: undefined, evidence: {}, reason: undefined };
      rounds.current.set(level, paused);
      setRound(paused);
    }
  }
  useEffect(() => {
    // 멈춘 덱도 탭을 떠난 시간은 세지 않는다.
    function hide() {
      if (!document.hidden && stage !== "closed") return;
      const current = rounds.current.get(level);
      if (current) rounds.current.set(level, { ...current, last: undefined });
    }
    hide();
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, [level, stage]);

  function act(before: Deck, action: Action, after: Deck) {
    // 한 번의 드래그나 길게 누르기에서 여러 입력이 한 렌더 사이에 들어올 수 있다.
    const current = rounds.current.get(level) ?? round;
    const update = judge(current, mission, before, action, after, performance.now());
    rounds.current.set(level, update.round);
    setRound(update.round);
    update.earned.forEach(id => onMission?.(id));
    if (update.result) onResult?.(update.result);
  }
  return { level, round, mission, list, active, done, finished, choose, act, pause,
    next: !finished ? { text: "다음 과제", go: () => choose(level, upcoming?.id) }
      : next ? { text: next.title + " 시작", go: () => choose(next.id) } : null };
}

export function MissionList({ lesson, onExplain, explainable }: Pick<GuideToolProps, "onExplain" | "explainable"> & {
  lesson: ReturnType<typeof useLesson>;
}) {
  const { level, list, round, mission, active, choose } = lesson;
  // 덱이 바로 보이도록 지금 과제 한 줄만 두고 나머지는 접는다.
  const [open, setOpen] = useState(false);
  const listId = useId();
  const explain = (m: typeof active) => onExplain && explainable?.includes(m.id) && <Button type="button" size="sm" variant="ghost" className="min-h-11 px-2 underline underline-offset-4"
    aria-label={m.text + " 설명 보기"} onClick={event => onExplain(m.id, event.currentTarget)}>설명 보기</Button>;
  return <>
    <div role="group" aria-label="과제 묶음" className="grid grid-cols-4 gap-0.5">
      {levels.map(l => <Button type="button" key={l.id} className="min-h-11 px-1" variant={l.id === level ? "default" : "secondary"}
        aria-pressed={l.id === level} onClick={() => choose(l.id)}>{l.title}</Button>)}
    </div>
    <div className="my-1 flex items-center gap-1 text-ui">
      <button type="button" aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)}
        className="flex min-h-11 flex-1 items-center gap-2 px-2 text-left focus-visible:outline-2 focus-visible:outline-ring">
        <ChevronDown className={cn("size-4 shrink-0", open && "rotate-180")} strokeWidth={1.6} aria-hidden="true" />
        <span className="shrink-0 text-secondary-foreground tabular-nums">과제 {list.filter(m => round.done.includes(m.id)).length}/{list.length} 완료</span>
        {!open && <span className="font-semibold text-foreground">{active.text}</span>}
      </button>
      {!open && explain(active)}
    </div>
    <ul id={listId} hidden={!open} aria-label="과제" className="mb-1 divide-y divide-border text-ui">
      {list.map(m => {
        const complete = round.done.includes(m.id);
        const selected = mission === m.id;
        return <li key={m.id} className={cn("flex items-center gap-1", selected && "bg-row")}>
          <button type="button" className={cn("flex min-h-11 flex-1 items-center gap-2 px-2 text-left focus-visible:outline-2 focus-visible:outline-ring",
            selected ? "font-semibold text-foreground" : "text-secondary-foreground")}
            aria-current={selected ? "step" : undefined} onClick={() => { choose(level, m.id); setOpen(false); }}>
            <span className={cn("inline-flex size-4 shrink-0 items-center justify-center", complete ? "bg-primary text-primary-foreground" : "bg-muted")}>
              {complete && <Check className="size-3" strokeWidth={2.4} aria-hidden="true" />}
            </span>
            <span>{m.text}{complete && <span className="sr-only"> (해 봄)</span>}</span>
          </button>
          {explain(m)}
        </li>;
      })}
    </ul>
  </>;
}
