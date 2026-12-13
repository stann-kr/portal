import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";

export function LessonToolsButton({ size, open, onToggle }: {
  size: "touch" | "sm";
  open?: boolean;
  onToggle?: () => void;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size={size}
      className="xl:hidden"
      aria-expanded={open}
      onClick={onToggle}
    >
      <Lock className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
      {/* 좁은 위쪽 막대는 아이콘만 둔다. */}
      <span className={size === "touch" ? "sr-only" : undefined}>수업 도구</span>
    </Button>
  );
}
