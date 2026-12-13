import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

export function GuideTrashButtons({ title, pending, confirming, onRestore, onPurge, children }: {
  title?: string;
  pending?: boolean;
  confirming?: boolean;
  onRestore?: () => void;
  onPurge?: (trigger: HTMLButtonElement) => void;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 max-w-md flex-col items-start gap-3">
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          className="max-md:h-11"
          disabled={pending}
          pending={pending && !confirming}
          onClick={onRestore}
          aria-label={title ? `‘${title}’ 되살리기` : undefined}
        >
          되살리기
        </Button>
        <Button
          type="button"
          variant="destructive"
          className="max-md:h-11"
          disabled={pending}
          aria-expanded={confirming}
          onClick={onPurge ? (event) => onPurge(event.currentTarget) : undefined}
          aria-label={title ? `‘${title}’ 영구 삭제` : undefined}
        >
          영구 삭제
        </Button>
      </div>
      {children}
    </div>
  );
}
