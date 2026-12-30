import { ChevronDown } from "lucide-react";
import { PRACTICE_TOOLS, RECENT_LIMIT, type GuidePractice, type PracticeEntry } from "@/lib/guide-practice";
import { formatKstDot } from "@/lib/kst-format";
import { cn } from "@/lib/utils";
import { ACCOUNT_BODY_CLASS } from "./StudentAccountLayout";

function LevelHistory({ title, rows }: { title: string; rows: PracticeEntry[] }) {
  const best = Math.min(...rows.filter((row) => row.passed).map((row) => row.seconds));
  const last = rows.slice(0, 10).reverse();
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 py-1">
      <div>
        <p>{title} · {Number.isFinite(best) ? "통과" : rows.length ? "미통과" : "시도 전"}</p>
        {rows.length > 0 && (
          <p className="text-muted-foreground tabular-nums">
            최근 {Math.min(rows.length, RECENT_LIMIT)}회{Number.isFinite(best) && ` · 최고 ${Number(best.toFixed(2))}초`}
          </p>
        )}
      </div>
      {last.length > 0 && (
        <span role="img" aria-label={`최근 ${last.length}회, 과거부터 ${last.map((row) => row.passed ? "통과" : "미통과").join(", ")}`}
          className="flex h-4 items-end gap-0.5">
          {last.map((row) => <span key={row.id} className={cn("w-1.5", row.passed ? "h-4 bg-primary" : "h-1 bg-muted-foreground")} />)}
        </span>
      )}
    </li>
  );
}

function StartDirection({ rows }: { rows: PracticeEntry[] }) {
  const offsets = rows.filter((row) => row.level !== "tempo").map((row) => row.detail.startOffsetPct)
    .filter(Number.isFinite).slice(0, 10);
  if (offsets.length < 3) return null;
  const mean = offsets.reduce((sum, value) => sum + value, 0) / offsets.length;
  return (
    <p className="text-secondary-foreground">
      최근 {offsets.length}회 첫 박은 {Math.abs(mean) < 0.05 ? "평균 차이가 없습니다." :
        `평균 한 박의 ${Math.abs(mean).toFixed(1)}%만큼 ${mean > 0 ? "빨랐습니다." : "늦었습니다."}`}
    </p>
  );
}

export function GuidePracticeSummary({ practice, referenceTime }: { practice: GuidePractice | null; referenceTime?: Date }) {
  if (!practice || (!practice.results.length && !practice.missions.length)) return (
    <p className={cn(ACCOUNT_BODY_CLASS, "text-ui text-muted-foreground")}>
      {practice ? "아직 연습 기록이 없습니다." : "연습 기록을 불러오지 못했습니다."}
    </p>
  );
  const last = Math.max(0, ...practice.results.map((r) => r.at), ...practice.missions.map((m) => m.at));
  const passed = (toolId: string) => new Set(practice.results.filter((r) => r.toolId === toolId && r.passed).map((r) => r.level)).size;
  return (
    <details className={cn(ACCOUNT_BODY_CLASS, "group text-ui")}>
      <summary className="flex w-full cursor-pointer list-none items-center gap-1.5 touch:min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <ChevronDown className="size-4 shrink-0 group-open:rotate-180" aria-hidden="true" />
        <span className="break-keep tabular-nums">
          <span className="sr-only">마지막 연습 </span>{last ? formatKstDot(last, { referenceTime }) : "날짜 미상"}
          {" · "}비트매칭 {passed("beatmatch")}/{PRACTICE_TOOLS.beatmatch.levels.length}<span className="sr-only">단계 통과</span>
          {" · "}CDJ {passed("cdj")}/{PRACTICE_TOOLS.cdj.levels.length}<span className="sr-only">묶음 완료</span>
        </span>
      </summary>
      {practice.results.length > 0 && (
        <p className="mt-2 text-muted-foreground">오른쪽이 최신 시도입니다. 긴 막대는 통과, 짧은 막대는 미통과입니다.</p>
      )}
      {Object.entries(PRACTICE_TOOLS).map(([toolId, tool]) => {
        const rows = practice.results.filter((r) => r.toolId === toolId);
        const done = new Set(practice.missions.filter((m) => m.toolId === toolId).map((m) => m.missionId));
        const remaining = tool.missions.filter((m) => !done.has(m.id));
        if (!tool.missions.length && !tool.levels.length) return null;
        return (
          <div key={toolId} className="mt-3 flex flex-col gap-1.5 border-t border-border pt-3">
            <h4 className="font-semibold">{tool.title}</h4>
            {tool.levels.length > 0 && (
              <ul>{tool.levels.map((level) => (
                <LevelHistory key={level.id} title={level.title} rows={rows.filter((row) => row.level === level.id)} />
              ))}</ul>
            )}
            {toolId === "beatmatch" && <StartDirection rows={rows} />}
            <p>과제 {tool.missions.length - remaining.length}/{tool.missions.length}</p>
            {remaining.length > 0 && (
              <ul aria-label={`${tool.title} · 남은 과제`} className="list-disc space-y-1 pl-4 text-secondary-foreground">
                {remaining.map((mission) => <li key={mission.id}>{mission.text}</li>)}
              </ul>
            )}
          </div>
        );
      })}
    </details>
  );
}
