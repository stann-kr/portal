"use client";

import { useEffect, useId, useRef, type Dispatch, type ReactNode, type Ref, type SetStateAction } from "react";
import { CalendarRange, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, FIELD_BOX_CLASS } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** 날짜 입력값(YYYY-MM-DD)을 기간 버튼의 짧은 표시(MM.DD)로. */
function shortDateInput(value: string): string {
  return value.length === 10 ? `${value.slice(5, 7)}.${value.slice(8, 10)}` : value;
}

const inert = () => {};

/** 입력과 기간 패널의 자리는 고정한다. 행이 없다는 사실은 조회를 마친 뒤에만 알 수 있다. */
export function TrackTools({ heading, readonly = false, filters }: {
  heading?: ReactNode;
  readonly?: boolean;
  filters?: {
    hasTracks: boolean;
    showFilters: boolean;
    dateFrom: string;
    dateTo: string;
    setDateFrom: (value: string) => void;
    setDateTo: (value: string) => void;
    rangeOpen: boolean;
    setRangeOpen: Dispatch<SetStateAction<boolean>>;
    searchQuery: string;
    setSearchQuery: (value: string) => void;
    searchRef: Ref<HTMLInputElement>;
    searchCount: string;
    onManage: () => void;
    onAdd: () => void;
  };
}) {
  const {
    hasTracks = true, showFilters = true,
    dateFrom = "", dateTo = "", setDateFrom = inert, setDateTo = inert,
    rangeOpen = false, setRangeOpen = inert,
    searchQuery = "", setSearchQuery = inert, searchRef, searchCount,
  } = filters ?? {};
  const rangeId = useId();
  const rangeTriggerRef = useRef<HTMLButtonElement>(null);
  const rangePanelRef = useRef<HTMLDivElement>(null);

  // 넓은 화면의 기간 패널은 바깥을 누르면 닫는다(좁은 화면은 항상 펼친 입력이다).
  useEffect(() => {
    if (!rangeOpen) return;
    const closeOutside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (rangePanelRef.current?.contains(target) || rangeTriggerRef.current?.contains(target)) return;
      setRangeOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [rangeOpen, setRangeOpen]);

  // 트랙 글자 검색: 날짜 필터 옆. 입력하는 대로 거르고 "12곡 중 3곡"을 보인다. 좁은 화면은 16px 글자(확대 방지).
  const trackSearch = (
    <div className="flex flex-col gap-1 md:flex-row md:items-center md:gap-2">
      <label className={cn(FIELD_BOX_CLASS, "flex h-11 items-center gap-2 px-2.5 text-muted-foreground md:fine-hover:h-9 md:w-60 md:rounded-md")}>
        <Search className="size-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
        <span className="sr-only">트랙 찾기</span>
        <input
          ref={searchRef}
          type="search"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder="제목·아티스트·메모로 찾기"
          enterKeyHint="search"
          className="h-full min-w-0 flex-1 border-0 bg-transparent text-base touch:min-h-11 text-foreground outline-none placeholder:text-muted-foreground md:fine-hover:text-body"
        />
      </label>
      <span role={filters ? "status" : undefined} className="text-xs text-muted-foreground empty:hidden md:whitespace-nowrap">
        {searchCount}
      </span>
    </div>
  );
  const rangeLabel = dateFrom && dateTo
    ? `${shortDateInput(dateFrom)} – ${shortDateInput(dateTo)}`
    : dateFrom ? `${shortDateInput(dateFrom)} 이후`
      : dateTo ? `${shortDateInput(dateTo)} 이전` : "기간 전체";
  const closeRange = () => {
    setRangeOpen(false);
    rangeTriggerRef.current?.focus();
  };

  // 날짜 범위: 좁은 화면은 늘 펼친 두 칸, 넓은 화면은 관리자 보기에서 한 줄 입력·학생 보기에서 "기간" 버튼의 패널.
  const dateRange = (
    <div
      ref={rangePanelRef}
      id={rangeId}
      role="group"
      aria-label="기간"
      onKeyDown={(event) => {
        if (event.key === "Escape" && rangeOpen) {
          event.preventDefault();
          closeRange();
        }
      }}
      className={cn(
        "grid grid-cols-2 gap-2",
        readonly
          ? "md:flex md:items-end"
          : cn(
            "md:absolute md:right-0 md:top-full md:z-[var(--z-dropdown)] md:mt-2 md:w-80 md:bg-surface-elevated md:p-3 md:shadow-floating",
            rangeOpen ? "md:grid" : "md:hidden",
          ),
      )}
    >
      <label htmlFor="digging-date-from" className="flex flex-col gap-1 text-xs text-muted-foreground">
        시작일
        <Input
          id="digging-date-from"
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          className={cn("px-2 font-mono text-foreground max-md:font-sans", readonly && "md:h-9 md:w-36 md:px-2 md:text-xs")}
        />
      </label>
      <label htmlFor="digging-date-to" className="flex flex-col gap-1 text-xs text-muted-foreground">
        종료일
        <Input
          id="digging-date-to"
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          className={cn("px-2 font-mono text-foreground max-md:font-sans", readonly && "md:h-9 md:w-36 md:px-2 md:text-xs")}
        />
      </label>
      {(dateFrom || dateTo) && (
        <Button
          type="button"
          variant="ghost"
          onClick={() => { setDateFrom(""); setDateTo(""); }}
          className="col-span-2 h-11 justify-self-start md:col-span-1 md:h-9"
        >
          초기화
        </Button>
      )}
    </div>
  );

  return (
    <>
      {/* 넓은 화면 도구는 "트랙" 띠와 같은 36px이고, 터치에서 44px로 커지면 띠도 같이 늘어난다. */}
      {/* 검색과 기간은 한 벌만 그려 폭이 바뀌어도 값과 초점을 보존한다. */}
      <div className={cn("relative flex flex-col gap-3 md:flex-row md:flex-wrap md:justify-between md:gap-4", readonly ? "md:items-end" : "md:items-stretch")}>
        {heading ? <div className="sr-only md:not-sr-only md:flex md:min-w-48 md:flex-1 md:flex-col md:gap-1">{heading}</div> : null}
        <div className="flex min-w-0 flex-col gap-3 md:ml-auto md:flex-row md:flex-wrap md:items-end md:gap-2">
          {showFilters ? trackSearch : null}
          {!readonly ? (
            <div className="hidden flex-wrap items-center gap-2 md:flex">
              {showFilters ? (
                <Button
                  ref={rangeTriggerRef}
                  type="button"
                  variant="outline"
                  aria-expanded={rangeOpen}
                  aria-controls={rangeId}
                  onClick={() => setRangeOpen((open) => !open)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape" && rangeOpen) {
                      event.preventDefault();
                      setRangeOpen(false);
                    }
                  }}
                  className="h-9 px-2.5 text-secondary-foreground"
                >
                  <CalendarRange className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
                  {rangeLabel}
                </Button>
              ) : null}
              <Button type="button" variant="outline" onClick={filters?.onManage} className="h-9 px-2.5 text-secondary-foreground">
                컬럼
              </Button>
              {hasTracks ? (
                <Button type="button" onClick={filters?.onAdd} className="h-9 touch:min-h-11">
                  <Plus className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
                  트랙 추가
                </Button>
              ) : null}
            </div>
          ) : null}
          {showFilters ? dateRange : null}
        </div>
      </div>

      {!readonly ? (
        // 좁은 화면: 위쪽 막대가 트랙 추가를 맡고, 컬럼 관리는 기간 아래 보조 줄에 둔다.
        <div className="-mt-1 flex justify-end md:hidden">
          <Button type="button" variant="ghost" onClick={filters?.onManage} className="h-11 text-body">
            컬럼 관리
          </Button>
        </div>
      ) : null}
    </>
  );
}
