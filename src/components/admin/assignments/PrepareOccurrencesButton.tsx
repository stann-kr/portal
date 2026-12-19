"use client";

import { useId, useState, useTransition } from "react";
import { useTabRefresh } from "@/components/app-shell/tabs/tab-location";
import { Button } from "@/components/ui/button";
import { prepareAssignmentOccurrences } from "@/lib/actions/admin-assignments";

/**
 * 정기 과제의 아직 없는 회차를 지금 만든다. 작업 탭 화면은 조회 중에 회차를 만들지 않으므로(읽기 전용 재조회),
 * 이번 회차가 목록에 안 보일 때 누른다. 진행 중인 정기 과제가 있을 때만 화면이 이 줄을 둔다.
 */
export function PrepareOccurrencesButton({ studentId }: { studentId?: string | null }) {
  const refresh = useTabRefresh();
  const [result, setResult] = useState<"success" | "error" | null>(null);
  const [pending, startTransition] = useTransition();
  const helpId = useId();

  const prepare = () => {
    setResult(null);
    startTransition(async () => {
      try {
        if (await prepareAssignmentOccurrences(studentId)) {
          setResult("success");
          refresh();
          return;
        }
      } catch {
        setResult("error");
        return;
      }
      setResult("error");
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3.5 py-2.5">
      <Button type="button" variant="outline" size="sm" onClick={prepare} disabled={pending} className="max-md:h-11" aria-describedby={helpId}>
        {pending ? "회차 만드는 중…" : "이번 회차 만들기"}
      </Button>
      <p id={helpId} className="text-xs text-muted-foreground">
        정기 과제의 이번 회차가 아래 목록에 아직 없을 때 누릅니다. 이미 있는 회차는 그대로 둡니다.
      </p>
      {result === "success" ? <p role="status" className="text-ui text-secondary-foreground">이번 회차를 확인했습니다.</p> : null}
      {result === "error" ? <p role="alert" className="text-ui text-destructive">회차를 만들지 못했습니다. 다시 시도해 주세요.</p> : null}
    </div>
  );
}
