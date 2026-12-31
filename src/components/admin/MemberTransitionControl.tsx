"use client";

import { useState, useTransition } from "react";
import { useProgressRouter } from "@/components/app-shell/NavigationProgress";
import { Button } from "@/components/ui/button";
import { ConfirmPanel, useConfirmAction } from "@/components/ui/confirm-action";
import { ErrorText } from "@/components/ui/error-text";
import { changeMemberStatus, getMemberTransitionCounts, type MemberTransition } from "@/lib/actions/students";
import { ACCOUNT_ACTION_BUTTON_CLASS } from "./OneTimeSecret";

const choices = {
  ACTIVE: ["finish"],
  ARCHIVED: ["join"],
  COMMUNITY: ["resume", "archive"],
} as const;
const labels = {
  finish: "커뮤니티 멤버로 전환",
  join: "커뮤니티 멤버로 전환",
  resume: "수강 재개",
  archive: "수강 종료",
};

export function MemberTransitionControl({ studentId, name, from }: {
  studentId: string;
  name: string;
  from: keyof typeof choices;
}) {
  const router = useProgressRouter();
  const confirm = useConfirmAction<MemberTransition>();
  const [counts, setCounts] = useState<Awaited<ReturnType<typeof getMemberTransitionCounts>>>();
  const [remove, setRemove] = useState(true);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const [pending, start] = useTransition();
  const transition = confirm.value;

  async function request(button: HTMLButtonElement, choice: MemberTransition) {
    if (checking || pending) return;
    setError("");
    setChecking(true);
    try {
      const next = await getMemberTransitionCounts(studentId);
      if (!button.isConnected) return;
      setCounts(next);
      setRemove(next.upcoming > 0 && choice !== "resume");
      confirm.request(button, choice);
    } catch {
      setError("남은 레슨과 과제 수를 확인하지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setChecking(false);
    }
  }

  function apply(choice: MemberTransition) {
    start(async () => {
      try {
        const result = await changeMemberStatus(studentId, choice, remove);
        if (!result.ok) return setError(result.error);
        const prefix = choice === "resume" ? "" : choice === "archive" ? "archived/" : "members/";
        router.replace(`/dashboard/admin/students/${prefix}${encodeURIComponent(studentId)}`);
      } catch {
        setError("상태를 바꾸지 못했습니다. 새로 고쳐 주세요.");
      }
    });
  }

  return (
    <div className="order-5 mt-3 flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {choices[from].map((choice) => (
          <Button key={choice} type="button" variant="outline" className={ACCOUNT_ACTION_BUTTON_CLASS}
            disabled={pending || checking} aria-expanded={transition === choice} onClick={(event) => void request(event.currentTarget, choice)}>
            {labels[choice]}
          </Button>
        ))}
      </div>
      {transition && counts ? (
        <ConfirmPanel confirm={confirm} tone="neutral" pending={pending}
          message={<>
            {name}님의 {transition === "resume" ? "수강을 재개할까요? 레슨과 과제, 질문을 다시 이용할 수 있습니다."
              : transition === "archive" ? "커뮤니티 이용을 종료할까요? 기록은 남고 로그인은 차단됩니다."
                : "계정을 커뮤니티 멤버로 바꿀까요? 커뮤니티와 지난 기록은 계속 볼 수 있습니다. 가이드는 닫히고 선택한 페이지 목록은 남습니다."}
          </>}
          detail={<div className="flex flex-col gap-1 text-ui">
            <p>예정 레슨 {counts.upcoming}개 · 아직 안 낸 과제 {counts.open}개</p>
            {transition !== "resume" && counts.upcoming > 0 ? (
              <label className="flex min-h-11 items-center gap-2 bg-row px-3">
                <input type="checkbox" checked={remove} disabled={pending} onChange={(event) => setRemove(event.target.checked)} />
                예정 레슨도 지우기 (그룹레슨은 본인 것만)
              </label>
            ) : null}
          </div>}
          confirmLabel={labels[transition]} pendingLabel="변경 중…" onConfirm={() => apply(transition)} />
      ) : null}
      {error ? <ErrorText role="alert">{error}</ErrorText> : null}
    </div>
  );
}
