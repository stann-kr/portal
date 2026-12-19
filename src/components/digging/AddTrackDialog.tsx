/**
 * @file src/components/digging/AddTrackDialog.tsx
 * @description 트랙 추가 다이얼로그. AddTrackInlineForm을 Dialog로 감싼 래퍼.
 */
"use client";

import { useRef, useState } from "react";
import { announce } from "@/components/ui/live-announcer";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { AddTrackInlineForm } from "./AddTrackInlineForm";
import type { DiggingColumnType } from "@/db/schema";
import { createDiggingTrackUnifiedItem } from "@/lib/unified-item-normalization";
import type { UnifiedItem } from "@/lib/utils/unifiedItemUtils";

type Column = {
  id: string;
  name: string;
  columnType: DiggingColumnType;
  options: string | null | undefined;
};

interface AddTrackDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  columns: Column[];
  studentId?: string;
  spaceLabel?: string;
  onSuccess: (item: UnifiedItem) => void;
  /** 디깅 보드처럼 원본 트랙 행을 직접 갱신하는 화면용. */
  onTrackCreated?: (track: { id: string; createdAt: Date; linkUrl: string | null; values: Record<string, unknown> }) => void;
  /**
   * 추가한 뒤 닫힐 때 그 트랙 줄로 초점을 옮긴다(옮겼으면 true). 연 버튼("첫 트랙 추가" 등)이 사라져
   * 초점이 body로 떨어지는 것을 막는다. 없거나 false면 연 자리로 돌아간다.
   */
  focusCreated?: (trackId: string) => boolean;
}

export function AddTrackDialog({
  open,
  onOpenChange,
  columns,
  studentId,
  spaceLabel,
  onSuccess,
  onTrackCreated,
  focusCreated,
}: AddTrackDialogProps) {
  const [busy, setBusy] = useState(false);
  const createdId = useRef<string | null>(null);
  const handleClose = () => onOpenChange(false);

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => { if (!busy) onOpenChange(nextOpen); }}>
      <DialogContent
        dismissible={!busy}
        className="md:max-w-lg"
        onCloseAutoFocus={(event) => {
          const id = createdId.current;
          createdId.current = null;
          if (id && focusCreated?.(id)) event.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle>트랙 추가</DialogTitle>
          <DialogDescription>참고할 트랙의 링크와 정보를 기록하세요.</DialogDescription>
        </DialogHeader>
        <AddTrackInlineForm
          columns={columns}
          onBusyChange={setBusy}
          onSuccess={(created) => {
            createdId.current = created.id;
            announce("트랙을 추가했습니다.");
            handleClose();
            onTrackCreated?.(created);
            onSuccess(createDiggingTrackUnifiedItem(created, columns, {
              id: studentId ?? "current-student",
              email: spaceLabel || "내 스페이스",
              displayName: spaceLabel || "내 스페이스",
            }));
          }}
          onCancel={handleClose}
        />
      </DialogContent>
    </Dialog>
  );
}
