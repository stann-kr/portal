"use client";

import { useEffect, useId, useImperativeHandle, useRef, useState, useTransition, type Ref } from "react";
import type { AccountDialogHandle } from "@/components/auth/LocalDraftManager";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  clearAuthenticatedDeletedAccountLocalState,
  clearDeletedAccountLocalState,
  createEphemeralAccountCleanupTokenDigest,
  registerAccountCleanupToken,
  requestAccountCleanupStatus,
} from "@/lib/account-cleanup-client";
import { deleteOwnAccount } from "@/lib/actions/accountPrivacy";
import { ACCOUNT_DELETION_CONFIRMATION } from "@/lib/account-privacy-policy";
import { createSecureUuid } from "@/lib/secure-uuid";

type RegistrationState =
  | { status: "idle" | "pending" }
  | { status: "ready"; tokenDigest: string; persistent: boolean }
  | { status: "error" };

type MaybePromise<T> = T | Promise<T>;

type AccountDeletionControlDependencies = {
  registerPersistentToken: typeof registerAccountCleanupToken;
  createEphemeralToken: typeof createEphemeralAccountCleanupTokenDigest;
  requestCleanupStatus: typeof requestAccountCleanupStatus;
  deleteAccount: typeof deleteOwnAccount;
  clearLocalState: (
    ...args: Parameters<typeof clearDeletedAccountLocalState>
  ) => MaybePromise<Awaited<ReturnType<typeof clearDeletedAccountLocalState>>>;
  clearAuthenticatedLocalState: (
    ...args: Parameters<typeof clearAuthenticatedDeletedAccountLocalState>
  ) => MaybePromise<
    Awaited<ReturnType<typeof clearAuthenticatedDeletedAccountLocalState>>
  >;
  finishSession: (target: string) => Promise<void>;
  createOperationId: () => string;
};

function createOperationId(): string {
  return createSecureUuid();
}

async function finishDeletedAccountSession(target: string): Promise<void> {
  try {
    const { signOut } = await import("next-auth/react");
    await signOut({ redirectTo: target });
  } catch {
    window.location.assign(target);
  }
}

const DEFAULT_ACCOUNT_DELETION_DEPENDENCIES: AccountDeletionControlDependencies = {
  registerPersistentToken: registerAccountCleanupToken,
  createEphemeralToken: createEphemeralAccountCleanupTokenDigest,
  requestCleanupStatus: requestAccountCleanupStatus,
  deleteAccount: deleteOwnAccount,
  clearLocalState: clearDeletedAccountLocalState,
  clearAuthenticatedLocalState: clearAuthenticatedDeletedAccountLocalState,
  finishSession: finishDeletedAccountSession,
  createOperationId,
};

// 캔버스 AccountDialogs "계정 삭제 · 학생"·"2단계": 12px 라벨, 오른쪽 정렬 32px 버튼.
// 좁은 화면 시트는 긴 버튼 문구가 잘리지 않게 전체 폭 44px 버튼을 쌓고, 위험 행동을 위에 둔다.
const LABEL_CLASS = "text-body text-secondary-foreground md:text-xs";
const FOOTER_CLASS = "flex flex-col-reverse gap-2 md:flex-row md:justify-end";
const FOOTER_BUTTON_CLASS = "h-11 w-full rounded-touch text-body md:fine-hover:h-8 md:w-auto md:rounded-md md:text-ui";

export function AccountDeletionControl({
  ownerId,
  controlRef,
  hideTrigger,
}: {
  ownerId: string;
  controlRef?: Ref<AccountDialogHandle>;
  hideTrigger?: boolean;
}) {
  return (
    <AccountDeletionControlImpl
      ownerId={ownerId}
      dependencies={DEFAULT_ACCOUNT_DELETION_DEPENDENCIES}
      controlRef={controlRef}
      hideTrigger={hideTrigger}
    />
  );
}

export function AccountDeletionControlImpl({
  ownerId,
  dependencies,
  initialFormValues,
  controlRef,
  hideTrigger = false,
}: {
  ownerId: string;
  dependencies: AccountDeletionControlDependencies;
  controlRef?: Ref<AccountDialogHandle>;
  hideTrigger?: boolean;
  /** DOM 격리 테스트에서만 초기 controlled value를 주입한다. */
  initialFormValues?: { password: string; confirmation: string };
}) {
  const statusId = useId();
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState(initialFormValues?.password ?? "");
  const [confirmation, setConfirmation] = useState(
    initialFormValues?.confirmation ?? "",
  );
  const [operationId, setOperationId] = useState("");
  const [registration, setRegistration] = useState<RegistrationState>({
    status: "idle",
  });
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();
  const passwordRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    // pending 상태와 안내 문구는 대화상자를 여는 이벤트에서 함께 설정한다.
    void dependencies.registerPersistentToken(ownerId).then(async (persistentResult) => {
      if (!active) return;
      const persistent = persistentResult.ok;
      // 등록 quota·일시 오류가 self-delete 자체를 막지 않게 한다. memory-only
      // digest는 비밀번호 검증 뒤 삭제 transaction의 job에만 기록된다.
      const result = persistentResult.ok
        ? persistentResult
        : dependencies.createEphemeralToken();
      if (!active) return;
      if (result.ok) {
        setRegistration({
          status: "ready",
          tokenDigest: result.tokenDigest,
          persistent,
        });
        setMessage(
          persistent
            ? "이 기기의 정리 신호를 등록했습니다."
            : "지속 정리 신호를 등록하지 못해 이 화면에만 유효한 삭제 신호를 준비했습니다.",
        );
      } else {
        setRegistration({ status: "error" });
        setMessage("이 기기의 정리 신호를 등록하지 못했습니다. 연결을 확인하고 다시 열어 주세요.");
      }
    });
    return () => {
      active = false;
    };
  }, [dependencies, open, ownerId]);

  useEffect(() => {
    if (confirming) passwordRef.current?.focus();
  }, [confirming]);

  const reset = () => {
    setConfirming(false);
    setPassword("");
    setConfirmation("");
    setOperationId("");
    setRegistration({ status: "idle" });
    setMessage("");
  };

  const beginConfirmation = () => {
    if (registration.status !== "ready") return;
    try {
      setOperationId(dependencies.createOperationId());
      setConfirming(true);
      setMessage("현재 비밀번호와 확인 문구를 입력해야 삭제 요청을 실행합니다.");
    } catch {
      setMessage("안전한 삭제 요청을 만들지 못했습니다. 브라우저를 새로고침해 주세요.");
    }
  };

  const submit = () => {
    if (registration.status !== "ready" || !operationId) return;
    setMessage("계정 데이터 삭제를 요청하고 있습니다. 창을 닫지 마세요.");
    startTransition(async () => {
      const finishDeletion = async () => {
        const localCleanup = await (registration.persistent
          ? dependencies.clearLocalState(ownerId, registration.tokenDigest)
          : dependencies.clearAuthenticatedLocalState(ownerId));
        const localCleanupSucceeded = localCleanup.success;
        const target = localCleanupSucceeded
          ? "/login?accountDeleted=1"
          : registration.persistent
            ? "/login?accountDeleted=1&deviceCleanup=pending"
            : "/login?accountDeleted=1&deviceCleanup=manual";
        setMessage(
          localCleanupSucceeded
            ? "포탈 원문과 이 기기에 확인된 계정 데이터를 삭제했습니다. 관리되는 첨부 파일 정리는 백그라운드에서 재시도하며 로그아웃합니다."
            : registration.persistent
              ? "포탈 원문을 삭제했습니다. 이 기기 정리는 로그인 화면에서 다시 시도하며 로그아웃합니다."
              : "포탈 원문을 삭제했습니다. 브라우저 저장소에 접근할 수 없어 로그인 화면에서 수동 기기 정리를 안내합니다.",
        );
        await dependencies.finishSession(target);
      };

      let result: Awaited<ReturnType<typeof deleteOwnAccount>>;
      try {
        result = await dependencies.deleteAccount({
          password,
          confirmation,
          operationId,
          cleanupTokenDigest: registration.tokenDigest,
          useEphemeralCleanupDigest: !registration.persistent,
        });
      } catch {
        const status = await dependencies.requestCleanupStatus(
          registration.tokenDigest,
        );
        if (status.ok && status.status === "DELETED") {
          await finishDeletion();
          return;
        }
        setMessage(
          "삭제 요청 결과를 확인하지 못했습니다. 같은 삭제 버튼으로 동일 요청을 다시 확인해 주세요.",
        );
        return;
      }
      if (!result.success) {
        if (!result.reason) {
          const status = await dependencies.requestCleanupStatus(
            registration.tokenDigest,
          );
          if (status.ok && status.status === "DELETED") {
            await finishDeletion();
            return;
          }
        }
        setMessage(result.error);
        return;
      }
      await finishDeletion();
    });
  };

  const ready = registration.status === "ready";

  const handleOpenChange = (nextOpen: boolean) => {
    if (isPending) return;
    setOpen(nextOpen);
    if (nextOpen) {
      setRegistration({ status: "pending" });
      setMessage("이 기기의 계정 삭제 정리 신호를 등록하고 있습니다.");
    } else {
      reset();
    }
  };
  useImperativeHandle(controlRef, () => ({ open: () => handleOpenChange(true) }));

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {hideTrigger ? null : <DialogTrigger asChild>
        <button
          type="button"
          className="flex size-11 items-center justify-center rounded-touch text-destructive transition-colors hover:bg-destructive-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none md:size-8 md:rounded-md"
          aria-label="계정 삭제"
          title="계정 삭제"
        >
          <Trash2 className="size-4" strokeWidth={1.6} aria-hidden="true" />
        </button>
      </DialogTrigger>}
      <DialogContent dismissible={!isPending}>
        <DialogHeader>
          <DialogTitle>계정을 삭제할까요?</DialogTitle>
          {/* 2단계(캔버스 "계정 삭제 · 2단계")는 제목만 보이고, 설명은 보조기기에만 남긴다. */}
          <DialogDescription className={confirming ? "sr-only" : undefined}>
            계정과 포탈의 학습 기록, 문서, 댓글과 1:1 질문 원문은 복구할 수 없습니다.
            관리되는 첨부 파일은 비동기 저장소 정리 작업에 등록됩니다.
          </DialogDescription>
        </DialogHeader>

        {!confirming ? (
          <div className="flex flex-col gap-4">
            <ul className="flex list-disc flex-col gap-1 pl-[18px] text-ui text-secondary-foreground">
              <li>현재 세션과 이후의 모든 요청이 즉시 차단됩니다.</li>
              <li>정리 신호가 등록된 다른 기기는 다음 온라인 연결 때 해당 계정 초안을 삭제합니다.</li>
              <li>부활 방지 식별자는 최대 30일 보존 대상으로 분류됩니다.</li>
            </ul>
            <div className={FOOTER_CLASS}>
              <DialogClose asChild>
                <Button type="button" variant="outline" className={FOOTER_BUTTON_CLASS}>
                  취소
                </Button>
              </DialogClose>
              <Button
                type="button"
                variant="destructive"
                className={FOOTER_BUTTON_CLASS}
                disabled={!ready}
                aria-describedby={statusId}
                onClick={beginConfirmation}
              >
                {registration.status === "pending" ? "기기 확인 중" : "삭제 확인 단계로 이동"}
              </Button>
            </div>
          </div>
        ) : (
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${statusId}-password`} className={LABEL_CLASS}>
                  현재 비밀번호
                </label>
                <Input
                  ref={passwordRef}
                  id={`${statusId}-password`}
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  disabled={isPending}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${statusId}-confirmation`} className={LABEL_CLASS}>
                  확인을 위해 “{ACCOUNT_DELETION_CONFIRMATION}” 입력
                </label>
                <Input
                  id={`${statusId}-confirmation`}
                  type="text"
                  autoComplete="off"
                  value={confirmation}
                  disabled={isPending}
                  onChange={(event) => setConfirmation(event.target.value)}
                />
              </div>
            </div>
            <div className={FOOTER_CLASS}>
              <Button
                type="button"
                variant="outline"
                className={FOOTER_BUTTON_CLASS}
                disabled={isPending}
                onClick={() => setConfirming(false)}
              >
                이전
              </Button>
              <Button
                type="submit"
                variant="destructive-solid"
                className={FOOTER_BUTTON_CLASS}
                disabled={
                  isPending ||
                  !password ||
                  confirmation !== ACCOUNT_DELETION_CONFIRMATION
                }
                aria-describedby={statusId}
              >
                {isPending ? "삭제 중" : "계정 영구 삭제"}
              </Button>
            </div>
          </form>
        )}

        <p
          id={statusId}
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="mt-3 text-xs text-muted-foreground empty:mt-0"
        >
          {message}
        </p>
      </DialogContent>
    </Dialog>
  );
}
