/**
 * @file src/components/student-portal/AllItemsLayout.tsx
 * @description 전체 보기(캔버스 CalendarAll·MobileCalendarAll): 개수가 붙은 유형 알약, 제목 검색, 정렬과
 * 넓은 화면의 표(제목·유형·날짜), 좁은 화면의 두 줄 목록. 새 항목은 화면 머리의 "새로 만들기"가 맡는다.
 */
"use client";

import { useId, useRef, useState } from "react";
import { ArrowDownUp, ChevronDown, Search } from "lucide-react";
import {
  getUnifiedItemKey,
  type UnifiedItem,
  type UnifiedItemType,
} from "@/lib/utils/unifiedItemUtils";
import {
  describeUnifiedItemRow,
  UnifiedItemStudentChip,
  UNIFIED_ITEM_TYPE_DOT_CLASS,
  UNIFIED_ITEM_TYPE_LABELS,
  UNIFIED_ITEM_TYPES,
  UnifiedItemDot,
} from "@/components/ui/unified-item-type";
import { EmptyState } from "@/components/ui/empty-state";
import { SkeletonRows, SkeletonText } from "@/components/ui/skeleton";
import { formatLedgerDate } from "@/components/calendar/calendar-dates";
import { Input } from "@/components/ui/input";
import {
  resolveUnifiedItemSort,
  sortUnifiedItems,
  UNIFIED_ITEM_SORT_LABELS,
  type UnifiedItemSort,
} from "@/lib/unified-item-views";
import { cn } from "@/lib/utils";

const NARROW_ITEM =
  "flex w-full flex-col gap-0.5 px-3.5 py-[11px] text-left text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

function TypeLabel({ item }: { item: UnifiedItem }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <UnifiedItemDot item={item} />
      <span className="truncate">
        {UNIFIED_ITEM_TYPE_LABELS[item.type]}
        {item.source.kind !== "PORTAL" ? ` · ${item.source.label}` : null}
      </span>
    </span>
  );
}

function SortSelect({ sort, onChange }: { sort: UnifiedItemSort; onChange: (sort: UnifiedItemSort) => void }) {
  return (
    <label className="relative -mr-2 flex items-center md:mr-0">
      <span className="sr-only">정렬</span>
      <ArrowDownUp className="pointer-events-none absolute left-2 size-3.5 text-secondary-foreground md:hidden" strokeWidth={1.6} aria-hidden="true" />
      <select
        value={sort}
        onChange={(event) => onChange(resolveUnifiedItemSort(event.target.value))}
        className="h-11 appearance-none rounded-touch bg-background pl-7 pr-2 text-base text-secondary-foreground field-sizing-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:bg-muted md:pl-2.5 md:pr-7 md:fine-hover:h-8 md:fine-hover:text-ui"
      >
        {(Object.entries(UNIFIED_ITEM_SORT_LABELS) as [UnifiedItemSort, string][]).map(([value, label]) => (
          <option key={value} value={value}>{label}</option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2 hidden size-3.5 text-secondary-foreground md:block" strokeWidth={1.6} aria-hidden="true" />
    </label>
  );
}

/** 상세 패널·편집기를 붙이기 전에도 같은 검색·유형·정렬·표를 그린다. */
export function AllItemsLayout({
  items = [],
  showSpaceContext,
  showStudentChip = false,
  initialType = null,
  onInitialTypeCleared,
  onOpen,
  children,
}: {
  items?: UnifiedItem[];
  showSpaceContext: boolean;
  showStudentChip?: boolean;
  initialType?: UnifiedItemType | null;
  onInitialTypeCleared?: () => void;
  onOpen?: (item: UnifiedItem) => void;
  children?: React.ReactNode;
}) {
  const pending = !onOpen;
  const [activeTypes, setActiveTypes] = useState<Set<UnifiedItemType>>(
    new Set(initialType ? [initialType] : UNIFIED_ITEM_TYPES),
  );
  const searchRef = useRef<HTMLInputElement>(null);
  const typeHintId = useId();
  const [showTypeHint, setShowTypeHint] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<UnifiedItemSort>("date-desc");

  // 바깥에서 다른 유형으로 바로 들어오면 그 유형만 보이게 맞춘다. 이전 값과 렌더 중에 비교한다.
  const [appliedInitialType, setAppliedInitialType] = useState(initialType);
  if (appliedInitialType !== initialType) {
    setAppliedInitialType(initialType);
    setShowTypeHint(false);
    if (initialType) setActiveTypes(new Set([initialType]));
  }

  const toggleType = (type: UnifiedItemType) => {
    if (activeTypes.size === 1 && activeTypes.has(type)) {
      setShowTypeHint(true);
      return;
    }
    setShowTypeHint(false);
    if (initialType) onInitialTypeCleared?.();
    setActiveTypes((prev) => {
      const next = new Set(prev);
      if (next.has(type)) {
        next.delete(type);
      } else {
        next.add(type);
      }
      return next;
    });
  };

  // 타입 토글 + 제목 검색 결합
  const normalizedQuery = query.trim().toLowerCase();
  const filtered = sortUnifiedItems(
    items.filter((i) => {
      if (!activeTypes.has(i.type)) return false;
      if (!normalizedQuery) return true;
      return i.title.toLowerCase().includes(normalizedQuery);
    }),
    sort,
  );
  const countLabel = pending ? <SkeletonText /> : filtered.length === items.length ? `${items.length}개 항목` : `전체 ${items.length}개 중 ${filtered.length}개`;
  const dateSort = sort === "date-desc" ? "descending" : sort === "date-asc" ? "ascending" : undefined;

  return (
    <div className="flex flex-col md:gap-5">
      {/* 검색 → 유형 → 정렬 순서로 Tab과 화면의 순서를 맞춘다. */}
      <div className="flex flex-col gap-2 px-5 pt-3 md:flex-row md:flex-wrap md:items-center md:gap-3 md:px-0 md:pt-0">
        <label className="relative flex min-w-0 items-center md:w-[220px]">
          <span className="sr-only">제목 검색</span>
          <Search className="pointer-events-none absolute left-3.5 size-4 text-muted-foreground md:left-2.5 md:size-3.5" strokeWidth={1.8} aria-hidden="true" />
          <Input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="제목 검색"
            className="pl-10 pr-3.5 md:h-8 md:pl-8 md:pr-3 md:text-ui"
          />
        </label>
        <div
          role="group"
          aria-label="유형"
          className="-mr-5 flex gap-1 pr-5 scroll-row touch:gap-2 md:mr-0 md:flex-wrap md:overflow-visible md:pr-0"
        >
          {UNIFIED_ITEM_TYPES.map((type) => {
            const active = activeTypes.has(type);
            return (
              <button
                key={type}
                type="button"
                onClick={() => toggleType(type)}
                aria-pressed={active}
                aria-describedby={active && activeTypes.size === 1 ? typeHintId : undefined}
                className="flex h-11 shrink-0 items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:fine-hover:h-7 touch:min-w-11"
              >
                <span
                  className={cn(
                    "inline-flex h-8 items-center gap-[5px] px-2.5 text-ui transition-colors duration-[var(--duration-fast)] motion-reduce:transition-none md:h-7 md:gap-1.5 md:text-xs",
                    // 패밀리룩 칩: 켜진 유형은 뒤집어(글자색 바탕) 보이고, 꺼진 유형은 키 톤에 옅은 글자다(취소선 없음).
                    active ? "bg-primary text-primary-foreground" : "bg-plate-key text-muted-foreground hover:bg-plate-key-hi hover:text-foreground",
                  )}
                >
                  <span aria-hidden="true" className={cn("size-1.5 shrink-0", UNIFIED_ITEM_TYPE_DOT_CLASS[type])} />
                  {UNIFIED_ITEM_TYPE_LABELS[type]}
                  <span className={cn("font-mono", active ? "opacity-70" : "text-muted-foreground")}>
                    {pending ? <SkeletonText className="w-[1ch]" /> : items.filter((i) => i.type === type).length}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex h-11 items-center justify-between md:ml-auto md:h-auto">
          <p className="text-ui text-muted-foreground md:hidden" aria-live="polite">{countLabel}</p>
          <SortSelect sort={sort} onChange={setSort} />
        </div>
      </div>
      <span id={typeHintId} className="sr-only">최소 한 유형은 켜 두세요.</span>
      <div role={pending ? undefined : "status"} className={showTypeHint ? "mx-5 py-2 text-ui text-secondary-foreground md:mx-0 md:py-0" : "sr-only"}>
        {showTypeHint ? "최소 한 유형은 켜 두세요." : null}
      </div>
      <p className="label-ko hidden text-muted-foreground md:block" aria-live="polite">{countLabel}</p>

      {!pending && filtered.length === 0 ? (
        <EmptyState
          className="mx-5 md:mx-0"
          title={normalizedQuery ? "검색 결과가 없습니다." : "항목이 없습니다."}
          description={normalizedQuery ? "다른 검색어로 찾거나 검색어를 지우세요." : "유형 필터를 켜거나 새 항목을 만들면 여기에 보입니다."}
          action={normalizedQuery ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                searchRef.current?.focus();
              }}
              className="inline-flex h-11 items-center bg-plate-key px-3.5 text-ui font-medium text-foreground hover:bg-plate-key-hi md:fine-hover:h-9 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              검색어 지우기
            </button>
          ) : undefined}
        />
      ) : (
        <>
          {/* 넓은 화면: 표 */}
          <table className="hidden w-full max-w-[1080px] table-fixed border-collapse text-body md:table md:mx-auto">
            <thead>
              <tr className="bg-muted">
                <th scope="col" aria-sort={sort === "title" ? "ascending" : undefined} className={cn("h-9 px-3.5 text-left label-ko", sort === "title" ? "font-medium text-foreground" : "font-normal text-muted-foreground")}>
                  제목{sort === "title" ? " ↑" : ""}
                </th>
                <th scope="col" className={cn("w-[140px] px-3.5 text-left label-ko", sort === "type" ? "font-medium text-foreground" : "font-normal text-muted-foreground")}>
                  유형
                </th>
                <th scope="col" aria-sort={dateSort} className={cn("w-40 px-3.5 text-left label-ko", dateSort ? "font-medium text-foreground" : "font-normal text-muted-foreground")}>
                  날짜{dateSort === "descending" ? " ↓" : dateSort === "ascending" ? " ↑" : ""}
                </th>
              </tr>
            </thead>
            <tbody className="rows-alt">
              {pending ? [0, 1, 2, 3].map((i) => (
                <tr key={i}>
                  <td className="h-11 px-3.5"><SkeletonText /></td>
                  <td className="px-3.5"><SkeletonText className="w-16" /></td>
                  <td className="px-3.5"><SkeletonText className="w-24" /></td>
                </tr>
              )) : null}
              {filtered.map((item) => (
                // 행 어디를 눌러도 열리고, 키보드·보조기기는 제목 버튼을 쓴다(버튼 클릭이 행으로 올라와도 같은 동작).
                <tr
                  key={getUnifiedItemKey(item)}
                  onClick={() => onOpen?.(item)}
                  className="cursor-pointer transition-colors duration-[var(--duration-fast)] press-row motion-reduce:transition-none"
                >
                  <td className="h-11 overflow-hidden px-3.5">
                    <button
                      type="button"
                      aria-label={describeUnifiedItemRow(item, formatLedgerDate(item, { withYear: true }), showSpaceContext)}
                      onClick={() => onOpen?.(item)}
                      className={cn(
                        "w-full rounded-sm text-left touch:min-h-11 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        showStudentChip ? "flex min-w-0 items-center gap-2" : "block truncate",
                      )}
                    >
                      {showStudentChip ? (
                        <>
                          <UnifiedItemStudentChip label={item.space.label} />
                          <span className="min-w-0 truncate">{item.title}</span>
                        </>
                      ) : item.title}
                    </button>
                  </td>
                  <td className="px-3.5 text-ui text-secondary-foreground"><TypeLabel item={item} /></td>
                  <td className="px-3.5 font-mono text-xs text-secondary-foreground">{formatLedgerDate(item, { withYear: true })}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* 좁은 화면: 두 줄 목록 */}
          <ul className="rows-alt flex flex-col px-5 pb-8 md:hidden">
            {pending ? (
              <SkeletonRows className={NARROW_ITEM}>
                <span className="text-md"><SkeletonText className="w-48" /></span>
                <span className="text-xs"><SkeletonText /></span>
              </SkeletonRows>
            ) : null}
            {filtered.map((item) => (
              <li key={getUnifiedItemKey(item)}>
                <button
                  type="button"
                  aria-label={describeUnifiedItemRow(item, formatLedgerDate(item, { withYear: true }), showSpaceContext)}
                  onClick={() => onOpen?.(item)}
                  className={NARROW_ITEM}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {showStudentChip ? <UnifiedItemStudentChip label={item.space.label} /> : null}
                    <span className="min-w-0 truncate text-md">{item.title}</span>
                  </span>
                  <span className="flex items-center gap-2 text-xs text-secondary-foreground">
                    <TypeLabel item={item} />
                    <span className="font-mono text-muted-foreground">{formatLedgerDate(item, { withYear: false })}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {children}
    </div>
  );
}
