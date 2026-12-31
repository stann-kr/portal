/**
 * @file src/app/(app)/dashboard/guide/GuidePageScreen.tsx
 * @description 공용 가이드 페이지 읽기 화면. 학생·관리자가 같은 본문을 보고, 질문 위치는 서버가 보는 사람 기준으로 고른다.
 * `/dashboard/guide/[pageId]`와 가이드 첫 화면(`/dashboard/guide`, 첫 페이지)이 함께 쓴다. 첫 화면이 redirect하지 않고
 * 바로 그려 두 번째 요청과 스켈레톤 교체(목록 모양 → 페이지 모양)가 없다.
 * 바깥 여백과 왼쪽 목차는 가이드 layout(GuideShell)이 그린다. 이 화면은 본문(article)만 그려 페이지를 옮겨도 목차가 남는다.
 * 관리자에게는 머리줄에 "열람 학생 N명" 버튼(GuidePageViewers)을 편집 앞에 둔다.
 */
import { redirectPage } from "@/components/student-view/redirect-page";
import { notFound } from "next/navigation";
import { RouteEntry, WorkRouteUnavailable } from "@/components/app-shell/tabs/RouteEntry";
import { GuideReadingScreen, type GuideReadingData } from "@/components/guide/GuideReadingScreen";
import { GuideClosedNotice } from "@/components/guide/GuideClosedNotice";
import { formatNoteUpdated } from "@/components/notes/note-display";
import { getGuidePage, getGuidePages, getGuideQuestions, isGuideClosedForViewer } from "@/lib/actions/guide";
import { getGuidePractice } from "@/lib/actions/guidePractice";
import { getGuidePageViewers } from "@/lib/actions/guideAccess";
import type { AuthSession } from "@/lib/auth-guard";
import { guidePagePath, listGuideBlockIds } from "@/lib/guide-content";
import { getRequestNow } from "@/lib/request-time";
import { isWorkTabsEnabled } from "@/lib/work-tabs-rollout";

export async function GuidePageScreen({ pageId, session, index = false }: { pageId?: string; session: AuthSession; index?: boolean }) {
  const isAdmin = session.user.role === "admin";
  const tabsEnabled = !session.studentView && isWorkTabsEnabled(session.user.role);
  const readAt = getRequestNow();
  const pages = index || tabsEnabled ? await getGuidePages() : [];
  const target = index ? pages[0]?.id : pageId;
  let article: GuideReadingData | undefined;
  if (target) {
    const [page, questions, viewers, practice] = await Promise.all([
      getGuidePage(target),
      session.membership ? [] : getGuideQuestions(target),
      isAdmin ? getGuidePageViewers(target) : null,
      isAdmin ? undefined : getGuidePractice(session.user.id).catch(() => undefined),
    ]);
    if (!page) {
      if (session.membership) return redirectPage("/dashboard/student");
      if (await isGuideClosedForViewer()) return <><WorkRouteUnavailable revoked /><GuideClosedNotice /></>;
      notFound();
    }
    const updatedLabel = formatNoteUpdated(page.updatedAt, readAt);
    article = {
      updated: isAdmin && page.updatedByName ? `${updatedLabel} · ${page.updatedByName}` : updatedLabel,
      version: page.version,
      viewers,
      reader: {
        page: { id: page.id, title: page.title, contentHtml: page.contentHtml },
        blockIds: listGuideBlockIds(page.contentHtml),
        questions: questions.map((question) => ({
          threadId: question.threadId,
          threadTitle: question.threadTitle,
          status: question.status,
          studentName: isAdmin ? question.studentName : null,
          blockId: question.blockId,
          quote: question.quote,
        })),
        canAsk: !isAdmin && !session.membership,
        canQuote: !session.membership,
        isAdmin,
        readOnly: Boolean(session.studentView),
        practice,
        showStudentNames: isAdmin,
        actorId: session.user.id,
      },
    };
  } else if (await isGuideClosedForViewer()) {
    if (session.membership) return redirectPage("/dashboard/student");
    return <><WorkRouteUnavailable revoked /><GuideClosedNotice /></>;
  }

  const data = { article, isAdmin };
  if (tabsEnabled) {
    return <RouteEntry route={{
      kind: "guide", pathname: index ? "/dashboard/guide" : guidePagePath(target!),
      actorId: session.user.id, readAt, pages: pages.map(({ id, title, hasTool }) => ({ id, title, hasTool })), data,
    }} />;
  }
  return <GuideReadingScreen {...data} />;
}
