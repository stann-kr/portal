"use client";

import { useState, useTransition } from "react";
import { useTabRefresh } from "@/components/app-shell/tabs/tab-location";
import { Button } from "@/components/ui/button";
import { prepareAssignmentOccurrences } from "@/lib/actions/admin-assignments";

export function PrepareOccurrencesButton({ studentId }: { studentId?: string | null }) {
  const refresh = useTabRefresh();
  const [result, setResult] = useState<"success" | "error" | null>(null);
  const [pending, startTransition] = useTransition();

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
    <div className="flex flex-wrap items-center gap-2 px-3 py-2">
      <Button type="button" variant="outline" size="sm" onClick={prepare} disabled={pending}>
        {pending ? "정기 회차 확인 중…" : "정기 회차 갱신"}
      </Button>
      {result === "success" ? <p role="status" className="text-ui text-secondary-foreground">정기 회차를 확인했습니다.</p> : null}
      {result === "error" ? <p role="alert" className="text-ui text-destructive">정기 회차를 확인하지 못했습니다. 다시 시도해 주세요.</p> : null}
    </div>
  );
}
