"use client";

import { useState, useTransition } from "react";
import { useTabRefresh } from "@/components/app-shell/tabs/tab-location";
import { useStudentView } from "@/components/student-view/StudentViewContext";
import { Button } from "@/components/ui/button";
import { ConfirmPanel, useConfirmAction } from "@/components/ui/confirm-action";
import { ErrorText } from "@/components/ui/error-text";
import { changeTrashedSurvey } from "@/lib/actions/surveys";

export function SurveyTrashActions({ id, version, responseCount }: { id: string; version: number; responseCount: number }) {
  const refresh = useTabRefresh();
  const confirm = useConfirmAction();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const disabled = useStudentView() !== null || pending;
  const run = (action: "restore" | "purge") => {
    if (disabled) return;
    setError(null);
    startTransition(async () => {
      try {
        const result = await changeTrashedSurvey(id, version, action);
        if (result.success) refresh();
        else setError(result.error);
      } catch {
        setError("설문 상태를 바꾸지 못했습니다. 다시 시도해 주세요.");
      }
    });
  };
  return (
    <div className="flex min-w-0 max-w-md flex-col items-start gap-3">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="max-md:h-11" disabled={disabled || confirm.isOpen}
          pending={pending && !confirm.isOpen} onClick={() => run("restore")}>되돌리기</Button>
        <Button type="button" variant="destructive" className="max-md:h-11" disabled={disabled}
          aria-expanded={confirm.isOpen} onClick={(event) => confirm.request(event.currentTarget)}>영구 삭제</Button>
      </div>
      {confirm.isOpen ? (
        <ConfirmPanel confirm={confirm} message={`받은 답 ${responseCount}개도 함께 지워집니다. 되돌릴 수 없습니다.`}
          confirmLabel="영구 삭제" pending={pending} onConfirm={() => run("purge")} />
      ) : null}
      {error ? <ErrorText role="alert">{error}</ErrorText> : null}
    </div>
  );
}
