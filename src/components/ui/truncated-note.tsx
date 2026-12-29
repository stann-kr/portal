import type { ReactNode } from "react";

/** 목록이 상한에서 실제로 잘렸을 때만 목록 끝에 두는 한 줄 안내. */
export function TruncatedNote({ children }: { children: ReactNode }) {
  return <p className="px-3.5 py-3 text-ui text-muted-foreground">{children}</p>;
}
