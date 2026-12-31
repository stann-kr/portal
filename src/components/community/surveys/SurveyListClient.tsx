/**
 * @file src/components/community/surveys/SurveyListClient.tsx
 * @description 커뮤니티 "설문" 목록. 게시판 줄(공지·믹스셋·설문 | # 채널)은 CommunityLayout을 그대로 쓴다.
 * 관리자는 모든 설문(초안 포함)과 응답 수, 학생은 열렸거나 마감된 설문과 내 응답 여부를 본다.
 */
"use client";

import Link from "@/components/ui/app-link";
import { ClipboardList, Plus, Trash2 } from "lucide-react";
import { useStudentView } from "@/components/student-view/StudentViewContext";
import { MobileTopBar, TOPBAR_BUTTON } from "@/components/app-shell/AppSidebar";
import { COMMUNITY_SURVEYS_HREF, CommunityLayout } from "@/components/community/CommunityLayout";
import { UnreadLabel } from "@/components/community/CommunityUnread";
import { buttonClassName } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { TruncatedNote } from "@/components/ui/truncated-note";
import type { SurveyListItem } from "@/lib/actions/surveys";
import { formatKstMonthDayTime, formatKstShortDate } from "@/lib/kst-format";
import { isSurveyAccepting, surveyStatusLabel } from "@/lib/survey";
import { cn } from "@/lib/utils";

const ROW = "flex items-center gap-3 px-3.5 py-3.5 text-foreground transition-colors duration-[var(--duration-fast)] [li:nth-child(even)>&]:bg-row press-row focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none md:py-4";

function rowMeta(survey: SurveyListItem, isAdmin: boolean, now: number): string {
  const parts = [surveyStatusLabel(survey.status, survey.closesAt, now)];
  if (survey.closesAt && isSurveyAccepting(survey.status, survey.closesAt, now)) parts.push(`${formatKstMonthDayTime(survey.closesAt)} 마감`);
  if (isAdmin && survey.audience === "ENROLLED") parts.push("수강생만");
  if (survey.repeatable) parts.push("여러 번");
  if (isAdmin && survey.status !== "DRAFT") parts.push(`응답 ${survey.responseCount}`, `읽음 ${survey.readCount}`);
  parts.push(formatKstShortDate(survey.createdAt));
  return parts.join(" · ");
}

export function SurveyListClient({ isAdmin, categories, surveys, truncated, now }: {
  isAdmin: boolean;
  categories: { id: string; slug: string; name: string }[];
  surveys: SurveyListItem[];
  /** 최근 100개보다 많아 잘렸는지. */
  truncated: boolean;
  /** 서버가 읽은 시각. 마감 여부를 서버·브라우저가 같게 판단한다. */
  now: number;
}) {
  const newHref = `${COMMUNITY_SURVEYS_HREF}/new`;
  const trashHref = `/community/trash?returnTo=${encodeURIComponent(COMMUNITY_SURVEYS_HREF)}`;
  const viewingStudent = useStudentView() !== null;
  return (
    <CommunityLayout
      isAdmin={isAdmin}
      activeTab="SURVEY"
      query=""
      data={{ categories, activeCategory: "", requestedKey: "SURVEY", trashHref, newPostHref: newHref }}
      topBar={(
        <MobileTopBar
          title="커뮤니티"
          create={false}
          actions={isAdmin ? (
            <Link href={newHref} className={TOPBAR_BUTTON} aria-label="설문 만들기">
              <Plus className="size-5" strokeWidth={1.6} aria-hidden="true" />
            </Link>
          ) : null}
        />
      )}
    >
      <section aria-label="설문" className="flex flex-col gap-3">
        {isAdmin ? null : (
          <p className="px-3.5 text-ui text-secondary-foreground">Stann이 레슨에 대해 묻는 설문입니다.</p>
        )}
        {surveys.length === 0 ? (
          <EmptyState
            icon={<ClipboardList className="size-4" strokeWidth={1.6} aria-hidden="true" />}
            title={isAdmin ? "아직 설문이 없습니다" : "열린 설문이 없습니다"}
            description={isAdmin ? "레슨생에게 묻고 싶은 것을 설문으로 만들어 보세요. 열기 전까지는 학생에게 보이지 않습니다." : "Stann이 설문을 열면 여기에 보입니다."}
            action={isAdmin ? <Link href={newHref} className={buttonClassName({ variant: "outline" })}>설문 만들기</Link> : undefined}
          />
        ) : (
          <ul className="rows-alt flex flex-col">
            {surveys.map((survey) => {
              const accepting = isSurveyAccepting(survey.status, survey.closesAt, now);
              const waiting = !isAdmin && accepting && !survey.repeatable && (!survey.responded || survey.hasNewQuestions);
              return (
                <li key={survey.id}>
                  <Link href={`${COMMUNITY_SURVEYS_HREF}/${survey.id}`} className={ROW}>
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="flex min-w-0 items-center gap-2 text-md font-medium">
                        {accepting ? <span aria-hidden="true" className="size-1.5 shrink-0 bg-foreground" /> : null}
                        <span className="line-clamp-2 min-w-0 break-words">{!isAdmin && accepting ? <UnreadLabel postId={`survey:${survey.id}`} /> : null}{survey.title}</span>
                      </span>
                      <span className="text-xs text-muted-foreground">{rowMeta(survey, isAdmin, now)} · {survey.publicResults ? "모두에게 공개" : "Stann만 보기"}</span>
                    </span>
                    {isAdmin || viewingStudent || (survey.repeatable && !survey.responseCount) ? null : (
                      <span className={cn("shrink-0 text-ui", waiting ? "font-medium text-foreground" : "text-muted-foreground")}>
                        {survey.repeatable ? `${survey.responseCount}번 보냄` : survey.hasNewQuestions ? "새 질문 있음" : survey.responded ? "응답함" : accepting ? "아직 응답 안 함" : "응답 안 함"}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        {truncated ? <TruncatedNote>최근 {surveys.length}개만 보입니다.</TruncatedNote> : null}
        {isAdmin ? (
          <Link href={trashHref} className={buttonClassName({ variant: "ghost", className: "h-11 self-start gap-2 text-secondary-foreground" })}>
            <Trash2 className="size-4" strokeWidth={1.6} aria-hidden="true" />휴지통
          </Link>
        ) : null}
      </section>
    </CommunityLayout>
  );
}
