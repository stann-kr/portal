import type { ReactNode, Ref } from "react";
import { ChevronLeft, X } from "lucide-react";
import { Button } from "@/components/ui/button";

export const REFERENCE_PANE_ID = "note-reference-pane";
export const REFERENCE_HEADING_ID = "note-reference-heading";

export function PaneHeader({ headingRef, onBack, onClose, children }: {
  headingRef: Ref<HTMLHeadingElement>;
  onBack: () => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  return (
    <header className="pane-reference-header bg-panel">
      <div className="flex min-w-0 items-center gap-1">
        <Button type="button" variant="ghost" size="icon" className="pane-return-key min-h-11 min-w-11" onClick={onBack} aria-label="편집 노트 보기">
          <ChevronLeft className="size-5" aria-hidden="true" />
        </Button>
        <h2 id={REFERENCE_HEADING_ID} ref={headingRef} tabIndex={-1} className="min-w-0 flex-1 text-md font-semibold focus-visible:outline-ring">
          지난 노트
        </h2>
        <Button type="button" variant="ghost" size="icon" className="min-h-11 min-w-11" onClick={onClose} aria-label="지난 노트 닫기">
          <X className="size-5" aria-hidden="true" />
        </Button>
      </div>
      {children}
    </header>
  );
}
