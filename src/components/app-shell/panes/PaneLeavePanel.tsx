"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function PaneLeavePanel({ labels, pending, failed, travelled, cancel, onConfirm }: {
  labels: string[];
  pending: boolean;
  failed: boolean;
  travelled: boolean;
  cancel: () => void;
  onConfirm: () => void;
}) {
  const cancelButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { cancelButton.current?.focus(); }, []);
  return (
    <Dialog open onOpenChange={(open) => { if (!open) cancel(); }}>
      <DialogContent onOpenAutoFocus={(event) => { event.preventDefault(); cancelButton.current?.focus(); }}>
        <DialogHeader>
          <DialogTitle>저장 중인 작업이 있습니다</DialogTitle>
          <DialogDescription>
            {travelled ? "화면이 바뀌었지만 옆 메모는 열어 뒀습니다." : "이동하기 전에 아래 작업을 저장해 주세요."}
          </DialogDescription>
        </DialogHeader>
        <ul className="list-disc space-y-1 pl-5 text-ui">
          {labels.map((label) => <li key={label}>{label}</li>)}
        </ul>
        {failed ? <p role="status" className="text-ui">아직 저장을 마치지 못했습니다. 편집 화면에서 저장 상태를 확인해 주세요.</p> : null}
        <div className="flex flex-wrap gap-2">
          <Button ref={cancelButton} type="button" variant="outline" onClick={cancel} className="min-h-11">
            {travelled ? "메모 작업으로 돌아가기" : "취소"}
          </Button>
          <Button type="button" onClick={onConfirm} pending={pending} className="min-h-11">
            {travelled ? "메모 저장" : "저장하고 이동"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
