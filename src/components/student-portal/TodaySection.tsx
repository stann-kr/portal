"use client";

import { useEffect, useState } from "react";
import { useProgressRouter } from "@/components/app-shell/NavigationProgress";
import { PushPromptBanner } from "@/components/push/PushPromptBanner";
import Link from "@/components/ui/app-link";
import { formatKst } from "@/lib/kst-format";
import { buildNoteCreateHref } from "@/lib/note-create-route";
import {
  SURVEY_ANSWERED_EVENT,
  type HomeSurvey,
  getStudentRecentNotes,
  getStudentTodayAgenda,
  getStudentTodaySummary,
  getStudentTodoEntries,
  getStudentUpcomingSchedule,
  toKstDayKey,
} from "@/lib/student-today";
import type { UnifiedItem } from "@/lib/utils/unifiedItemUtils";
import type { StudentPushNotice } from "@/lib/actions/pushNotices";
import type { StudentHomeLessonGroup } from "@/lib/lesson-group-rules";
import { AgendaRow, UpcomingGroup } from "./today/AgendaRow";
import { formatKstDot } from "@/lib/kst-format";
import { formatAgendaWhen, formatHomeTime, formatUpcomingDay } from "./today/format";
import { LEDGER_INLINE_LINK_CLASS, LedgerEmptyRow, POST_ROW_CLASS } from "./today/HomeSection";
import { CALENDAR_HREF, TODAY_PATH, TodayLayout } from "./today/TodayLayout";
import { PushNoticeCards } from "./today/PushNoticeCards";
import { MentionCards } from "./today/MentionCards";
import type { MentionInboxItem } from "@/lib/mention-records";
import type { StudentHomeArrival } from "@/lib/student-home-arrivals";
import { homeArrivalKey } from "@/lib/student-space-routes";
import { RecentNotesList } from "./today/RecentNotesList";
import { TodoList } from "./today/TodoList";
import { WithinPageLink } from "./today/WithinPageLink";

type Post = {
  id: string;
  title: string;
  isPinned: boolean;
  createdAt: Date | null;
};

/** 기준 시각 이후의 첫 포탈 레슨을 고른다. 외부 캘린더 일정은 subType이 LESSON이어도 제외한다. */
export function selectNextStudentLesson(
  unifiedItems: readonly UnifiedItem[],
  referenceTime: Date,
): UnifiedItem | null {
  const now = referenceTime.getTime();
  return unifiedItems
    .filter((item) => item.type === "EVENT" && item.subType === "LESSON"
      && item.source.kind === "PORTAL" && item.date.getTime() >= now)
    .sort((a, b) => a.date.getTime() - b.date.getTime())[0] ?? null;
}

/** 다음 레슨이 그룹 멤버 모두 같은 시각이면 "그룹레슨 · 그룹 이름 · 이학생님과 함께", 아니면 null. */
export function formatGroupLessonLabel(group: StudentHomeLessonGroup, lessonDate: Date): string | null {
  if (!group.sharedLessonStarts.includes(lessonDate.getTime())) return null;
  const partners = group.partnerNames.length > 0 ? ` · ${group.partnerNames.join(", ")}님과 함께` : "";
  return `그룹레슨 · ${group.name}${partners}`;
}

export function TodaySection({
  announcements,
  unifiedItems,
  displayName,
  referenceTime,
  pushOwnerId,
  lessonGroup = null,
  pushNotices = [],
  openedNoticeId = null,
  mentions = [],
  arrivals = [],
  surveys = [],
  limited = false,
}: {
  announcements: Post[];
  limited?: boolean;
  unifiedItems: UnifiedItem[];
  displayName: string;
  referenceTime: Date;
  /** 홈 맨 위 "알림 받기" 줄의 계정. */
  pushOwnerId: string;
  /** 다음 레슨이 그룹레슨이면 그룹 이름과 함께하는 학생을 덧붙인다. */
  lessonGroup?: StudentHomeLessonGroup | null;
  /** 아직 확인하지 않은 Stann의 알림(최신 위). 인사 바로 아래 카드로 보인다. */
  pushNotices?: StudentPushNotice[];
  /** 휴대폰 알림을 눌러 연 알림 id(?notice=). */
  openedNoticeId?: string | null;
  /** 아직 확인하지 않은, 나를 부른 커뮤니티 멘션(최신 위). 짧은 알림 카드와 같은 자리에 보인다. */
  mentions?: MentionInboxItem[];
  /** 최근 도착한 과제·디깅 피드백과 질문 답변(실제 도착 시각). "오늘 할 것"에 낼 과제와 섞는다. */
  arrivals?: StudentHomeArrival[] | null;
  surveys?: HomeSurvey[] | null;
}) {
  const router = useProgressRouter();
  const todayKey = toKstDayKey(referenceTime);
  const summary = getStudentTodaySummary(unifiedItems, referenceTime);
  const agenda = getStudentTodayAgenda(unifiedItems, referenceTime);
  const upcoming = getStudentUpcomingSchedule(unifiedItems, referenceTime);
  const recentNotes = getStudentRecentNotes(unifiedItems, referenceTime, 5);
  // 연 것·"확인"한 도착 항목은 바로 걷는다(서버에도 남겨 다음 방문에도 빠진다). 개수·빈 줄도 함께 맞춘다.
  const [seenArrivals, setSeenArrivals] = useState<ReadonlySet<string>>(() => new Set());
  const visibleArrivals = (arrivals ?? []).filter((arrival) => !seenArrivals.has(homeArrivalKey(arrival)));
  const [answered, setAnswered] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => {
    const remove = (event: Event) => {
      if (event instanceof CustomEvent && typeof event.detail === "string") {
        setAnswered((current) => new Set(current).add(event.detail));
      }
    };
    window.addEventListener(SURVEY_ANSWERED_EVENT, remove);
    return () => window.removeEventListener(SURVEY_ANSWERED_EVENT, remove);
  }, []);
  const visibleSurveys = (surveys ?? []).filter(({ id }) => !answered.has(id));
  const todoEntries = getStudentTodoEntries(summary, visibleArrivals, referenceTime, undefined, visibleSurveys);
  const unavailable = arrivals === null && surveys === null ? "피드백·답변과 설문을"
    : arrivals === null ? "새로 도착한 피드백과 답변을" : surveys === null ? "설문을" : null;
  const recentAnnouncements = [...announcements]
    .sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0);
    })
    .slice(0, 3);
  const safeName = displayName.trim() || "학생";
  const todayNoteHref = buildNoteCreateHref({
    pathname: "/dashboard/student/notes/new",
    defaultDate: todayKey,
    returnTo: TODAY_PATH,
    returnFallback: TODAY_PATH,
  });
  const nextLesson = selectNextStudentLesson(unifiedItems, referenceTime);
  const summaryParts = [
    agenda.length > 0 ? `오늘 항목 ${agenda.length}개` : "오늘은 예정된 항목이 없습니다",
    todoEntries.length > 0 ? `할 것 ${todoEntries.length}개` : null,
  ].filter(Boolean);
  const nextLessonGroupLabel = nextLesson && lessonGroup
    ? formatGroupLessonLabel(lessonGroup, nextLesson.date)
    : null;
  const isNextLessonToday = nextLesson !== null && toKstDayKey(nextLesson.date) === todayKey;
  const nextLessonLong = nextLesson
    ? isNextLessonToday
      ? `오늘 ${formatHomeTime(nextLesson.date)}`
      : `${formatKst(nextLesson.date, { month: "long", day: "numeric", weekday: "short" })} ${formatHomeTime(nextLesson.date)}`
    : null;
  const nextLessonShort = nextLesson
    ? isNextLessonToday
      ? `오늘 ${formatHomeTime(nextLesson.date)}`
      : formatKstDot(nextLesson.date, { weekday: true, time: true, referenceTime })
    : null;

  return (
    <TodayLayout
      referenceTime={referenceTime}
      data={{
        name: safeName,
        banner: <PushPromptBanner ownerId={pushOwnerId} isAdmin={false} />,
        notices: (
          <>
            <PushNoticeCards notices={pushNotices} openedNoticeId={openedNoticeId} />
            <MentionCards mentions={mentions} />
          </>
        ),
        summary: (
          <>
            <p className="text-body text-secondary-foreground">
              {summaryParts.join(" · ")}
              {limited ? " · 일부 기록만 보여요. 캘린더에서 날짜별로 확인하세요." : null}
              {nextLessonLong ? (
                <span className="hidden md:inline">
                  {" · "}다음 레슨 {nextLessonLong}
                  {nextLessonGroupLabel ? ` · ${nextLessonGroupLabel}` : null}
                </span>
              ) : null}
            </p>
            {nextLessonShort ? (
              <p className="mt-1 flex items-center gap-2 text-ui text-secondary-foreground md:hidden">
                <span className="size-1.5 shrink-0 bg-event-lesson" aria-hidden="true" />
                다음 레슨
                <span className="font-mono text-xs text-foreground">
                  {nextLessonShort}
                </span>
                {nextLessonGroupLabel ? <span className="min-w-0 truncate">· {nextLessonGroupLabel}</span> : null}
              </p>
            ) : null}
          </>
        ),
        agendaCount: agenda.length,
        agenda: (
          <>
            {agenda.length === 0 ? (
              <LedgerEmptyRow
                actions={<Link href={todayNoteHref} className={LEDGER_INLINE_LINK_CLASS}>오늘 노트 쓰기 <span aria-hidden="true" className="ml-1">→</span></Link>}
              >
                오늘 예정된 일정이나 노트가 없습니다.
              </LedgerEmptyRow>
            ) : (
              <ol>
                {agenda.map((entry) => (
                  <li key={`${entry.item.source.kind}:${entry.item.source.entity}:${entry.item.id}`}>
                    <AgendaRow
                      entry={entry}
                      when={formatAgendaWhen(entry)}
                      calendarHref={CALENDAR_HREF}
                      returnTo={TODAY_PATH}
                    />
                  </li>
                ))}
              </ol>
            )}
          </>
        ),
        todoCount: todoEntries.length,
        todo: (
          <>
            {/* 마지막 줄을 "확인"으로 걷어도 되돌리기 안내가 남도록 빈 문구도 TodoList가 그린다. */}
            {unavailable ? (
              <LedgerEmptyRow actions={
                <button type="button" className={LEDGER_INLINE_LINK_CLASS} onClick={() => router.refresh()}>다시 불러오기</button>
              }>
                <span role="alert">{unavailable} 불러오지 못했습니다.</span>
              </LedgerEmptyRow>
            ) : null}
            <TodoList
              entries={todoEntries}
              referenceTime={referenceTime}
              returnTo={TODAY_PATH}
              empty={!unavailable && <LedgerEmptyRow>지금 낼 과제나 답할 설문, 새로 도착한 피드백·답변이 없습니다.</LedgerEmptyRow>}
              onArrivalSeen={(arrival) => setSeenArrivals((current) => new Set(current).add(homeArrivalKey(arrival)))}
              onArrivalRestored={(arrival) => setSeenArrivals((current) => {
                const next = new Set(current);
                next.delete(homeArrivalKey(arrival));
                return next;
              })}
            />
          </>
        ),
        upcoming: (layout) => (
          <>
            {upcoming.groups.length === 0 ? (
              <LedgerEmptyRow>앞으로 7일 동안 예정된 일정이 없습니다.</LedgerEmptyRow>
            ) : (
              <>
                {upcoming.groups.map((group) => {
                  const headingId = `upcoming-day-${layout}-${group.dayKey}`;
                  return (
                    <UpcomingGroup key={group.dayKey} headingId={headingId} title={formatUpcomingDay(group.dayKey, group.offset)}>
                        {group.entries.map((entry) => (
                          <li key={`${entry.item.source.kind}:${entry.item.source.entity}:${entry.item.id}`}>
                            <AgendaRow
                              entry={entry}
                              when={formatAgendaWhen(entry)}
                              calendarHref={CALENDAR_HREF}
                              returnTo={TODAY_PATH}
                              variant="upcoming"
                            />
                          </li>
                        ))}
                    </UpcomingGroup>
                  );
                })}
                {upcoming.totalCount > upcoming.shownCount ? (
                  <p className="px-3.5 pt-2 text-xs text-muted-foreground">
                    외 {upcoming.totalCount - upcoming.shownCount}개 일정은{" "}
                    <WithinPageLink href={CALENDAR_HREF} className="font-medium text-foreground hover:bg-plate-key">
                      캘린더 →
                    </WithinPageLink>
                    에서 확인할 수 있습니다.
                  </p>
                ) : null}
              </>
            )}
          </>
        ),
        notes: (
          <>
            {recentNotes.length === 0 ? <LedgerEmptyRow>아직 작성한 노트가 없습니다.</LedgerEmptyRow> : null}
            <RecentNotesList
              notes={recentNotes}
              referenceTime={referenceTime}
              returnTo={TODAY_PATH}
            />
          </>
        ),
        announcements: (
          <>
            {recentAnnouncements.length === 0 ? (
              <LedgerEmptyRow>등록된 공지가 없습니다.</LedgerEmptyRow>
            ) : (
              <ul>
                {recentAnnouncements.map((post) => {
                  const date = formatKstDot(post.createdAt, { referenceTime });
                  return (
                    <li key={post.id}>
                      <Link
                        href={`/community/${post.id}?returnTo=${encodeURIComponent(TODAY_PATH)}`}
                        className={POST_ROW_CLASS}
                      >
                        <span className="line-clamp-2 break-words text-md md:text-body">{post.title}</span>
                        <span className="text-xs text-muted-foreground">
                          {post.isPinned ? `고정${date ? " · " : ""}` : null}
                          <span className="font-mono">{date}</span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        ),
      }}
    />
  );
}
