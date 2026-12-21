"use client";

import { useActionState, useCallback, useEffect, useImperativeHandle, useRef, useState, useTransition, useId, type Ref } from "react";
import { CalendarSync } from "lucide-react";
import type { AccountDialogHandle } from "@/components/auth/LocalDraftManager";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  connectExternalCalendar,
  disconnectExternalCalendar,
  getExternalCalendarConnectionSummary,
  type ExternalCalendarMutationState,
} from "@/lib/actions/externalCalendars";
import type { ExternalCalendarConnectionSummary } from "@/lib/external-calendar";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";

/**
 * 레슨 캘린더 가져오기(IA-02 이름 한 벌의 ②): 학생이 붙인 Google·iCloud iCal 주소를 읽기 전용으로 포탈 캘린더에 함께 보인다.
 * 연결 form은 계정 메뉴 "캘린더 연결" 대화상자(IA-05)와 캘린더 아래 한 줄 안내의 "연결"이 같은 대화상자로 연다.
 */
export function ExternalCalendarConnection({
  connection,
  onChanged,
  autoFocus = false,
  className,
}: {
  connection: ExternalCalendarConnectionSummary;
  /** 대화상자 안에서는 상태를 읽은 뒤 나타나므로 주소 입력칸으로 초점을 옮긴다. */
  autoFocus?: boolean;
  /** 연결·해제가 끝난 뒤(화면 새로 고침과 함께) 부르는 쪽이 상태를 다시 읽는다. */
  onChanged?: () => void;
  className?: string;
}) {
  const helpId = useId();
  const urlId = useId();
  const errorId = useId();
  const router = useRouter();
  // form action은 결과와 무관하게 uncontrolled 입력을 비우므로, 거부된 주소를 고쳐 다시 시도할 수 있게 값을 제어한다.
  const [url, setUrl] = useState("");
  const [state, formAction, pending] = useActionState<ExternalCalendarMutationState, FormData>(
    async (previous, data) => {
      try {
        const result = await connectExternalCalendar(previous, data);
        if (result.success) setUrl("");
        return result;
      } catch {
        return { error: "연결 결과를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요." };
      }
    },
    {},
  );
  const [disconnecting, startDisconnect] = useTransition();
  const [disconnectError, setDisconnectError] = useState<string | null>(null);

  useEffect(() => {
    if (!state.success) return;
    router.refresh();
    onChanged?.();
  }, [router, state.success, onChanged]);

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <p id={helpId} className="text-ui text-secondary-foreground">
        레슨 일정이 있는 Google 캘린더의 iCal 주소(공개 또는 비공개)나 iCloud 공개 캘린더 주소를 붙여 넣으세요. 읽기 전용이며, 비공개 주소는 암호화해 저장하고 다시 보여 주지 않습니다.
      </p>

      {connection.connected ? (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-panel py-1 pl-3.5 pr-1">
          <span className="text-ui text-foreground">{connection.label} 연결됨</span>
          <Button
            type="button"
            variant="outline"
            className="h-11 rounded-touch md:h-8 md:rounded-md"
            pending={disconnecting}
            onClick={() => startDisconnect(async () => {
              setDisconnectError(null);
              try {
                await disconnectExternalCalendar();
                router.refresh();
                onChanged?.();
              } catch {
                setDisconnectError("레슨 캘린더 연결을 해제하지 못했습니다. 잠시 후 다시 시도해 주세요.");
              }
            })}
          >
            연결 해제
          </Button>
        </div>
      ) : null}
      {connection.connected ? (
        <span className="text-xs text-muted-foreground" role="status" aria-live="polite">
          {disconnecting ? "연결을 해제하는 중입니다." : "다른 캘린더로 바꾸려면 아래에 새 주소를 넣으세요."}
        </span>
      ) : null}
      {disconnectError ? (
        <p className="text-xs text-destructive" role="alert" aria-live="assertive" aria-atomic="true">
          {disconnectError}
        </p>
      ) : null}

      <form action={formAction} className="flex gap-2" aria-describedby={helpId} aria-busy={pending}>
        <div className="min-w-0 flex-1">
          <label className="sr-only" htmlFor={urlId}>레슨 캘린더 주소</label>
          <Input id={urlId} autoFocus={autoFocus} name="url" type="url" required aria-required="true" disabled={pending} value={url} onChange={(event) => setUrl(event.target.value)} aria-invalid={Boolean(state.error) && !pending} aria-describedby={state.error ? `${helpId} ${errorId}` : helpId} placeholder="https://…/basic.ics" className="font-mono md:text-xs" />
        </div>
        <Button type="submit" className="h-11 shrink-0 rounded-touch px-3.5 md:h-9 md:rounded-md" disabled={pending}>
          {pending ? "확인 중" : connection.connected ? "교체" : "연결"}
        </Button>
      </form>
      {state.error ? <p id={errorId} className="text-xs text-destructive" role="alert" aria-live="assertive" aria-atomic="true">{state.error}</p> : null}
      {state.success ? <p className="text-xs text-success" role="status" aria-live="polite" aria-atomic="true">{state.success}</p> : null}
    </div>
  );
}

type LoadState = { kind: "loading" } | { kind: "error" } | { kind: "ready"; connection: ExternalCalendarConnectionSummary };

/**
 * 계정 메뉴 "캘린더 연결"(IA-05)과 캘린더 아래 안내가 여는 대화상자(캔버스 AccountDialogs 모양).
 * `connection`을 주지 않으면 열 때 본인 연결 상태를 서버에서 읽는다(학생 본인 것만 읽는 조회).
 */
export function ExternalCalendarDialog({
  connection,
  controlRef,
}: {
  connection?: ExternalCalendarConnectionSummary;
  controlRef?: Ref<AccountDialogHandle>;
}) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState<LoadState>({ kind: "loading" });
  const loadRef = useRef(0);

  const load = useCallback(() => {
    if (connection) return;
    const request = ++loadRef.current;
    void getExternalCalendarConnectionSummary().then(
      (summary) => { if (loadRef.current === request) setLoaded({ kind: "ready", connection: summary }); },
      () => { if (loadRef.current === request) setLoaded({ kind: "error" }); },
    );
  }, [connection]);

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen && !connection) {
      setLoaded({ kind: "loading" });
      load();
    }
  };
  useImperativeHandle(controlRef, () => ({ open: () => handleOpenChange(true) }));

  const current = connection ?? (loaded.kind === "ready" ? loaded.connection : null);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="md:max-w-lg">
        <DialogHeader>
          <DialogTitle>레슨 캘린더 가져오기</DialogTitle>
          <DialogDescription>내 레슨 캘린더를 연결하면 포탈 캘린더에 레슨이 함께 보입니다.</DialogDescription>
        </DialogHeader>
        {current ? (
          <ExternalCalendarConnection
            key={`${current.connected}:${current.provider ?? "NONE"}`}
            connection={current}
            onChanged={connection ? undefined : load}
            // 상태를 읽은 뒤 나타나는 form만 입력칸으로 초점을 옮긴다. 처음부터 있으면 대화상자가 첫 칸에 초점을 두고 닫을 때 연 키로 돌려준다.
            autoFocus={!connection}
          />
        ) : loaded.kind === "error" ? (
          <p role="alert" className="rounded-md bg-destructive-muted px-3 py-2.5 text-ui text-destructive">
            연결 상태를 확인하지 못했습니다. 잠시 후 다시 열어 주세요.
          </p>
        ) : (
          <p role="status" className="text-ui text-muted-foreground">연결 상태를 확인하는 중입니다.</p>
        )}
        <div className="flex justify-end pt-2">
          <DialogClose asChild>
            <Button type="button" variant="outline" className="h-11 flex-auto rounded-touch text-body md:h-8 md:flex-none md:rounded-md md:text-ui">
              닫기
            </Button>
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * 캘린더 화면 아래 한 줄(IA-05): 연결 전에는 "연결하면 여기 함께 보입니다 → 연결", 연결 뒤에는 작은 상태 표시와 변경 키만 둔다.
 */
export function ExternalCalendarNotice({
  connection,
  className,
}: {
  connection: ExternalCalendarConnectionSummary;
  className?: string;
}) {
  const dialogRef = useRef<AccountDialogHandle>(null);
  return (
    <div className={cn("flex min-h-11 flex-wrap items-center gap-x-1 text-xs text-muted-foreground", className)}>
      <p className="flex min-w-0 items-center gap-2">
        <CalendarSync className="size-3.5 shrink-0" strokeWidth={1.6} aria-hidden="true" />
        {connection.connected
          ? <span className="truncate">{connection.label} 함께 보는 중</span>
          : <span>레슨 캘린더를 연결하면 여기 함께 보입니다.</span>}
      </p>
      <button
        type="button"
        onClick={() => dialogRef.current?.open()}
        aria-label={connection.connected ? "레슨 캘린더 연결 변경" : "레슨 캘린더 연결"}
        className="flex h-11 shrink-0 items-center rounded-touch px-3 text-ui font-medium text-foreground hover:bg-plate-key focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-8 md:rounded-md"
      >
        {connection.connected ? "변경" : "연결 →"}
      </button>
      <ExternalCalendarDialog connection={connection} controlRef={dialogRef} />
    </div>
  );
}
