import { RouteAutoRefresh } from "@/components/app-shell/RouteAutoRefresh";
import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { NotificationLink } from "@/components/push/NotificationLink";
import { PushPromptBanner } from "@/components/push/PushPromptBanner";
import { MentionCards } from "@/components/student-portal/today/MentionCards";
import { PushNoticeCards } from "@/components/student-portal/today/PushNoticeCards";
import Link from "@/components/ui/app-link";
import { PageFrame, PageHeader } from "@/components/ui/page-frame";
import { getCategories } from "@/lib/actions/categories";
import { getMyUnreadMentions } from "@/lib/actions/mentions";
import { getAnnouncementSummaries, getCommunityPostPage } from "@/lib/actions/posts";
import { getMyUnreadPushNotices } from "@/lib/actions/pushNotices";
import { getMyHomeSurveys } from "@/lib/actions/surveyOutreach";
import { formatKstDot } from "@/lib/kst-format";
import { firstSearchValue, type PortalSearchParams } from "@/lib/portal-location";
import { getRequestNow } from "@/lib/request-time";

type Item = { id: string; title: string; createdAt?: Date | null; closesAt?: Date | null };

function HomeList({ title, items, surveys, now }: { title: string; items: Item[]; surveys?: boolean; now: Date }) {
  return (
    <section aria-label={title}>
      <h2 className="band text-ui font-semibold">{title}</h2>
      {items.length ? (
        <ul>
          {items.map((item) => {
            const date = surveys ? item.closesAt : item.createdAt;
            return (
              <li key={item.id} className="even:bg-row">
                <Link href={`/community/${surveys ? "surveys/" : ""}${encodeURIComponent(item.id)}`}
                  className="flex min-h-11 items-center gap-3 px-3.5 py-2.5 hover:bg-plate-key focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                  <span className="min-w-0 flex-1 break-words text-body">{item.title || "제목 없음"}</span>
                  {date ? <span className="text-xs tabular-nums text-muted-foreground">
                    {formatKstDot(date, { referenceTime: now })}{surveys ? " 마감" : ""}
                  </span> : null}
                </Link>
              </li>
            );
          })}
        </ul>
      ) : <p className="px-3.5 py-3 text-ui text-muted-foreground">{surveys ? "답할 설문이 없습니다." : "아직 글이 없습니다."}</p>}
    </section>
  );
}

// 각 게시판에서 실제로 읽을 수 있는 글만 모은다. 게시물 공개 범위는 목록과 같은 판정을 거친다.
async function latestPosts() {
  const channels = await getCategories();
  const pages = await Promise.all([
    getCommunityPostPage({ boardType: "FEEDBACK" }),
    ...channels.map(({ slug }) => getCommunityPostPage({ boardType: "GENERAL", category: slug })),
  ]);
  return pages.flatMap((page) => page.posts)
    .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0)).slice(0, 5);
}

export async function MemberHome({ ownerId, params }: { ownerId: string; params: PortalSearchParams }) {
  const now = new Date(getRequestNow());
  const [posts, announcements, surveys, mentions, notices] = await Promise.all([
    latestPosts(), getAnnouncementSummaries(3), getMyHomeSurveys(), getMyUnreadMentions(), getMyUnreadPushNotices(),
  ]);
  return (
    <WorkPage role="student" member actorId={ownerId} pathname="/dashboard/student" title="홈" skeleton="member-home" readAt={now.getTime()} params={params}>
      <RouteAutoRefresh />
      <NotificationLink />
      <PageFrame width="list">
        <PageHeader title="홈" description="수강은 끝났지만 커뮤니티와 지난 기록은 계속 볼 수 있습니다." />
        <PushPromptBanner ownerId={ownerId} isAdmin={false} />
        <PushNoticeCards notices={notices} openedNoticeId={firstSearchValue(params.notice)} />
        <MentionCards mentions={mentions} />
        <HomeList title="새 글" items={posts} now={now} />
        <HomeList title="공지" items={announcements} now={now} />
        <HomeList title="답할 설문" items={surveys} now={now} surveys />
      </PageFrame>
    </WorkPage>
  );
}
