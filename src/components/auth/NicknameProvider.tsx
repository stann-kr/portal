"use client";

import { createContext, useCallback, useContext, useEffect, useId, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { saveNickname } from "@/lib/actions/nickname";

const NicknamePending = createContext(false);
export const useNicknamePending = () => useContext(NicknamePending);

const OpenNickname = createContext<(() => void) | null>(null);
export const useOpenNickname = () => useContext(OpenNickname);

/** 데스크톱 계정 줄과 모바일 서랍이 창 하나를 공유한다. 학생 시선에는 붙이지 않는다. */
export function NicknameProvider({ ownerId, nickname, children }: {
  ownerId: string;
  nickname: string | null;
  children: ReactNode;
}) {
  const key = `portal:nickname-dismissed:${ownerId}`;
  const [dismissed, setDismissed] = useState(() => {
    try { return typeof window !== "undefined" && !!window.sessionStorage.getItem(key); }
    catch { return false; }
  });
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(nickname ?? "");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const id = useId();
  const show = useCallback(() => {
    setValue(nickname ?? "");
    setError("");
    setOpen(true);
  }, [nickname]);

  useEffect(() => {
    if (nickname !== null || dismissed) return;
    const observer = new MutationObserver(tryOpen);
    function tryOpen() {
      if (document.querySelector('[role="dialog"], [role="alertdialog"], dialog[open], [role="menu"]')) return;
      observer.disconnect();
      show();
    }
    // 첫 렌더에 함께 열리는 창이 있으면 닫힌 뒤에만 묻는다.
    const frame = requestAnimationFrame(() => {
      observer.observe(document.body, { childList: true, subtree: true });
      tryOpen();
    });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [dismissed, nickname, show]);

  function close() {
    if (nickname === null) {
      setDismissed(true);
      try { window.sessionStorage.setItem(key, "1"); } catch { /* 이 화면에서는 닫힌 채로 둔다. */ }
    }
    setOpen(false);
  }

  function save(next: string) {
    startTransition(async () => {
      try {
        const result = await saveNickname(next);
        if ("error" in result) return setError(result.error);
        close();
        router.refresh();
      } catch {
        setError("저장하지 못했습니다. 다시 시도해 주세요.");
      }
    });
  }

  return (
    <OpenNickname.Provider value={show}>
      <NicknamePending.Provider value={open || (nickname === null && !dismissed)}>{children}</NicknamePending.Provider>
      <Dialog open={open} onOpenChange={(next) => { if (!next && !pending) close(); }}>
        <DialogContent dismissible={!pending}>
          <DialogHeader>
            <DialogTitle>활동명</DialogTitle>
            <DialogDescription>커뮤니티에서 다른 레슨생에게 이 이름으로 보입니다. Stann에게는 실명도 함께 보입니다.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(event) => { event.preventDefault(); if (value.trim() && !pending) save(value); }}>
            <label htmlFor={id} className="text-ui font-medium">활동명(DJ 이름) · 1~20자</label>
            <Input id={id} className="mt-1.5" autoComplete="nickname"
              value={value} disabled={pending} aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined}
              onChange={(event) => { setValue(event.target.value); setError(""); }} />
            {error ? <p id={`${id}-error`} role="alert" className="mt-2 text-ui text-destructive">{error}</p> : null}
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <Button type="button" variant="secondary" disabled={pending} onClick={() => save("")}>실명 그대로 쓰기</Button>
              <Button type="submit" pending={pending} disabled={!value.trim()}>저장</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </OpenNickname.Provider>
  );
}
