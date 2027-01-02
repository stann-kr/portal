/**
 * @file src/components/digging/DiggingBoard.tsx
 * @description 디깅 보드(Digging·MobileDigging·AdminStudentDigging 보드) 메인 클라이언트 컴포넌트.
 * - 넓은 화면: 날짜별 묶음(rowgroup)의 동적 컬럼 표, 칸을 눌러 바로 고치는 인라인 편집, 맨 아래 인라인 추가
 * - 좁은 화면: 같은 묶음의 트랙 카드 목록(라벨 위·값 아래, 링크 열기·트랙 삭제)
 * - 날짜 범위 필터, 트랙 추가/삭제, 컬럼 관리. readonly(관리자 보기)는 값만 보여 준다.
 */
"use client";

import { Fragment, useState, useMemo, useCallback, useEffect, useRef, useTransition, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import { useMobileDiggingList, useTrackExpansion } from "./MobileDiggingList";
import { filterTracksByQuery, formatTrackSearchCount } from "./digging-track-search";
import { MobileTopBar } from "@/components/app-shell/AppSidebar";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { UndoToast, type UndoToastMessage } from "@/components/ui/undo-toast";
import { TRACK_BOARD } from "./DiggingLayout";
import { TrackTools } from "./TrackTools";
import { AddTrackDialog } from "./AddTrackDialog";
import { onDiggingTrackCreated } from "@/lib/digging-track-events";
import { ColumnManager } from "./ColumnManager";
import { InlineAddRow } from "./InlineAddRow";
import { createTrackEdits, useTrackCell, type TrackEdits } from "./useTrackCell";
import { StarRating } from "./StarRating";
import { CamelotPicker } from "./CamelotPicker";
import {
  deleteDiggingTrack,
  restoreDiggingTrack,
  type DeletedDiggingTrack,
} from "@/lib/actions/digging";
import type { DiggingColumnType } from "@/db/schema";
import { DIGGING_TEXTAREA_MAX_LENGTH, parseStoredDiggingOptions } from "@/lib/digging-contract";
import { diggingTrackLink, findDiggingImportColumns } from "@/lib/digging-import";
import { formatKst } from "@/lib/kst-format";
import { toKstDateInputValue } from "@/lib/date-input";
import { cn } from "@/lib/utils";
import { FIELD_SURFACE_CLASS } from "@/components/ui/input";
import { useServerState } from "@/lib/hooks/useServerState";

type Column = {
  id: string;
  name: string;
  columnType: DiggingColumnType;
  options: string | null | undefined;
  isDefault: boolean;
  sortOrder: number;
};

export type DiggingBoardTrack = Track;

type Track = {
  id: string;
  linkUrl: string | null | undefined;
  values: Record<string, unknown>;
  createdAt: Date | null | undefined;
};

interface DiggingBoardProps {
  initialColumns: Column[];
  initialTracks: Track[];
  readonly?: boolean; // 어드민 뷰: 수정 불가
  /** 학생 디깅 화면의 h1·설명. 넓은 화면에서 도구 줄과 한 줄에 놓이고, 좁은 화면에서는 화면 읽기에만 남는다. */
  heading?: ReactNode;
  /** 좁은 화면 위쪽 막대 오른쪽에 트랙 추가를 둔다(학생 디깅 화면). readonly에서는 무시한다. */
  mobileTopBar?: boolean;
  /** 다른 화면(캘린더·홈 등)에서 열었을 때 위쪽 막대 왼쪽의 뒤로. 없으면 메뉴를 둔다. */
  mobileBack?: { href: string; label: string };
  /**
   * 트랙 목록을 부모가 들고 있을 때(학생 디깅 화면: 플레이리스트 트랙 가져오기가 같은 목록을 본다).
   * 없으면 `initialTracks`로 보드가 직접 든다.
   */
  tracksState?: readonly [Track[], Dispatch<SetStateAction<Track[]>>];
}

type CellVariant = "table" | "card";

/** 링크 열기 버튼 이름. 기본 컬럼 이름이 "링크"라 "링크 링크"로 겹치지 않게 한다. */
function linkName(columnName: string): string {
  return columnName.endsWith("링크") ? columnName : `${columnName} 링크`;
}

/** 카드에서 나란히 놓는 짧은 값(선호도·별점). */
const COMPACT_TYPES: ReadonlySet<DiggingColumnType> = new Set(["select", "rating", "number", "camelot_key"]);

/** 카드 칸 순서: 제목 → 아티스트와 링크(한 줄) → 다른 글 칸 → 짧은 값 → 별점 → 긴 글. 같은 순위는 컬럼 순서를 따른다. */
function cardOrder(column: Column, labelColumnId?: string, sideColumnId?: string): number {
  if (column.id === labelColumnId) return 0;
  if (column.id === sideColumnId) return 1;
  switch (column.columnType) {
    case "link": return 2;
    case "text": return 3;
    case "rating": return 5;
    case "textarea": return 6;
    default: return 4;
  }
}

/** 고치는 카드의 칸 폭. 링크는 여는 버튼이 제목 줄에 있으므로 아티스트 옆 좁은 칸만 쓴다. */
function cardFieldClass(column: Column, sideColumnId?: string): string {
  if (column.id === sideColumnId) return "mr-4 min-w-0 flex-[1_1_50%]";
  switch (column.columnType) {
    // 아티스트와 합쳐 줄을 채워, 폭이 넓어도 선호도·별점이 다음 줄에 함께 온다.
    case "link": return "min-w-0 flex-[1_1_calc(50%-1.25rem)]";
    case "rating": return "shrink-0";
    case "text":
    case "textarea": return "basis-full";
    default: return "min-w-[4.5rem] max-w-full";
  }
}

/**
 * 기본 컬럼 폭(트랙명 248, 다른 글 칸 172, 감상평 나머지, 선호도 88, 별점 104, 링크 56/64).
 * 폭을 % 대신 정수 px로 둔다: 소수 px 칸 경계에서는 줄 번갈아 톤 사이에 1px 밝은 이음매가 생겨 선처럼 보인다.
 */
function columnWidth(column: Column, isLabelColumn: boolean, readonly: boolean): string | number | undefined {
  switch (column.columnType) {
    case "text": return isLabelColumn ? 248 : 172;
    case "textarea": return undefined;
    case "rating": return readonly ? 104 : 136;
    case "link": return readonly ? 64 : 56;
    default: return 88;
  }
}

/** 선호도 같은 선택 값의 칩 색. 캔버스의 좋음·보통·별로 외 값은 중립 칩이다. */
function selectChipClass(value: string): string {
  if (value === "좋음") return "bg-accent text-accent-foreground";
  if (value === "별로") return "bg-destructive-muted text-destructive";
  return "bg-plate-key text-secondary-foreground";
}

function formatGroupLabel(date: Date): string {
  return `${formatKst(date, { year: "numeric", month: "long", day: "numeric" })} (${formatKst(date, { weekday: "short" })})`;
}

// ─── 인라인 편집 셀 ───────────────────────────────

function EditableCell({
  trackId,
  columnId,
  columnName,
  columnType,
  value: initialValue,
  edits,
  options,
  readonly,
  variant,
  emphasis = false,
  onSaved,
}: {
  trackId: string;
  columnId: string;
  columnName: string;
  columnType: DiggingColumnType;
  value: unknown;
  edits: TrackEdits;
  options?: string | null;
  readonly?: boolean;
  variant: CellVariant;
  /** 트랙명처럼 행을 대표하는 값 */
  emphasis?: boolean;
  /** 저장이 확정된 값을 보드의 트랙 상태에도 반영한다(링크 열기·설명 이름이 새 값을 쓴다). */
  onSaved: (trackId: string, columnId: string, value: unknown) => void;
}) {
  const { value, saved, setValue, save, isPending, status } = useTrackCell(edits, trackId, columnId, initialValue, columnType === "textarea" || columnType === "text", onSaved);
  const [editingLink, setEditingLink] = useState(false);
  const linkInputRef = useRef<HTMLInputElement>(null);
  const linkEditButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (editingLink) linkInputRef.current?.focus();
  }, [editingLink]);

  const parsedOptions = parseStoredDiggingOptions(options ?? null) ?? [];
  const text = typeof value === "string" ? value : value === null || value === undefined ? "" : String(value);
  const table = variant === "table";
  const withStatus = (control: ReactNode) => (
    <div aria-busy={isPending} className="relative min-w-0">
      {control}
      {/* 저장을 기다리는 동안 칸 오른쪽 위에 작은 회전 표시를 둔다. */}
      {isPending ? <ButtonSpinner className="pointer-events-none absolute right-1 top-1 size-3 text-muted-foreground" /> : null}
      {status ? (
        <p
          className={status === "error" ? "mt-1 text-xs text-destructive" : "sr-only"}
          role={status === "error" ? "alert" : "status"}
          aria-live="polite"
        >
          {status === "error" ? `${columnName}을 저장하지 못했습니다. 다시 시도해 주세요.` : `${columnName} 저장됨`}
        </p>
      ) : null}
    </div>
  );

  if (readonly) {
    if (columnType === "rating")
      return <StarRating aria-label={columnName} value={Number(value) || 0} readonly size={table ? "sm" : "md"} />;
    if (columnType === "camelot_key")
      return <CamelotPicker aria-label={columnName} value={text} readonly />;
    if (columnType === "link")
      return text ? (
        <a
          href={text}
          target="_blank"
          rel="noreferrer"
          aria-label={`${linkName(columnName)} 열기`}
          className="text-ui font-medium text-foreground hover:bg-plate-key"
        >
          링크 <span aria-hidden="true">↗</span>
        </a>
      ) : <span className="text-ui text-muted-foreground">미입력</span>;
    if (!text) return <span className={cn("text-muted-foreground", table ? "text-ui" : "text-md")}>미입력</span>;
    return (
      <span
        className={cn(
          "block min-w-0",
          table ? "truncate" : "break-words",
          emphasis
            ? cn("font-medium text-foreground", !table && "text-base font-semibold")
            : cn("text-secondary-foreground", table ? (columnType === "textarea" || columnType === "select" ? "text-ui" : "text-body") : "text-md"),
        )}
      >
        {text}
      </span>
    );
  }

  // 표 칸은 글자처럼 보이다가 누르면 바로 고친다. 카드 칸은 터치 높이 44와 16px 글자(확대 방지)를 쓴다.
  const fieldClass = cn(
    "w-full min-w-0 bg-transparent outline-none placeholder:text-muted-foreground transition-colors duration-[var(--duration-fast)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-50 motion-reduce:transition-none",
    table ? "h-11 px-1 hover:bg-plate-hi focus-visible:bg-background" : "-mx-2 block h-11 w-[calc(100%+1rem)] px-2 text-base hover:bg-plate-hi",
    emphasis ? cn("font-medium text-foreground", !table && "font-semibold") : table ? "text-secondary-foreground" : "text-foreground",
  );

  if (columnType === "rating") {
    return withStatus(
      <div className={table ? "ml-0.5" : undefined}>
        <StarRating
          aria-label={columnName}
          size={table ? "sm" : "touch"}
          value={Number(value) || 0}
          saving={isPending}
          onChange={(rating) => save(rating || "")}
        />
      </div>,
    );
  }

  if (columnType === "camelot_key") {
    return withStatus(
      <CamelotPicker
        aria-label={columnName}
        variant="table"
        value={text}
        onChange={save}
      />,
    );
  }

  if (columnType === "select") {
    // 보이는 것은 칩, 실제 조작은 칸 높이(44)를 덮는 투명한 기본 select가 맡는다.
    return withStatus(
      <span className={cn("relative inline-flex h-11 max-w-full items-center rounded-sm touch:min-w-11 has-[select:focus-visible]:ring-2 has-[select:focus-visible]:ring-ring", table && "ml-1", !table && !text && "w-full")}>
        <span
          aria-hidden="true"
          className={cn(
            "inline-flex max-w-full items-center truncate rounded-sm",
            text && "px-2",
            table ? "h-[22px] text-xs" : text ? "h-6 text-ui" : "h-6 text-base",
            text ? selectChipClass(text) : "text-muted-foreground",
          )}
        >
          {text || (table ? "—" : columnName)}
        </span>
        <select
          aria-label={columnName}
          value={text}
          onChange={(e) => save(e.target.value)}
          disabled={isPending}
          className="absolute inset-0 h-full w-full cursor-pointer appearance-none opacity-0 disabled:cursor-default"
        >
          <option value="">선택 안 함</option>
          {text && !parsedOptions.includes(text) ? <option value={text} disabled>{text}</option> : null}
          {parsedOptions.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      </span>,
    );
  }

  if (columnType === "link") {
    if (!table) {
      return withStatus(
        <input
          aria-label={columnName}
          type="url"
          value={text}
          onChange={(e) => setValue(e.target.value)}
          onBlur={(e) => save(e.target.value)}
          disabled={isPending}
          placeholder={columnName}
          className={cn(fieldClass, "truncate text-muted-foreground")}
        />,
      );
    }
    // 표의 링크 칸(56px)은 열기 아이콘과 수정 버튼만 두고, 고칠 때는 칸 왼쪽으로 펼친 입력을 띄운다.
    const closeEditor = (restoreFocus: boolean) => {
      setEditingLink(false);
      if (restoreFocus) requestAnimationFrame(() => linkEditButtonRef.current?.focus());
    };
    return withStatus(
      <div className="relative flex h-11 items-center">
        {text ? (
          <a
            href={text}
            target="_blank"
            rel="noreferrer"
            aria-label={`${linkName(columnName)} 새 창에서 열기`}
            className="flex size-6 items-center justify-center rounded-sm text-muted-foreground hover:bg-plate-key hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ExternalLink className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
          </a>
        ) : null}
        <button
          ref={linkEditButtonRef}
          type="button"
          aria-label={text ? `${columnName} 수정` : `${columnName} 추가`}
          aria-expanded={editingLink}
          disabled={isPending}
          onClick={() => setEditingLink(true)}
          className={cn(
            "flex size-6 items-center justify-center rounded-sm text-muted-foreground hover:bg-plate-key hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
            text && "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100",
          )}
        >
          {text ? <Pencil className="size-3" strokeWidth={1.6} aria-hidden="true" /> : <Plus className="size-3.5" strokeWidth={1.6} aria-hidden="true" />}
        </button>
        {editingLink ? (
          <input
            ref={linkInputRef}
            aria-label={columnName}
            type="url"
            value={text}
            placeholder="https://..."
            onChange={(e) => setValue(e.target.value)}
            onBlur={(e) => { save(e.target.value); closeEditor(false); }}
            onKeyDown={(e) => {
              if (e.key === "Enter") { e.preventDefault(); save(e.currentTarget.value); closeEditor(true); }
              if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setValue(saved); closeEditor(true); }
            }}
            className={cn(FIELD_SURFACE_CLASS, "absolute right-0 top-1/2 h-9 w-64 -translate-y-1/2 rounded-md px-3 text-base shadow-floating md:text-body")}
            style={{ zIndex: "var(--z-dropdown)" }}
          />
        ) : null}
      </div>,
    );
  }

  if (columnType === "textarea") {
    const tooLong = text.length > DIGGING_TEXTAREA_MAX_LENGTH;
    return withStatus(
      <>
        <textarea
          aria-label={columnName}
          aria-invalid={tooLong || status === "error" || undefined}
          value={text}
          onChange={(e) => setValue(e.target.value)}
          onBlur={(e) => { if (!tooLong) void save(e.target.value); }}
          disabled={isPending}
          rows={1}
          placeholder={table ? undefined : columnName}
          className={cn(
            fieldClass,
            "block resize-none",
            table
              ? "peer overflow-hidden whitespace-nowrap py-[11px] text-ui leading-[22px] not-focus:text-transparent focus:h-24 focus:overflow-auto focus:whitespace-pre-wrap"
              : "h-auto min-h-11 py-2.5 leading-6 field-sizing-content",
          )}
        />
        {tooLong ? <p role="alert" className="mt-1 text-xs text-destructive">{columnName}은 {DIGGING_TEXTAREA_MAX_LENGTH}자까지 저장할 수 있습니다.</p> : null}
        {/* textarea는 말줄임을 못 하므로, 고치지 않는 동안에는 같은 자리에 한 줄 글을 겹쳐 보인다. */}
        {table ? (
          <span aria-hidden="true" className="pointer-events-none absolute inset-x-1 top-[11px] truncate text-ui leading-[22px] text-secondary-foreground peer-focus:hidden peer-disabled:opacity-50">
            {text}
          </span>
        ) : null}
      </>,
    );
  }

  // text / number
  return withStatus(
    <input
      aria-label={columnName}
      type={columnType === "number" ? "number" : "text"}
      placeholder={table ? undefined : columnName}
      value={text}
      onChange={(e) => setValue(e.target.value)}
      onBlur={(e) => save(e.target.value)}
      disabled={isPending}
      className={cn(fieldClass, "truncate", columnType === "number" && "font-mono", table && !emphasis && "text-body")}
    />,
  );
}

// ─── 메인 컴포넌트 ────────────────────────────────

export function DiggingBoard({
  initialColumns,
  initialTracks,
  readonly = false,
  heading,
  mobileTopBar = false,
  mobileBack,
  tracksState,
}: DiggingBoardProps) {
  // 컬럼은 서버가 소유하고 변경 뒤 router.refresh로 다시 받는다. 트랙은 편집 중 상태를 유지한다.
  const columns = initialColumns;
  const { titleId, linkId } = findDiggingImportColumns(columns);
  const router = useRouter();
  const [edits] = useState(createTrackEdits);
  const ownTracksState = useServerState<Track[]>(initialTracks);
  const [tracks, setTracks] = tracksState ?? ownTracksState;
  const handleCellSaved = useCallback((trackId: string, columnId: string, value: unknown) => {
    setTracks((previous) => previous.map((track) => (
      track.id === trackId ? {
        ...track,
        values: { ...track.values, [columnId]: value },
        ...(columnId === linkId ? { linkUrl: String(value ?? "").trim() || null } : {}),
      } : track
    )));
  }, [setTracks, linkId]);
  // 표에서 쓰기 시작한 추가 행은 화면을 좁혔다 돌아와도 입력과 저장 상태를 잃지 않는다.
  const [inlineStarted, setInlineStarted] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [rangeOpen, setRangeOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const { expanded, setExpanded, collapsedDates, setCollapsedDates } = useTrackExpansion();
  const [isPending, startTransition] = useTransition();
  const [mutationError, setMutationError] = useState("");

  // 날짜 범위 필터 + 그룹핑
  const { groupedTracks, rangeTrackCount, matchedTrackCount } = useMemo(() => {
    // 날짜 입력과 그룹은 모두 KST 날짜 key(YYYY-MM-DD)로 비교한다.
    const inRange = tracks.filter((t) => {
      if (!t.createdAt) return true;
      const dateKey = toKstDateInputValue(new Date(t.createdAt));
      if (dateFrom && dateKey < dateFrom) return false;
      if (dateTo && dateKey > dateTo) return false;
      return true;
    });
    // 글자 검색은 기간 안에서 모든 컬럼 값을 찾는다.
    const filtered = filterTracksByQuery(inRange, searchQuery, linkId);

    const groups = new Map<string, { label: string; tracks: Track[] }>();
    filtered.forEach((t) => {
      const dateKey = t.createdAt ? toKstDateInputValue(new Date(t.createdAt)) : "";
      const group = groups.get(dateKey) ?? {
        label: t.createdAt ? formatGroupLabel(new Date(t.createdAt)) : "날짜 없음",
        tracks: [],
      };
      group.tracks.push(t);
      groups.set(dateKey, group);
    });

    // 최신 날짜 순 정렬, 날짜 없는 트랙은 마지막
    const grouped = [...groups.entries()]
      .sort(([a], [b]) => (a && b ? b.localeCompare(a) : a ? -1 : b ? 1 : 0))
      .map(([, group]) => [group.label, group.tracks] as [string, Track[]]);
    return { groupedTracks: grouped, rangeTrackCount: inRange.length, matchedTrackCount: filtered.length };
  }, [tracks, dateFrom, dateTo, searchQuery, linkId]);
  const { mobile, limit, more } = useMobileDiggingList(matchedTrackCount, "tracks");
  const cards = useMemo(() => {
    let remaining = limit;
    const result = [];
    for (const [date, rows] of groupedTracks) {
      if (remaining <= 0) break;
      const visible = rows.slice(0, remaining);
      remaining -= visible.length;
      result.push({ date, visible, total: rows.length });
    }
    return result;
  }, [groupedTracks, limit]);
  const searching = searchQuery.trim().length > 0;

  const toggleDate = (date: string) => {
    setCollapsedDates((prev) => {
      const next = new Set(prev);
      if (next.has(date)) {
        next.delete(date);
      } else {
        next.add(date);
      }
      return next;
    });
  };

  // 트랙 삭제는 확인 없이 바로 지우고, 잠깐 "되돌리기"를 보여 준다(감사 보완 #10, 2026-11-25).
  const [undoToast, setUndoToast] = useState<UndoToastMessage | null>(null);
  const deletedTracksRef = useRef(new Map<string, { snapshot: DeletedDiggingTrack; index: number }>());
  const undoButtonRef = useRef<HTMLButtonElement>(null);
  const trackLabelColumn = columns.find((column) => column.id === titleId)
    ?? columns.find((column) => column.columnType === "text");
  const primaryLinkColumn = columns.find((column) => column.id === linkId);
  // 카드에서 링크와 한 줄에 놓는 칸(기본 보드는 아티스트).
  const sideColumnId = columns.find((column) => column.columnType === "text" && column.id !== trackLabelColumn?.id)?.id;
  const describeTrack = (track: Track) => {
    const label = trackLabelColumn ? track.values[trackLabelColumn.id] : null;
    return typeof label === "string" && label.trim() ? `‘${label.trim()}’ 트랙` : "이 트랙";
  };
  const trackLink = (track: Track) => diggingTrackLink(track, linkId);

  const removeTrack = (track: Track) => {
    setMutationError("");
    startTransition(async () => {
      try {
        const deleted = await deleteDiggingTrack(track.id);
        let index = -1;
        setTracks((previous) => {
          index = previous.findIndex((item) => item.id === track.id);
          return previous.filter((item) => item.id !== track.id);
        });
        if (!deleted) return;
        const key = `track-${deleted.id}-${Date.now()}`;
        deletedTracksRef.current.set(key, { snapshot: deleted, index });
        setUndoToast({ key, message: `${describeTrack(track)}을 삭제했습니다.`, undoLabel: "되돌리기" });
        // 지운 행의 버튼이 사라져 초점이 body로 떨어지지 않게 되돌리기 버튼으로 옮긴다.
        requestAnimationFrame(() => undoButtonRef.current?.focus());
      } catch {
        setMutationError("트랙을 삭제하지 못했습니다. 다시 시도해 주세요.");
      }
    });
  };

  const undoTrackDelete = useCallback(() => {
    const toast = undoToast;
    const entry = toast ? deletedTracksRef.current.get(toast.key) : undefined;
    setUndoToast(null);
    if (!toast || !entry) return;
    deletedTracksRef.current.delete(toast.key);
    startTransition(async () => {
      try {
        const restored = await restoreDiggingTrack(entry.snapshot);
        if (restored.omitted) setMutationError(`트랙을 되돌렸지만 ${restored.omitted}개 칸은 복원하지 못했습니다.`);
        setTracks((previous) => {
          if (previous.some((item) => item.id === restored.id)) return previous;
          const next = [...previous];
          next.splice(entry.index < 0 ? 0 : Math.min(entry.index, next.length), 0, restored);
          return next;
        });
      } catch {
        setMutationError("트랙을 되돌리지 못했습니다. 다시 추가해 주세요.");
      }
    });
  }, [setTracks, undoToast]);

  const handleTrackCreated = useCallback(
    (newTrack: Track) => {
      // 보드 버튼과 "+ 만들기"가 같은 트랙을 두 번 알리지 않게 id로 한 번만 넣는다.
      setTracks((prev) => (prev.some((track) => track.id === newTrack.id) ? prev : [newTrack, ...prev]));
    },
    [setTracks],
  );

  // 대화상자로 추가한 트랙: 보이는 배치(표·카드)의 그 줄 첫 입력으로 초점을 옮긴다.
  const focusCreatedTrack = useCallback((trackId: string) => {
    const target = [...document.querySelectorAll<HTMLElement>(`[data-digging-track="${CSS.escape(trackId)}"]`)]
      .find((element) => element.getClientRects().length > 0)
      ?.querySelector<HTMLElement>("button:not([disabled]), input:not([disabled]), textarea, select, a[href]");
    if (!target) return false;
    target.focus();
    return true;
  }, []);

  // "+ 만들기"의 디깅 트랙 추가(캔버스 Simplify1216 ⑤)는 보드 밖 대화상자에서 저장한다. 학생 본인 보드만 받는다.
  useEffect(() => (readonly ? undefined : onDiggingTrackCreated(handleTrackCreated)), [handleTrackCreated, readonly]);

  // ColumnManager 성공 시 서버에서 최신 컬럼 목록 재조회
  const handleColumnsRefresh = useCallback(() => router.refresh(), [router]);

  const topBarActions = useMemo(() => (
    <button
      type="button"
      aria-label="트랙 추가"
      onClick={() => setAddOpen(true)}
      className="flex size-11 shrink-0 items-center justify-center rounded-touch text-foreground hover:bg-plate-key focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Plus className="size-5" strokeWidth={1.6} aria-hidden="true" />
    </button>
  ), []);

  const columnCount = columns.length + (readonly ? 0 : 1);
  const tableMinWidth = Math.max(860, columns.length * 120 + (readonly ? 0 : 56));
  const hasTracks = tracks.length > 0;
  const showFilters = hasTracks || searching || Boolean(dateFrom || dateTo);
  const emptyMessage = !hasTracks
    ? "아직 추가된 트랙이 없습니다."
    : searching && rangeTrackCount > 0 ? `‘${searchQuery.trim()}’에 맞는 트랙이 없습니다.` : "선택한 기간에 트랙이 없습니다.";

  const empty = (
    <div className="flex flex-col items-center gap-3 text-ui text-muted-foreground">
      <p>{emptyMessage}</p>
      {showFilters ? (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setDateFrom("");
            setDateTo("");
            setSearchQuery("");
            setRangeOpen(false);
            searchRef.current?.focus();
          }}
        >
          필터 초기화
        </Button>
      ) : !readonly ? (
        <Button type="button" variant="outline" onClick={() => setAddOpen(true)}>
          <Plus className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
          첫 트랙 추가
        </Button>
      ) : null}
    </div>
  );

  return (
    <div className={TRACK_BOARD}>
      {mobileTopBar && !readonly ? <MobileTopBar title="디깅" back={mobileBack} actions={topBarActions} /> : null}

      <TrackTools
        heading={heading}
        readonly={readonly}
        filters={{
          hasTracks, showFilters, dateFrom, dateTo, setDateFrom, setDateTo,
          rangeOpen, setRangeOpen, searchQuery, setSearchQuery, searchRef,
          searchCount: searching ? formatTrackSearchCount(matchedTrackCount, rangeTrackCount) : "",
          onManage: () => setManageOpen(true),
          onAdd: () => setAddOpen(true),
        }}
      />
      {mutationError ? <p className="text-ui text-destructive" role="alert">{mutationError}</p> : null}
      <UndoToast ref={undoButtonRef} toast={undoToast} onUndo={undoTrackDelete} onDismiss={() => setUndoToast(null)} />

      {/* 학생은 표의 최소 폭과 마우스 조건을 모두 만족할 때만 표로 고친다. 관리자 읽기 보기는 기존 배치다. */}
      <div className={cn("flex flex-col gap-3", readonly ? "md:hidden" : "@min-[860px]:fine-hover:hidden")}>
        {groupedTracks.length === 0 ? (
          <div className="bg-panel px-3.5 py-10 text-center">{empty}</div>
        ) : (
          cards.map(({ date, visible: dateRows, total }) => {
            const collapsed = collapsedDates.has(date);
            const labelId = `digging-date-${encodeURIComponent(date)}`;

            return (
              <section key={date} aria-labelledby={labelId} className="flex flex-col">
                <button
                  type="button"
                  onClick={() => toggleDate(date)}
                  aria-expanded={!collapsed}
                  className="band h-11 w-full justify-between gap-3 text-left text-ui font-semibold tracking-[0.02em] text-foreground press-row focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <span id={labelId}>{date}</span>
                  <span className="font-mono font-normal text-muted-foreground">{total}곡</span>
                </button>
                {!collapsed ? (
                  <div className="flex flex-col gap-0.5 pt-0.5">
                    {dateRows.map((track) => {
                      const link = trackLink(track);
                      const fields = (readonly && primaryLinkColumn
                        ? columns.filter((column) => column.id !== primaryLinkColumn.id)
                        : [...columns])
                        .sort((a, b) => cardOrder(a, trackLabelColumn?.id, sideColumnId) - cardOrder(b, trackLabelColumn?.id, sideColumnId));
                      const cell = (column: Column) => (
                        <EditableCell
                          trackId={track.id}
                          columnId={column.id}
                          columnName={column.name}
                          columnType={column.columnType}
                          value={column.id === linkId ? trackLink(track) : track.values[column.id]}
                          options={column.options}
                          readonly={readonly}
                          edits={edits}
                          variant="card"
                          onSaved={handleCellSaved}
                          emphasis={column.id === trackLabelColumn?.id}
                        />
                      );
                      const openLink = link ? (
                        <a
                          href={link}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`${describeTrack(track)} 링크 열기`}
                          className="flex size-11 shrink-0 items-center justify-center text-secondary-foreground hover:bg-plate-key hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <ExternalLink className="size-4" strokeWidth={1.6} aria-hidden="true" />
                        </a>
                      ) : null;

                      if (readonly) {
                        return (
                          <article
                            key={track.id}
                            data-digging-track={track.id}
                            aria-label={describeTrack(track)}
                            className="relative grid grid-cols-2 gap-x-2 gap-y-2 bg-panel px-3.5 py-3"
                          >
                            {fields.map((column) => {
                              const isLabel = column.id === trackLabelColumn?.id;
                              return (
                                <div
                                  key={column.id}
                                  className={cn(
                                    "flex min-w-0 flex-col gap-0.5",
                                    COMPACT_TYPES.has(column.columnType) ? "col-span-1" : "col-span-2",
                                    isLabel && link && "pr-10",
                                  )}
                                >
                                  <span className={isLabel ? "sr-only" : "label-ko text-muted-foreground"}>{column.name}</span>
                                  {cell(column)}
                                </div>
                              );
                            })}
                            {openLink ? <span className="absolute right-0.5 top-0.5">{openLink}</span> : null}
                          </article>
                        );
                      }

                      const open = expanded.get(track.id) ?? false;
                      // 한 번 연 칸은 접어도 저장 실패 표시와 입력 상태를 유지한다.
                      const toggle = mobile ? (
                        <button
                          type="button"
                          aria-expanded={open}
                          onClick={() => setExpanded((previous) => new Map(previous).set(track.id, !open))}
                          className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2 break-all text-left text-body font-medium focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {open ? "접기" : String((trackLabelColumn && track.values[trackLabelColumn.id]) || "트랙")}
                          <Pencil className="size-4 shrink-0" aria-hidden="true" />
                        </button>
                      ) : null;
                      // 고치는 카드: 제목 줄 끝에 링크 열기·삭제를 두고, 이름표 대신 빈 칸의 placeholder와 접근 가능한 이름이 칸을 알린다.
                      // 값만 보고 알 수 없는 직접 만든 컬럼은 값 앞에 이름을 붙인다.
                      return (
                        <article
                          key={track.id}
                          data-digging-track={track.id}
                          aria-label={describeTrack(track)}
                          className="flex flex-wrap items-start bg-panel px-3.5 py-1"
                        >
                          {toggle ? <div className="flex min-w-0 basis-full items-center">{toggle}{!open && openLink}</div> : null}
                          {!mobile || expanded.has(track.id) ? (
                            <div className={mobile && !open ? "hidden" : "contents"}>
                              <div className="flex min-w-0 basis-full justify-end">
                                {trackLabelColumn ? <div className="min-w-0 flex-1">{cell(trackLabelColumn)}</div> : null}
                                <span className="-mr-3 flex shrink-0">
                                  {openLink}
                                  <button
                                    type="button"
                                    disabled={isPending}
                                    onClick={() => removeTrack(track)}
                                    aria-label={`${describeTrack(track)} 삭제`}
                                    className="flex size-11 shrink-0 items-center justify-center text-secondary-foreground hover:bg-destructive-muted hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                                  >
                                    <Trash2 className="size-4" strokeWidth={1.6} aria-hidden="true" />
                                  </button>
                                </span>
                              </div>
                              {fields.filter((column) => column.id !== trackLabelColumn?.id).map((column) => {
                                const raw = track.values[column.id];
                                const filled = raw !== null && raw !== undefined && raw !== "";
                                const named = !column.isDefault
                                  && (filled || column.columnType === "rating" || column.columnType === "camelot_key");
                                return (
                                  <div key={column.id} className={cn(cardFieldClass(column, sideColumnId), named && "flex items-start gap-2")}>
                                    {named ? <span className="label-ko max-w-[40%] shrink-0 truncate leading-[44px] text-muted-foreground">{column.name}</span> : null}
                                    {named ? <div className="min-w-0 flex-1">{cell(column)}</div> : cell(column)}
                                  </div>
                                );
                              })}
                            </div>
                          ) : null}
                        </article>
                      );
                    })}
                  </div>
                ) : null}
              </section>
            );
          })
        )}
        {more}
      </div>

      {/* 넓은 화면: 날짜 묶음(rowgroup)별 표. relative: 표 안의 absolute 요소(머리칸의 sr-only 글자 등)가
          이 스크롤 칸 기준으로 놓여야 잘리고, 페이지 전체를 가로로 넓히지 않는다. */}
      {(!mobile || inlineStarted) && <div className={cn("relative hidden overflow-x-auto", readonly ? "md:block" : "@min-[860px]:fine-hover:block")}>
        <table className="w-full table-fixed border-collapse text-body" style={{ minWidth: tableMinWidth }}>
          <thead>
            <tr>
              {columns.map((column) => (
                <th
                  key={column.id}
                  scope="col"
                  className="label-ko h-9 truncate px-2 text-left text-muted-foreground first:pl-3.5"
                  style={{ width: columnWidth(column, column.id === trackLabelColumn?.id, readonly) }}
                >
                  {column.name}
                </th>
              ))}
              {!readonly ? (
                <th scope="col" className="px-2" style={{ width: 56 }}>
                  <span className="sr-only">트랙 삭제</span>
                </th>
              ) : null}
            </tr>
          </thead>

          {mobile ? null : groupedTracks.length === 0 ? (
            <tbody>
              <tr>
                <td colSpan={columnCount} className="px-2 py-16 text-center text-ui text-muted-foreground">
                  {empty}
                </td>
              </tr>
            </tbody>
          ) : (
            groupedTracks.map(([date, dateRows]: [string, Track[]]) => {
              const collapsed = collapsedDates.has(date);
              return (
                <tbody key={date} className="rows-alt">
                  <tr>
                    <th scope="rowgroup" colSpan={columnCount} className="label-ko h-10 pb-1 pl-2.5 pr-2 pt-3 text-left text-foreground">
                      <button
                        type="button"
                        onClick={() => toggleDate(date)}
                        aria-expanded={!collapsed}
                        className="min-h-8 px-1 hover:bg-plate-key focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {date} <span className="font-mono text-muted-foreground">· {dateRows.length}곡</span>
                      </button>
                    </th>
                  </tr>
                  {!collapsed &&
                    dateRows.map((track) => (
                      <Fragment key={track.id}>
                        <tr className="group" data-digging-track={track.id}>
                          {columns.map((column) => (
                            <td key={column.id} className={cn("h-11 overflow-visible align-middle", readonly ? "px-2 first:pl-3.5" : "px-1 first:pl-2.5")}>
                              <EditableCell
                                trackId={track.id}
                                columnId={column.id}
                                columnName={column.name}
                                columnType={column.columnType}
                                value={column.id === linkId ? trackLink(track) : track.values[column.id]}
                                options={column.options}
                                readonly={readonly}
                                edits={edits}
                                variant="table"
                                emphasis={column.id === trackLabelColumn?.id}
                                onSaved={handleCellSaved}
                              />
                            </td>
                          ))}
                          {!readonly ? (
                            <td className="px-2 align-middle">
                              <button
                                type="button"
                                onClick={() => removeTrack(track)}
                                disabled={isPending}
                                aria-label={`${describeTrack(track)} 삭제`}
                                className="flex size-6 items-center justify-center text-muted-foreground opacity-0 transition-opacity hover:bg-destructive-muted hover:text-destructive focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group-hover:opacity-100 group-focus-within:opacity-100 aria-expanded:opacity-100 disabled:opacity-50 motion-reduce:transition-none"
                              >
                                <Trash2 className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
                              </button>
                            </td>
                          ) : null}
                        </tr>
                      </Fragment>
                    ))}
                </tbody>
              );
            })
          )}

          {/* 인라인 추가 행(readonly 모드 제외). 처음 쓰는 빈 보드는 빈 상태의 "첫 트랙 추가" 하나만 두고, 트랙이 생긴 뒤에 보인다(B-09). */}
          {!readonly && hasTracks && (
            <tbody>
              <InlineAddRow
                onStart={() => setInlineStarted(true)}
                columns={columns}
                onTrackCreated={handleTrackCreated}
              />
            </tbody>
          )}
        </table>
      </div>}

      {/* 트랙 추가 다이얼로그 (AddTrackDialog는 대안 경로 유지) */}
      {!readonly && (
        <>
          <AddTrackDialog
            open={addOpen}
            onOpenChange={setAddOpen}
            columns={columns}
            onTrackCreated={handleTrackCreated}
            focusCreated={focusCreatedTrack}
            onSuccess={() => setAddOpen(false)}
          />
          <ColumnManager
            open={manageOpen}
            onOpenChange={setManageOpen}
            columns={columns}
            onSuccess={handleColumnsRefresh}
          />
        </>
      )}
    </div>
  );
}
