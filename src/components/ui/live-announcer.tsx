/**
 * @file src/components/ui/live-announcer.tsx
 * @description 저장·제출·추가가 끝났다는 한 줄 안내를 보조기기에 읽어 주는 공용 영역.
 * 앱 셸(AppShell)에 한 번만 두고, 화면은 `announce("제출했습니다")`만 부른다.
 * 영역은 늘 붙어 있고 글만 바꾼다(새로 붙인 live 영역은 읽지 않는 화면 낭독기가 있다).
 * 같은 문구를 연달아 알려도 다시 읽히게 한 번 비운 뒤 다음 프레임에 넣고, 잠시 뒤 지워 훑어 읽을 때 지난 안내가 남지 않게 한다.
 */
"use client";

import { useEffect, useState } from "react";

const CLEAR_AFTER_MS = 7_000;

type Listener = (message: string) => void;
const listeners = new Set<Listener>();

/** 보조기기에 한 줄을 알린다. 셸 밖(테스트 등)에서 영역이 없으면 아무것도 하지 않는다. */
export function announce(message: string) {
  const text = message.trim();
  if (!text) return;
  for (const listener of listeners) listener(text);
}

export function LiveAnnouncer() {
  const [message, setMessage] = useState("");
  useEffect(() => {
    let frame = 0;
    let timer = 0;
    const listener: Listener = (next) => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      setMessage("");
      frame = window.requestAnimationFrame(() => {
        setMessage(next);
        timer = window.setTimeout(() => setMessage(""), CLEAR_AFTER_MS);
      });
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, []);
  return (
    <div role="status" aria-live="polite" aria-atomic="true" className="sr-only" data-live-announcer="">
      {message}
    </div>
  );
}
