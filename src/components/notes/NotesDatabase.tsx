"use client";

/**
 * Notion database처럼 노트를 표·목록으로 보고, 열 머리로 정렬하고, 맨 아래 행에서 제목만 적어 바로 작성을 시작한다(Notes·MobileNotes 보드).
 * 데이터 소유권은 서버 page가 이미 검증한 행만 받는 것으로 유지하며, 이 component는 서버에 쓰지 않는다.
 */
import { useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent, type KeyboardEvent } from "react";
import Link from "@/components/ui/app-link";
import { Button } from "@/components/ui/button";
import { useProgressRouter } from "@/components/app-shell/NavigationProgress";
import { ArrowDown, ArrowUp, ArrowUpDown, FileText, List, Plus, Table2 } from "lucide-react";
import { assertAccountOwnerMayPersist } from "@/lib/account-terminal-lock";
import { toKstDateInputValue } from "@/lib/date-input";
import { createAccountNotesViewStorageKey } from "@/lib/local-owner-keys";
import { buildNoteCreateHref } from "@/lib/note-create-route";
import { PRIVATE_NOTE_MAX_TITLE_LENGTH } from "@/lib/private-note-continuity";
import {
  DEFAULT_NOTES_SORT,
  DEFAULT_NOTES_VIEW_MODE,
  NOTES_SORT_LABELS,
  filterNotesByScope,
  formatNotesSortValue,
  getNotesSortAria,
  parseNotesSort,
  resolveNotesViewMode,
  sortNotesDatabaseRows,
  toggleNotesSort,
  type NotesDatabaseRow,
  type NotesScope,
  type NotesSort,
  type NotesSortKey,
  type NotesViewMode,
} from "@/lib/notes-database";
import { cn } from "@/lib/utils";
import { PendingNoteCards, PendingNoteRows } from "./NotePlaceholders";
import { SkeletonText } from "@/components/ui/skeleton";
import { NoteSearch } from "./NoteSearch";
import { buildPrivateNoteHref, GroupNoteBadge, NoteRowList, NotesEmptyState } from "./PrivateNoteList";
import { formatListUpdatedLabel, toLedgerDateLabel } from "./note-display";

const NOTES_VIEW_CHANGE_EVENT = "portal:notes-view-change";

function subscribeNotesView(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(NOTES_VIEW_CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(NOTES_VIEW_CHANGE_EVENT, onChange);
  };
}

function readStoredNotesView(storageKey: string): NotesViewMode | null {
  try {
    return resolveNotesViewMode(window.localStorage.getItem(storageKey));
  } catch {
    return null;
  }
}

/** 서버 렌더와 첫 hydration은 기본 보기로 맞추고, 저장된 선택은 client snapshot에서만 읽는다. */
function useNotesViewMode(ownerId: string): [NotesViewMode, (mode: NotesViewMode) => void] {
  const storageKey = createAccountNotesViewStorageKey(ownerId);
  const stored = useSyncExternalStore(
    subscribeNotesView,
    () => readStoredNotesView(storageKey),
    () => null,
  );
  // 저장소를 쓸 수 없는 환경에서도 이번 화면 안에서는 전환이 동작해야 한다.
  const [selected, setSelected] = useState<NotesViewMode | null>(null);
  const setMode = (mode: NotesViewMode) => {
    setSelected(mode);
    try {
      assertAccountOwnerMayPersist(window.localStorage, ownerId);
      window.localStorage.setItem(storageKey, mode);
      window.dispatchEvent(new Event(NOTES_VIEW_CHANGE_EVENT));
    } catch {
      /* localStorage 접근 불가·종료된 계정은 이번 화면에서만 유지한다. */
    }
  };
  return [selected ?? stored ?? DEFAULT_NOTES_VIEW_MODE, setMode];
}

const SORT_OPTIONS: { value: string; label: string }[] = (["date", "updated", "title", "author"] as NotesSortKey[]).flatMap((key) => {
  const isDate = key === "date" || key === "updated";
  return [
    { sort: { key, direction: isDate ? "desc" : "asc" } as NotesSort, label: `${NOTES_SORT_LABELS[key]} · ${isDate ? "최신순" : "가나다순"}` },
    { sort: { key, direction: isDate ? "asc" : "desc" } as NotesSort, label: `${NOTES_SORT_LABELS[key]} · ${isDate ? "오래된순" : "역순"}` },
  ].map(({ sort, label }) => ({ value: formatNotesSortValue(sort), label }));
});

/** 표 열 머리(Notes 보드). 정렬 이름은 `NOTES_SORT_LABELS`를 그대로 쓰고 열 머리만 짧게 쓴다. */
const COLUMN_LABELS: Record<NotesSortKey, string> = { title: "제목", date: "날짜", updated: "수정", author: "작성자" };

function SortableHeader({ column, sort, onSort, className }: {
  column: NotesSortKey;
  sort: NotesSort;
  onSort: (key: NotesSortKey) => void;
  className?: string;
}) {
  const state = getNotesSortAria(sort, column);
  const DirectionIcon = state === "ascending" ? ArrowUp : ArrowDown;
  return (
    <th scope="col" aria-sort={state} className={cn("h-9 px-2 text-left label-ko text-muted-foreground first:pl-3.5", className)}>
      <button
        type="button"
        onClick={() => onSort(column)}
        className={cn(
          "-mx-1 inline-flex h-7 max-w-full touch:min-h-11 touch:min-w-11 items-center gap-1 px-1 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          state !== "none" && "font-medium text-foreground",
        )}
      >
        <span className="truncate">{COLUMN_LABELS[column]}</span>
        {state !== "none" && <DirectionIcon className="size-3 shrink-0" strokeWidth={1.8} aria-hidden="true" />}
      </button>
    </th>
  );
}

function NotesTable({ rows, returnTo, sort, onSort, now, showViews }: {
  rows?: NotesDatabaseRow[];
  returnTo: string;
  sort: NotesSort;
  onSort: (key: NotesSortKey) => void;
  now?: number;
  showViews: boolean;
}) {
  return (
    <table className="w-full table-fixed border-collapse text-body">
      <caption className="sr-only">노트 표. 열 머리를 눌러 정렬합니다.</caption>
      <thead>
        <tr className="bg-muted">
          <SortableHeader column="title" sort={sort} onSort={onSort} />
          <SortableHeader column="date" sort={sort} onSort={onSort} className="w-[140px]" />
          <SortableHeader column="updated" sort={sort} onSort={onSort} className="w-[160px]" />
          <SortableHeader column="author" sort={sort} onSort={onSort} className="w-[100px]" />
          {showViews ? <th scope="col" className="h-9 w-[120px] px-2 text-left label-ko text-muted-foreground">학생 열람</th> : null}
        </tr>
      </thead>
      <tbody className="rows-alt">
        {rows === undefined ? <PendingNoteRows columns={showViews ? 5 : 4} /> : rows.map((row) => (
          // 행 전체를 덮는 제목 링크 하나로 연다(행마다 링크는 하나).
          <tr key={row.id} className="press-row relative">
            <td className="h-11 overflow-hidden pl-3.5 pr-2">
              <Link
                href={buildPrivateNoteHref(row.id, returnTo)}
                className="flex min-w-0 items-center gap-2.5 text-foreground after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
              >
                <FileText className="size-[15px] shrink-0 text-item-note" strokeWidth={1.6} aria-hidden="true" />
                <span className="min-w-0 max-w-[70%] shrink-0 truncate font-medium">{row.title}</span>
                {row.groupName ? <GroupNoteBadge groupName={row.groupName} /> : null}
                <span className="min-w-0 flex-1 truncate text-ui text-muted-foreground">{row.preview}</span>
              </Link>
            </td>
            <td className="truncate px-2 font-mono text-xs text-secondary-foreground">{toLedgerDateLabel(row.dateLabel)}</td>
            <td className="truncate px-2 text-ui text-muted-foreground">{formatListUpdatedLabel(row, now)}</td>
            <td className="truncate px-2 text-ui text-secondary-foreground">{row.authorName ?? "—"}</td>
            {showViews ? (
              <td className="truncate px-2 text-ui text-muted-foreground" data-testid="note-viewed">
                {row.viewedLabel ?? <span className="text-muted-foreground">아직 안 봄</span>}
              </td>
            ) : null}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function NotesDatabase({
  rows,
  studentLabel,
  ownerId,
  returnTo,
  returnFallback,
  composerPath,
  searchAction,
  query,
  totalCount,
  emptyMessage,
  now,
  scopeFilter = false,
}: {
  rows: NotesDatabaseRow[];
  /** 관리자 학생별 노트 목록에 표시할 대상 학생. 열람값은 서버가 허용한 행만 쓴다. */
  studentLabel?: string;
  /** 보기 선택을 기억할 현재 로그인 계정. */
  ownerId: string;
  returnTo: string;
  returnFallback: string;
  /** 새 노트 full-page composer 경로(대상 학생 문맥 포함). */
  composerPath: string;
  searchAction: string;
  query: string;
  totalCount: number;
  emptyMessage: string;
  /** 서버 기준 시각(`getRequestNow()`). 주면 하루 안 수정은 "2시간 전"처럼, 같은 해 날짜는 좁은 화면에서 월·일로 줄인다. */
  now?: number;
  /** 그 학생에게 그룹이 있으면 "전체 · 내 노트 · 그룹 노트" 보기를 보인다(rows에는 그룹 노트도 들어 있다). */
  scopeFilter?: boolean;
}) {
  const quickHintId = useId();
  const router = useProgressRouter();
  const [view, setView] = useNotesViewMode(ownerId);
  const [sort, setSort] = useState<NotesSort>(DEFAULT_NOTES_SORT);
  const [adding, setAdding] = useState(false);
  const [draftTitle, setDraftTitle] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const restoreFocusRef = useRef(false);
  const [scope, setScope] = useState<NotesScope>("all");
  const scopedRows = scopeFilter ? filterNotesByScope(rows, scope) : rows;
  const sortedRows = sortNotesDatabaseRows(scopedRows, sort);
  // 제목 240 + 날짜·수정·작성자 400 + 관리자 열람 120. 보기 선호와 정렬은 폭이 바뀌어도 유지한다.
  const showViews = rows.some((row) => row.viewedLabel !== undefined);

  useEffect(() => {
    if (adding) {
      inputRef.current?.focus();
    } else if (restoreFocusRef.current) {
      restoreFocusRef.current = false;
      addButtonRef.current?.focus();
    }
  }, [adding]);

  const startAdding = () => {
    if (adding) inputRef.current?.focus();
    else setAdding(true);
  };

  const cancelAdding = (restoreFocus: boolean) => {
    restoreFocusRef.current = restoreFocus;
    setAdding(false);
    setDraftTitle("");
  };

  const submitQuickNote = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // 노트는 본문이 있어야 저장되므로 여기서는 만들지 않고 제목·오늘 날짜를 담아 작성 화면으로 보낸다.
    router.push(buildNoteCreateHref({
      pathname: composerPath,
      defaultTitle: draftTitle,
      defaultDate: toKstDateInputValue(),
      returnTo,
      returnFallback,
    }));
  };

  const handleQuickKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key === "Escape" && !event.nativeEvent.isComposing && event.keyCode !== 229) {
      event.preventDefault();
      cancelAdding(true);
      return;
    }
    // 한글 조합을 확정하는 Enter는 제출로 보지 않는다.
    if (event.key === "Enter" && (event.nativeEvent.isComposing || event.keyCode === 229)) {
      event.preventDefault();
    }
  };

  // 처음 쓰는 빈 목록은 빈 상태 카드 안의 "첫 노트 쓰기" 하나만 둔다(목록 아래 "+ 새 노트" 줄은 노트가 생긴 뒤에).
  const firstUse = totalCount === 0 && !query;
  const emptyAction = firstUse && !adding ? (
    <Button ref={addButtonRef} type="button" variant="outline" className="mt-1" onClick={startAdding}>
      <Plus className="size-3.5" strokeWidth={1.8} aria-hidden="true" />첫 노트 쓰기
    </Button>
  ) : undefined;

  const countLabel = query
    ? `전체 ${totalCount}개 중 ${scopedRows.length}개`
    : scope === "all" || !scopeFilter ? `노트 ${totalCount}개` : `노트 ${scopedRows.length}개`;

  return (
    <NotesDatabaseLayout
      showViews={showViews}
      query={query}
      data={{ sortedRows, studentLabel, returnTo, searchAction, countLabel, emptyMessage, emptyAction, now, scopeFilter, view, setView, sort, setSort, scope, setScope }}
    >
      <>
        {adding ? (
          <form
            onSubmit={submitQuickNote}
            onKeyDown={handleQuickKeyDown}
            onBlur={(event) => {
              if (draftTitle.trim()) return;
              const next = event.relatedTarget;
              if (next && (next === inputRef.current || next === submitRef.current)) return;
              cancelAdding(false);
            }}
            className="flex min-h-11 items-center gap-2 bg-panel px-3.5 py-1"
          >
            <Plus className="size-3.5 shrink-0 text-muted-foreground" strokeWidth={1.8} aria-hidden="true" />
            <input
              ref={inputRef}
              type="text"
              value={draftTitle}
              onChange={(event) => setDraftTitle(event.target.value)}
              maxLength={PRIVATE_NOTE_MAX_TITLE_LENGTH}
              aria-label="새 노트 제목"
              aria-describedby={quickHintId}
              placeholder="새 노트 제목"
              className="h-11 min-w-0 flex-1 rounded-sm bg-transparent px-2 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:fine-hover:h-9 md:fine-hover:text-ui"
            />
            <span id={quickHintId} className="sr-only shrink-0 text-xs text-muted-foreground @min-[460px]:not-sr-only">Enter로 작성 · Esc로 취소</span>
            <Button ref={submitRef} type="submit" variant="outline" onMouseDown={(event) => event.preventDefault()}>
              작성
            </Button>
          </form>
        ) : firstUse ? null : (
          <button
            ref={addButtonRef}
            type="button"
            onClick={startAdding}
            className="flex h-11 w-full items-center gap-2 rounded-sm text-left px-3.5 text-ui text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring max-md:text-body"
          >
            <Plus className="size-3.5" strokeWidth={1.8} aria-hidden="true" />새 노트
          </button>
        )}
      </>
    </NotesDatabaseLayout>
  );
}

type DatabaseDisplay = {
  sortedRows: NotesDatabaseRow[];
  studentLabel?: string;
  returnTo: string;
  searchAction: string;
  countLabel: string;
  emptyMessage: string;
  /** 처음 쓰는 빈 목록의 주 행동(빈 상태 카드 안). */
  emptyAction?: React.ReactNode;
  now?: number;
  scopeFilter: boolean;
  view: NotesViewMode;
  setView: (mode: NotesViewMode) => void;
  sort: NotesSort;
  setSort: React.Dispatch<React.SetStateAction<NotesSort>>;
  scope: NotesScope;
  setScope: (scope: NotesScope) => void;
};

/** 계정별 보기 저장소와 빠른 작성 폼은 완료된 화면만 사용한다. */
export function NotesDatabaseLayout({ showViews, query, data, children }: {
  showViews: boolean;
  query: string;
  data?: DatabaseDisplay;
  children?: React.ReactNode;
}) {
  const { scopeFilter, view = DEFAULT_NOTES_VIEW_MODE, sort = DEFAULT_NOTES_SORT, scope = "all", searchAction = "/dashboard/student/notes" } = data ?? {};
  const searchId = useId();
  const layout = showViews
    ? { controls: "@min-[760px]:flex", wide: "@min-[760px]:block", compact: "@min-[760px]:hidden" }
    : { controls: "@min-[640px]:flex", wide: "@min-[640px]:block", compact: "@min-[640px]:hidden" };
  const viewButton = (mode: NotesViewMode, label: string, Icon: typeof List) => (
    <button
      type="button"
      aria-pressed={view === mode}
      onClick={() => data?.setView(mode)}
      className={cn(
        "inline-flex h-7 items-center gap-1.5 touch:min-h-11 touch:min-w-11 rounded-md px-2.5 text-ui transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        view === mode ? "bg-muted font-medium text-foreground" : "text-secondary-foreground hover:bg-plate-key hover:text-foreground",
      )}
    >
      <Icon className="size-3.5" strokeWidth={1.6} aria-hidden="true" />{label}
    </button>
  );

  const count = data ? <span role="status">{data.countLabel}</span> : <SkeletonText className="w-16" />;

  const scopeButton = (value: NotesScope, label: string) => (
    <button
      type="button"
      aria-pressed={scope === value}
      onClick={() => data?.setScope(value)}
      className={cn(
        "inline-flex h-11 items-center justify-center rounded-touch px-3 text-ui transition-colors touch:min-w-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:fine-hover:h-7 md:rounded-md md:px-2.5",
        scope === value ? "bg-muted font-medium text-foreground" : "text-secondary-foreground hover:bg-plate-key hover:text-foreground",
      )}
    >
      {label}
    </button>
  );

  return (
    <section aria-label="노트 데이터베이스" className="@container flex flex-col gap-1 md:gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="보기" className={cn("hidden items-center gap-1", layout.controls)}>
          {viewButton("table", "표", Table2)}
          {viewButton("list", "목록", List)}
          <span className="ml-2 text-ui text-muted-foreground">{count}</span>
        </div>
        {scopeFilter ? (
          <div role="group" aria-label="노트 범위" className="flex items-center gap-1 touch:gap-2 max-md:w-full">
            {scopeButton("all", "전체")}
            {scopeButton("personal", "내 노트")}
            {scopeButton("group", "그룹 노트")}
          </div>
        ) : null}
        <div className="flex min-w-0 flex-wrap items-center gap-2 max-md:w-full">
          <NoteSearch id={searchId} action={searchAction} query={query} />
          <span id={`${searchId}-scope`} className="sr-only">전체 기간에서 띄어 쓴 단어를 모두 포함한 노트를 찾습니다.</span>
          <SortSelect id={`${searchId}-sort`} sort={sort} onChange={(value) => data?.setSort(value)} className={cn("hidden", layout.controls)} />
        </div>
      </div>

      {/* 좁은 화면만: 개수와 정렬 한 줄. 넓은 화면의 개수는 보기 전환 옆에 있다. */}
      <div className={cn("flex h-11 items-center justify-between gap-3 px-3.5", layout.compact)}>
        <span className="text-ui text-muted-foreground">{count}</span>
        <SortSelect id={`${searchId}-sort-mobile`} sort={sort} onChange={(value) => data?.setSort(value)} compact />
      </div>

      <div>
        {data && data.sortedRows.length === 0 ? (
          <NotesEmptyState message={scopeFilter && scope === "group" && !query ? "아직 그룹 노트가 없습니다." : data.emptyMessage}>{data.emptyAction}</NotesEmptyState>
        ) : (
          <>
            <div className={cn("hidden", layout.wide)}>
              {view === "table" ? (
                <NotesTable
                  rows={data?.sortedRows}
                  returnTo={data?.returnTo ?? searchAction}
                  sort={sort}
                  onSort={(key) => data?.setSort((current) => toggleNotesSort(current, key))}
                  now={data?.now}
                  showViews={showViews}
                />
              ) : data ? (
                <NoteRowList rows={data.sortedRows} returnTo={data.returnTo} now={data.now} />
              ) : null}
            </div>
            <div className={layout.compact}>
              {data ? (
                <NoteRowList rows={data.sortedRows} returnTo={data.returnTo} now={data.now} compact studentLabel={data.studentLabel} />
              ) : (
                <ul className="rows-alt flex flex-col"><PendingNoteCards /></ul>
              )}
            </div>
          </>
        )}
        {children}
      </div>
    </section>
  );
}

function SortSelect({ id, sort, onChange, compact = false, className }: {
  id: string;
  sort: NotesSort;
  onChange: (sort: NotesSort) => void;
  /** 좁은 화면: 선 없는 44px 버튼 모양. */
  compact?: boolean;
  className?: string;
}) {
  const value = formatNotesSortValue(sort);
  return (
    // 보이는 글자는 개수와 같은 13px이고, 누르는 select는 투명하게 덮는다(16px 미만이면 iOS가 화면을 확대한다).
    <div
      className={cn(
        "relative inline-flex shrink-0 items-center gap-1.5 text-ui text-secondary-foreground transition-colors hover:text-foreground has-[select:focus-visible]:ring-2 has-[select:focus-visible]:ring-ring",
        compact ? "-mr-2 h-11 px-2" : "h-8 bg-plate-key px-2.5 hover:bg-plate-key-hi touch:min-h-11",
        className,
      )}
    >
      <label htmlFor={id} className="sr-only">정렬</label>
      <ArrowUpDown className="size-3.5 shrink-0" strokeWidth={1.6} aria-hidden="true" />
      <span aria-hidden="true">{SORT_OPTIONS.find((option) => option.value === value)?.label}</span>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(parseNotesSort(event.target.value) ?? DEFAULT_NOTES_SORT)}
        className="absolute inset-0 size-full cursor-pointer appearance-none text-base opacity-0"
      >
        {SORT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </div>
  );
}
