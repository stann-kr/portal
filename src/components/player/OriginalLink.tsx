import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";

/** 플레이어가 실패했을 때 안내 문구 안에서 원본으로 가는 링크. 평소 원본 열기는 화면 머리가 맡는다. */
export function OriginalLink({ url }: { url: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 touch:min-h-11 rounded-sm text-secondary-foreground underline underline-offset-[3px] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      원본 링크
      <ExternalLink className="size-3" strokeWidth={1.8} aria-hidden="true" />
    </a>
  );
}

/** 오류 원인을 추정하지 않고 두 플레이어 모두 같은 복구 경로를 안내한다. */
export function PlaybackError({ url, onRetry }: { url: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start justify-center gap-2 bg-sidebar px-5 py-4 text-ui md:rounded-lg md:border md:border-border md:px-4">
      <p>재생할 수 없습니다. 다시 불러오거나 <OriginalLink url={url} />에서 확인하세요.</p>
      <Button type="button" variant="outline" onClick={onRetry}>플레이어 다시 불러오기</Button>
    </div>
  );
}
