"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function PaneLeavePanel({
  labels, pending, failed, draftFailed, travelled, logout, closing, offersLeave, localNoteLeave, localNoteMove, notificationQueued, cancel, onConfirm, onLeave,
}: {
  labels: string[];
  pending: boolean;
  failed: boolean;
  draftFailed: boolean;
  travelled: boolean;
  logout: boolean;
  closing?: boolean;
  offersLeave: boolean;
  localNoteLeave: boolean;
  localNoteMove?: boolean;
  notificationQueued: boolean;
  cancel: () => void;
  onConfirm: () => void;
  onLeave: () => void;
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
        {notificationQueued ? <p role="status" className="text-ui">새 알림 이동 요청이 있습니다. 이 창을 닫은 뒤 열 수 있습니다.</p> : null}
        {failed ? (
          <p role="status" className="text-ui">
            {draftFailed
              ? "이 기기에 초안을 보관하지 못했습니다. 작업으로 돌아가 내용을 확인해 주세요."
              : localNoteLeave && offersLeave
                ? localNoteMove
                  ? "이 기기에 노트 입력을 보관할 수 있으면 이동하고 나중에 다시 열어 이어 쓸 수 있습니다."
                  : "이 기기에 노트 입력을 보관할 수 있으면 닫고 나중에 다시 열어 이어 쓸 수 있습니다."
                : offersLeave
                ? logout
                  ? "작업을 저장하지 못했습니다. 로그아웃하면 이 기기의 초안이 지워집니다."
                  : "메모를 저장하지 못했습니다. 이 기기에 초안을 남기고 진행할 수 있습니다."
                : "아직 저장을 마치지 못했습니다. 편집 화면에서 저장 상태를 확인해 주세요."}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button ref={cancelButton} type="button" variant="outline" onClick={cancel} className="min-h-11">
            {travelled ? "메모 작업으로 돌아가기" : "취소"}
          </Button>
          <Button type="button" onClick={onConfirm} pending={pending} className="min-h-11">
            {travelled ? "메모 저장" : logout ? "저장하고 로그아웃" : closing ? "저장하고 닫기" : "저장하고 이동"}
          </Button>
          {offersLeave && failed ? (
            <Button type="button" variant="ghost" onClick={onLeave} disabled={pending} className="min-h-11">
              {localNoteLeave ? localNoteMove ? "이 기기에 남기고 이동" : "이 기기에 남기고 닫기" : logout ? "저장하지 않고 로그아웃" : travelled ? "지금 화면에 머물기" : "저장하지 않고 이동"}
            </Button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
