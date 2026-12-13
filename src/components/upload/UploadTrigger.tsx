import type { ReactNode } from "react";
import { Paperclip } from "lucide-react";
import { buttonClassName } from "@/components/ui/button";

/** 파일 읽기·변환과 분리해 조회 중에도 동일한 첨부 단추를 표시한다. */
export function UploadTrigger({ inline = false, onChoose, disabled, uploading, children }: {
  inline?: boolean;
  onChoose?: () => void;
  disabled?: boolean;
  uploading?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onChoose}
      disabled={disabled}
      aria-busy={uploading}
      className={buttonClassName({
        variant: "outline",
        className: inline
          ? "h-11 rounded-touch px-3.5 text-body md:h-8 md:rounded-md md:px-3 md:text-ui"
          : "h-11 rounded-touch px-4 text-body md:h-8 md:rounded-md md:px-3.5 md:text-ui",
      })}
    >
      {inline ? (
        <Paperclip className="size-4 shrink-0 md:size-3.5" strokeWidth={1.6} aria-hidden="true" />
      ) : null}
      {children}
    </button>
  );
}
