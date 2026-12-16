/**
 * @file src/components/digging/ColumnManager.tsx
 * @description 컬럼 추가·이름 고치기·순서 바꾸기·삭제 관리 다이얼로그(캔버스 FlowGaps1123 감사 보완).
 * isDefault 컬럼은 삭제 불가(이름은 고칠 수 있다). 유형은 바꾸지 않는다(트랙 값의 뜻이 바뀌지 않게).
 */
"use client";

import { useRef, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Pencil, Trash2, Plus } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ConfirmPanel, useConfirmAction } from "@/components/ui/confirm-action";
import { Input } from "@/components/ui/input";
import { addDiggingColumn, deleteDiggingColumn, moveDiggingColumn, updateDiggingColumn } from "@/lib/actions/digging";
import type { DiggingColumnType } from "@/db/schema";
import { DIGGING_COLUMNS_MAX_COUNT } from "@/lib/digging-contract";

const COLUMN_TYPE_LABELS: Record<DiggingColumnType, string> = {
  text: "텍스트",
  textarea: "긴 텍스트",
  number: "숫자",
  select: "선택",
  rating: "별점",
  link: "링크",
  camelot_key: "카멜롯 키",
};

/** dialog가 아래 시트가 아니라 가운데 창으로 뜨는 폭. */
const WIDE_QUERY = "(min-width: 768px)";

type Column = {
  id: string;
  name: string;
  columnType: DiggingColumnType;
  isDefault: boolean;
  /** 선택형 컬럼의 선택지(JSON 배열 문자열). */
  options?: string | null;
};

const ICON_BUTTON_CLASS =
  "flex size-11 shrink-0 items-center justify-center rounded-touch text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent md:fine-hover:size-8 md:rounded-md";

function readOptions(raw: string | null | undefined): string {
  if (!raw) return "";
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string").join(", ") : "";
  } catch {
    return "";
  }
}

function splitOptions(value: string): string[] {
  return value.split(",").map((item) => item.trim()).filter(Boolean);
}

interface ColumnManagerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  columns: Column[];
  onSuccess: () => void;
}

/** 목록은 높이가 정해진 스크롤 영역이라, 편집을 열면 저장·취소까지 보이게 그 칸을 한 번 스크롤해 둔다(고정 함수라 열 때만 불린다). */
function revealEditForm(node: HTMLFormElement | null) {
  node?.scrollIntoView({ block: "nearest" });
}

export function ColumnManager({
  open,
  onOpenChange,
  columns,
  onSuccess,
}: ColumnManagerProps) {
  const [isPending, startTransition] = useTransition();
  const [newName, setNewName] = useState("");
  const [newType, setNewType] = useState<DiggingColumnType>("text");
  const [newOptions, setNewOptions] = useState(""); // 쉼표 구분
  const [error, setError] = useState("");
  const titleRef = useRef<HTMLHeadingElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  // 서버도 같은 상한으로 거절하지만, 그 오류는 운영에서 문구가 가려지므로 화면이 먼저 막고 이유를 보인다.
  const atColumnLimit = columns.length >= DIGGING_COLUMNS_MAX_COUNT;

  const handleAdd = () => {
    if (!newName.trim() || atColumnLimit) return;
    setError("");
    startTransition(async () => {
      try {
        const options = newType === "select"
          ? newOptions.split(",").map((s) => s.trim()).filter(Boolean)
          : undefined;
        await addDiggingColumn({ name: newName.trim(), columnType: newType, options });
        setNewName("");
        setNewOptions("");
        onSuccess();
      } catch {
        setError("컬럼을 추가하지 못했습니다. 입력을 확인하고 다시 시도해 주세요.");
      }
    });
  };

  const columnDeleteConfirm = useConfirmAction<string>();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editOptions, setEditOptions] = useState("");

  const startEdit = (col: Column) => {
    columnDeleteConfirm.close();
    setEditingId(col.id);
    setEditName(col.name);
    setEditOptions(readOptions(col.options));
    setError("");
  };

  const handleSaveEdit = (col: Column) => {
    if (!editName.trim()) return;
    setError("");
    startTransition(async () => {
      try {
        await updateDiggingColumn(col.id, {
          name: editName.trim(),
          options: col.columnType === "select" ? splitOptions(editOptions) : undefined,
        });
        setEditingId(null);
        onSuccess();
      } catch {
        setError("컬럼을 고치지 못했습니다. 이름(선택형이면 선택지)을 확인하고 다시 시도해 주세요.");
      }
    });
  };

  const handleMove = (colId: string, direction: "up" | "down") => {
    setError("");
    startTransition(async () => {
      try {
        await moveDiggingColumn(colId, direction);
        onSuccess();
      } catch {
        setError("컬럼 순서를 바꾸지 못했습니다. 다시 시도해 주세요.");
      }
    });
  };

  const handleDelete = (colId: string) => {
    setError("");
    startTransition(async () => {
      try {
        await deleteDiggingColumn(colId);
        onSuccess();
      } catch {
        setError("컬럼을 삭제하지 못했습니다. 다시 시도해 주세요.");
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => { if (!isPending) onOpenChange(nextOpen); }}>
      <DialogContent
        dismissible={!isPending}
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          // 기본 첫 포커스는 목록의 삭제 버튼에 놓인다. 넓은 화면은 이름 칸에서 시작하고, 좁은 화면은
          // 키보드가 바로 올라와 목록을 가리지 않게 창 제목에 둔다(캔버스 "코드 리뷰 2차 후속" ②).
          event.preventDefault();
          const wide = window.matchMedia?.(WIDE_QUERY).matches ?? true;
          (wide ? nameInputRef.current : titleRef.current)?.focus();
        }}
        onEscapeKeyDown={(event) => {
          // 고치는 중이면 Esc는 dialog 대신 고치기만 닫는다(한글 조합 중 Esc는 조합 취소라 두지 않는다).
          if (editingId !== null) {
            event.preventDefault();
            if (!isPending && !event.isComposing) setEditingId(null);
            return;
          }
          // 열린 삭제 확인이 있으면 Esc는 dialog 대신 확인만 닫는다.
          if (!columnDeleteConfirm.isOpen) return;
          event.preventDefault();
          if (!isPending) columnDeleteConfirm.close();
        }}
      >
        <DialogHeader>
          <DialogTitle ref={titleRef} tabIndex={-1} className="outline-none">컬럼 관리</DialogTitle>
        </DialogHeader>

        {/* 현재 컬럼 목록 */}
        <ul className="-mx-1 flex max-h-60 flex-col overflow-y-auto px-1">
          {columns.map((col, index) => (
            <li key={col.id} className="flex flex-col gap-2 border-b border-muted py-1.5 last:border-b-0">
              {editingId === col.id ? (
                <form
                  ref={revealEditForm}
                  aria-label={`${col.name} 컬럼 고치기`}
                  className="flex flex-col gap-2"
                  onSubmit={(event) => { event.preventDefault(); handleSaveEdit(col); }}
                >
                  <label htmlFor={`digging-column-name-${col.id}`} className="sr-only">컬럼 이름</label>
                  <Input
                    id={`digging-column-name-${col.id}`}
                    value={editName}
                    onChange={(event) => setEditName(event.target.value)}
                    disabled={isPending}
                    autoFocus
                  />
                  {col.columnType === "select" ? (
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor={`digging-column-options-${col.id}`} className="text-xs text-muted-foreground">
                        선택지 (쉼표로 구분, 이미 고른 값은 그대로 남습니다)
                      </label>
                      <Input id={`digging-column-options-${col.id}`} value={editOptions} onChange={(event) => setEditOptions(event.target.value)} disabled={isPending} />
                    </div>
                  ) : null}
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="ghost" size="sm" onClick={() => setEditingId(null)} disabled={isPending} className="max-md:h-11">취소</Button>
                    <Button type="submit" size="sm" pending={isPending} disabled={!editName.trim()} className="max-md:h-11">저장</Button>
                  </div>
                </form>
              ) : (
              <div className="flex min-h-11 items-center justify-between gap-2 md:fine-hover:min-h-8">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-body font-medium">{col.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {COLUMN_TYPE_LABELS[col.columnType]}
                  </span>
                  {col.isDefault && (
                    <span className="shrink-0 rounded-sm bg-muted px-1.5 text-xs leading-5 text-secondary-foreground">
                      기본
                    </span>
                  )}
                </div>
                <span className="flex shrink-0 items-center">
                <button
                  type="button"
                  onClick={() => handleMove(col.id, "up")}
                  disabled={index === 0 || isPending}
                  className={ICON_BUTTON_CLASS}
                  aria-label={`${col.name} 컬럼을 앞으로`}
                >
                  <ArrowUp className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => handleMove(col.id, "down")}
                  disabled={index === columns.length - 1 || isPending}
                  className={ICON_BUTTON_CLASS}
                  aria-label={`${col.name} 컬럼을 뒤로`}
                >
                  <ArrowDown className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => startEdit(col)}
                  disabled={isPending}
                  className={ICON_BUTTON_CLASS}
                  aria-label={`${col.name} 컬럼 이름 고치기`}
                >
                  <Pencil className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={(event) => columnDeleteConfirm.request(event.currentTarget, col.id)}
                  disabled={col.isDefault || isPending}
                  aria-expanded={col.isDefault ? undefined : columnDeleteConfirm.value === col.id}
                  className="flex size-11 shrink-0 items-center justify-center rounded-touch text-muted-foreground transition-colors hover:bg-destructive-muted hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent md:fine-hover:size-8 md:rounded-md"
                  aria-label={`${col.name} 컬럼 삭제`}
                >
                  <Trash2 className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
                </button>
                </span>
              </div>
              )}
              {columnDeleteConfirm.value === col.id ? (
                <ConfirmPanel
                  confirm={columnDeleteConfirm}
                  message={`${col.name} 컬럼을 삭제할까요? 이 컬럼의 트랙 값은 다시 표시할 수 없습니다.`}
                  confirmLabel="컬럼 삭제 확인"
                  pendingLabel="삭제 중..."
                  pending={isPending}
                  onConfirm={() => handleDelete(col.id)}
                />
              ) : null}
            </li>
          ))}
        </ul>

        {/* 컬럼 추가 폼 */}
        <div className="flex flex-col gap-3 border-t border-border pt-4">
          <p className="text-ui font-semibold text-secondary-foreground">새 컬럼 추가</p>
          {error ? <p className="text-ui text-destructive" role="alert">{error}</p> : null}
          {atColumnLimit ? (
            <p id="digging-column-limit" className="text-ui text-muted-foreground">
              컬럼은 최대 {DIGGING_COLUMNS_MAX_COUNT}개까지 만들 수 있습니다. 새로 만들려면 쓰지 않는 컬럼을 먼저 삭제해 주세요.
            </p>
          ) : null}
          <div className="flex gap-2">
            <label htmlFor="digging-new-column-name" className="sr-only">새 컬럼 이름</label>
            <Input
              ref={nameInputRef}
              id="digging-new-column-name"
              placeholder="컬럼 이름"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              disabled={isPending}
            />
            <label htmlFor="digging-new-column-type" className="sr-only">새 컬럼 유형</label>
            <select
              id="digging-new-column-type"
              value={newType}
              onChange={(e) => setNewType(e.target.value as DiggingColumnType)}
              disabled={isPending}
              className="h-11 shrink-0 rounded-touch border-0 border-b-2 border-input bg-muted px-3 text-base text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50 md:fine-hover:h-9 md:rounded-md md:fine-hover:text-sm"
            >
              {(Object.entries(COLUMN_TYPE_LABELS) as [DiggingColumnType, string][]).map(
                ([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ),
              )}
            </select>
          </div>
          {newType === "select" && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="digging-new-column-options" className="text-xs text-muted-foreground">선택지</label>
              <Input id="digging-new-column-options" placeholder="쉼표로 구분, 예: 좋음,보통,별로" value={newOptions} onChange={(e) => setNewOptions(e.target.value)} disabled={isPending} />
            </div>
          )}
          <Button
            type="button"
            onClick={handleAdd}
            disabled={!newName.trim() || isPending || atColumnLimit}
            aria-describedby={atColumnLimit ? "digging-column-limit" : undefined}
            pending={isPending}
            size="touch"
            className="w-full md:h-8 md:rounded-md md:text-ui"
          >
            {isPending ? null : <Plus className="size-3.5" strokeWidth={1.8} aria-hidden="true" />}
            추가
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
