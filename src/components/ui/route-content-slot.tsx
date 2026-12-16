"use client";

import { Suspense, useCallback, useState, useSyncExternalStore, type ReactNode } from "react";

/** 이동 중 Next가 앞 화면을 내리고 loading.tsx도 없이 주석만 남긴 경우를 구별한다. */
function hasPage(slot: HTMLElement) {
  for (const node of slot.childNodes) {
    if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) return true;
    if (node instanceof Element && !node.matches("script, style, link, template, [hidden], [data-route-gap], [data-route-chrome]")) return true;
  }
  return false;
}

/**
 * 서버에서 온 본문과 loading.tsx가 항상 우선이다. 내부 이동에서 둘 다 없는 동안만
 * 같은 fallback을 형제로 붙인다. 편집기 등 본문 안쪽의 변경에는 반응하지 않는다.
 * 셸이 본문 위에 두는 탭(data-route-chrome)은 화면이 아니므로 빈칸 판정에서 뺀다.
 */
export function RouteContentSlot({ className, fallback, children }: {
  className: string;
  fallback?: ReactNode;
  children: ReactNode;
}) {
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  const subscribe = useCallback((notify: () => void) => {
    if (!slot) return () => {};
    const observer = new MutationObserver(notify);
    observer.observe(slot, { childList: true });
    return () => observer.disconnect();
  }, [slot]);
  const empty = useSyncExternalStore(subscribe, () => slot !== null && !hasPage(slot), () => false);

  return (
    <div ref={fallback ? setSlot : undefined} className={className}>
      {children}
      {empty ? (
        <div data-route-gap="" className="contents">
          <Suspense fallback={null}>{fallback}</Suspense>
        </div>
      ) : null}
    </div>
  );
}
