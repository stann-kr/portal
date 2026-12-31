/**
 * @file src/components/qna/ThreadList.tsx
 * @description Q&A 스레드 목록(캔버스 Qna·MobileQna·AdminStudentQna 보드).
 * 상태 필터와 검색은 주소에 남겨 상세·작성·휴지통을 다녀와도 같은 목록 문맥을 연다.
 * 상태 탭은 이미 받은 목록을 화면에서 거르는 것이라 서버를 거치지 않고 바로 바꾸고 주소만 고친다(전에는 탭마다 문서를 다시 받았다).
 * 검색은 서버가 찾으므로 앱 안 이동(SoftGetForm)으로 보낸다.
 */
"use client";

import { useEffect, useState, useId } from "react";
import Link from "@/components/ui/app-link";
import { ChevronDown, MessageCircle } from "lucide-react";
import { useTabLocation } from "@/components/app-shell/tabs/tab-location";
import { useProgressRouter } from "@/components/app-shell/NavigationProgress";
import type { QnaStatus } from "@/db/schema";
import { QNA_FILTER_TABS, type QnaFilterTab } from "@/lib/qna-status";
import { buildQnaFilterHref, buildQnaSearchHref, buildQnaStudentHref } from "@/lib/qna-routes";
import { DocumentSearchInput } from "@/components/ui/document-search-input";
import { SoftGetForm } from "@/components/ui/soft-get-form";
import { SkeletonRows, SkeletonText } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { ActiveTabRow } from "@/components/ui/active-tab-row";
import { cn } from "@/lib/utils";
import { formatKstMonthDay } from "@/lib/kst-format";
import { QnaStatusLabel } from "./qna-display";
import { setQnaListFilter } from "./qna-list-filter";
import { NativeSelect } from "@/components/ui/native-select";

type Thread = {
  id: string;
  title: string;
  status: QnaStatus;
  createdAt: Date | null | undefined;
  studentName: string | null | undefined;
  studentArchived?: boolean;
  studentEmail: string | null | undefined;
  searchPreview?: string;
};

interface ThreadListProps {
  threads: Thread[];
  pending?: boolean;
  isAdmin: boolean;
  returnTo?: string;
  filter?: QnaFilterTab;
  query?: string;
  /**
   * chips(기본): 학생 상세 같은 화면 안의 작은 상태 칩(AdminStudentQna 보드).
   * tabs: Q&A 화면의 밑줄 탭(Qna·MobileQna 보드). 좁은 화면에서 탭 줄이 화면 끝까지(좌우 20px 여백 밖) 닿는다.
   */
  variant?: "tabs" | "chips";
  /** 관리자 Q&A 화면의 학생 필터(질문한 학생이 둘 이상일 때). 고르면 `?qnaStudent=`로 다시 연다. */
  studentFilter?: { options: ReadonlyArray<{ id: string; label: string }>; selected: string | null };
}

function threadRowClass(twoLine: boolean) {
  return cn(
    "flex flex-col gap-1 px-3.5 py-3 text-foreground press-row focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none",
    "md:flex-row md:items-center md:gap-3.5",
    twoLine ? "md:min-h-14 md:py-2" : "md:h-13 md:py-0",
  );
}

export function ThreadList({
  pending = false,
  threads,
  isAdmin,
  returnTo = "/dashboard/qna",
  filter = "ALL",
  query = "",
  variant = "chips",
  studentFilter,
}: ThreadListProps) {
  const searchInputId = useId();
  const router = useProgressRouter();
  const tab = useTabLocation();
  // 서버가 다시 그리면(검색·뒤로가기·새로고침) 그때 주소의 필터를 따른다. 화면 안 탭 변경은 주소도 함께 바꾸므로 어긋나지 않는다.
  const [rendered, setRendered] = useState({ filter, threads });
  const [current, setCurrent] = useState(filter);
  if (rendered.filter !== filter || rendered.threads !== threads) {
    setRendered({ filter, threads });
    setCurrent(filter);
  }
  // 서버가 새로 그리면 머리 링크도 서버 값을 따르게 비우고, 화면을 떠나면 지운다.
  useEffect(() => {
    if (pending || tab?.active === false) return;
    setQnaListFilter(null);
    return () => setQnaListFilter(null);
  }, [pending, rendered, tab?.active]);
  const selectFilter = (next: QnaFilterTab) => {
    if (next === current) return;
    setCurrent(next);
    setQnaListFilter(next);
    // 주소의 qnaStatus만 바꾼다(앱 라우터가 history 변경을 받아 useSearchParams도 맞춘다). 다른 값·hash는 그대로.
    const url = new URL(tab?.href ?? window.location.href, window.location.origin);
    if (next === "ALL") url.searchParams.delete("qnaStatus");
    else url.searchParams.set("qnaStatus", next);
    const href = `${url.pathname}${url.search}${url.hash}`;
    if (tab) router.push(href);
    else window.history.replaceState(window.history.state, "", href);
  };
  const listHref = buildQnaSearchHref(buildQnaFilterHref(returnTo, current), query);
  const listUrl = new URL(listHref, "https://portal.local");
  const formAction = `${listUrl.pathname}${listUrl.hash}`;
  const counts = {
    ALL: threads.length,
    OPEN: threads.filter((thread) => thread.status === "OPEN").length,
    ANSWERED: threads.filter((thread) => thread.status === "ANSWERED").length,
    CLOSED: threads.filter((thread) => thread.status === "CLOSED").length,
  };
  const filteredThreads = current === "ALL" ? threads : threads.filter((thread) => thread.status === current);
  const isTabs = variant === "tabs";

  const statusFilter = (
    <ActiveTabRow
      group
      active={current}
      label="1:1 질문 상태 필터"
      className={cn(
        "flex",
        isTabs
          ? "sm:scroll-row max-sm:flex-wrap -mx-5 gap-0.5 px-5 text-body md:mx-0 md:overflow-visible md:px-0 md:text-ui"
          : "flex-wrap gap-1 touch:gap-2",
      )}
    >
      {QNA_FILTER_TABS.map(({ id, label }) => {
        const isActive = current === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => selectFilter(id)}
            aria-pressed={isActive}
            className={cn(
              "inline-flex shrink-0 items-center gap-1 whitespace-nowrap touch:min-h-11 touch:min-w-11 touch:justify-center transition-colors duration-[var(--duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
              isTabs
                ? cn(
                  "h-11 px-3 md:fine-hover:h-8",
                  isActive
                    ? "bg-primary font-medium text-primary-foreground"
                    : "bg-plate-key text-secondary-foreground hover:bg-plate-key-hi hover:text-foreground",
                )
                : cn(
                  "h-7 gap-1.5 px-2.5 text-xs",
                  isActive ? "bg-muted text-foreground" : "text-secondary-foreground hover:bg-plate-key hover:text-foreground",
                ),
            )}
          >
            {label}
            <span className={cn("font-mono text-xs font-normal", isTabs && isActive ? "text-primary-foreground/70" : "text-muted-foreground")}>{pending ? <SkeletonText className="w-[1ch]" /> : counts[id]}</span>
          </button>
        );
      })}
    </ActiveTabRow>
  );

  const studentSelect = studentFilter ? (
    <label className="flex min-w-0 items-center gap-2 text-ui text-muted-foreground max-md:w-full">
      학생
      <span className="relative flex min-w-0 flex-1 items-center md:flex-none">
        <NativeSelect
          // 서버가 다른 학생으로 다시 그리면 그 값으로 맞춘다.
          key={studentFilter.selected ?? ""}
          defaultValue={studentFilter.selected ?? ""}
          onChange={(event) => router.push(buildQnaStudentHref(listHref, event.target.value || null))}
          className="h-11 w-full min-w-0 appearance-none rounded-touch pl-3 pr-8 text-base md:fine-hover:h-8 md:max-w-48 md:rounded-md md:pl-2.5 md:pr-7 md:fine-hover:text-ui"
        >
          <option value="">전체 학생</option>
          {pending ? <option value="pending" disabled>불러오는 중</option> : null}
          {studentFilter.options.map((option) => (
            <option key={option.id} value={option.id}>{option.label}</option>
          ))}
        </NativeSelect>
        <ChevronDown className="pointer-events-none absolute right-2.5 size-3.5 text-secondary-foreground" strokeWidth={1.6} aria-hidden="true" />
      </span>
    </label>
  ) : null;

  const search = (
    <SoftGetForm
      action={formAction}
      role="search"
      aria-label="1:1 질문 검색"
      className={cn("flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1", isTabs ? "w-full md:w-auto" : "w-full sm:w-auto")}
    >
      {[...listUrl.searchParams].filter(([key]) => key !== "qnaQuery").map(([name, value], index) => (
        <input key={`${name}:${index}`} type="hidden" name={name} value={value} />
      ))}
      <DocumentSearchInput
        id={searchInputId}
        name="qnaQuery"
        label="제목·질문·답변 검색"
        query={query}
        placeholder={isTabs ? "대화 내용 검색" : "기억나는 대화 내용을 입력하세요"}
        clearHref={buildQnaSearchHref(listHref, "")}
        className={isTabs ? "md:w-60" : "md:w-70"}
      />
      <span id={`${searchInputId}-scope`} className="sr-only">전체 기간의 대화를 검색합니다. 띄어 쓴 단어를 제목·질문·답변에서 모두 찾습니다. 입력한 뒤 Enter를 누르세요.</span>
    </SoftGetForm>
  );

  return (
    <div className="flex flex-col">
      {isTabs ? (
        <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center md:justify-between md:gap-3">
          {statusFilter}
          {studentSelect ? (
            <div className="flex min-w-0 flex-col gap-3 md:flex-row md:flex-wrap md:items-center md:gap-3">
              {studentSelect}
              {search}
            </div>
          ) : search}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {statusFilter}
          {search}
        </div>
      )}

      {query ? (
        <p role={pending ? undefined : "status"} className="mt-3 text-xs text-muted-foreground">
          검색 결과 <span className="font-mono">{pending ? <SkeletonText className="w-3" /> : threads.length}</span>개 · 현재 상태 <span className="font-mono">{pending ? <SkeletonText className="w-3" /> : filteredThreads.length}</span>개
        </p>
      ) : null}

      {!pending && filteredThreads.length === 0 ? (
        <EmptyState
          className={isTabs ? "mt-5 md:mt-7" : "mt-4"}
          icon={<MessageCircle className="size-4" strokeWidth={1.6} aria-hidden="true" />}
          title={query
            ? "검색 조건에 맞는 대화가 없습니다"
            : threads.length
              ? "해당 상태의 대화가 없습니다"
              : isAdmin
                ? "아직 질문이 없습니다"
                : "아직 등록한 질문이 없습니다"}
          description={query
            ? "다른 단어로 검색하거나 검색·상태 필터를 변경해 주세요."
            : threads.length
              ? "다른 상태를 선택해 주세요."
              : isAdmin
                ? "학생이 질문을 남기면 여기에 보입니다."
                : "궁금한 점을 Stann에게 질문해 보세요."}
        />
      ) : (
        <ul className={cn("rows-alt flex flex-col", isTabs ? "mt-5 md:mt-7" : "mt-4")}>
          {pending ? (
            <SkeletonRows className={threadRowClass(isAdmin || Boolean(query))} count={5}>
              <span className="flex min-w-0 flex-col gap-0.5 md:flex-1">
                <span className="text-md md:text-body"><SkeletonText className="w-[55%]" /></span>
                {isAdmin ? <span className="hidden text-xs md:block"><SkeletonText /></span> : null}
              </span>
              <span className="text-ui"><SkeletonText className="w-20" /></span>
            </SkeletonRows>
          ) : null}
          {filteredThreads.map((thread) => {
            const date = formatKstMonthDay(thread.createdAt, "날짜 미정");
            const studentName = thread.studentName ?? thread.studentEmail?.split("@")[0] ?? "이름 미등록";
            const student = isAdmin && thread.studentArchived ? `${studentName} · 수강 종료` : studentName;
            const twoLine = isAdmin || Boolean(thread.searchPreview);

            return (
              <li key={thread.id}>
                <Link
                  href={`/dashboard/qna/${thread.id}?returnTo=${encodeURIComponent(listHref)}`}
                  className={threadRowClass(twoLine)}
                >
                  <span className="flex min-w-0 flex-col gap-0.5 md:order-1 md:flex-1">
                    <span className="break-words text-md max-md:line-clamp-2 md:truncate md:text-body">{thread.title}</span>
                    {thread.searchPreview ? (
                      <span className="line-clamp-2 text-ui text-secondary-foreground md:text-xs">{thread.searchPreview}</span>
                    ) : null}
                    {isAdmin ? (
                      <span className="hidden text-xs text-muted-foreground md:block">
                        {student} · <span className="font-mono">{date}</span>
                      </span>
                    ) : null}
                  </span>
                  {/* 좁은 화면 메타는 다른 목록처럼 " · "로 잇는다. */}
                  <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground md:contents">
                    <QnaStatusLabel status={thread.status} className="shrink-0 max-md:text-xs md:order-3 md:min-w-[3.875rem]" />
                    {isAdmin ? <><span aria-hidden="true" className="md:hidden">·</span><span className="min-w-0 truncate md:hidden">{student}</span></> : null}
                    <span aria-hidden="true" className="md:hidden">·</span>
                    <span className={cn("shrink-0 font-mono md:order-2 md:w-16", isAdmin && "md:hidden")}>{date}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
