/**
 * @file src/components/community/CommunityPostRow.tsx
 * @description 커뮤니티 목록의 게시물 한 줄(캔버스 Community·MobileCommunity 보드).
 * 제목, 본문 첫 줄 미리보기, 작성자·날짜·댓글 수. 줄 전체가 상세로 가는 링크다.
 */
import type { CommunityAudience } from "@/lib/community-audience";
import { UnreadLabel } from "./CommunityUnread";
import Link from "@/components/ui/app-link";
import type { ReactNode } from "react";
import { LayoutLink } from "@/components/ui/layout-link";
import { SkeletonCircle, SkeletonRows, SkeletonText } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { COMMUNITY_BOARD_LABELS, type CommunityBoardType } from "@/lib/community-location";
import { formatKstShortDate } from "@/lib/kst-format";
import { getSearchableDocumentText } from "@/lib/document-search";

// 게시판 이름은 이력 화면과 같은 원본(lib)을 쓴다. 기존 import 경로를 위해 다시 내보낸다.
export { COMMUNITY_BOARD_LABELS };

type CommunityPostSummary = {
  id: string;
  audience?: CommunityAudience;
  title: string;
  contentHtml: string;
  authorName: string | null;
  createdAt: Date | null;
  /** 목록 응답이 함께 보내는 댓글 수. 상세·다른 목록처럼 값이 없으면 표시하지 않는다. */
  commentCount?: number;
  /** 관리자 목록에만 오는 읽은 학생 수. 학생 응답은 null이라 표시하지 않는다. */
  readCount?: number | null;
};

/** 목록 줄 아래 메타: 작성자 · 날짜 · 댓글 N(캔버스 Community 보드) · 관리자에게만 읽음 N(캔버스 PostReaders ②). */
export function communityRowMeta(post: Pick<CommunityPostSummary, "authorName" | "createdAt" | "commentCount" | "readCount" | "audience">, authorFallback?: string): string {
  const parts = [communityAuthorName(post, authorFallback), formatKstShortDate(post.createdAt, "날짜 정보 없음")];
  if (typeof post.readCount === "number" && post.audience === "ENROLLED") parts.unshift("수강생만");
  if (typeof post.commentCount === "number") parts.push(`댓글 ${post.commentCount}`);
  if (typeof post.readCount === "number") parts.push(`읽음 ${post.readCount}`);
  return parts.join(" · ");
}

export function communityAuthorName(post: Pick<CommunityPostSummary, "authorName">, fallback = "작성자 미상"): string {
  return post.authorName ?? fallback;
}

/** 목록 미리보기용 평문. 저장 HTML을 직접 렌더하지 않는다. */
export function communityPreview(contentHtml: string, length = 100): string {
  return Array.from(getSearchableDocumentText(contentHtml)).slice(0, length).join("");
}

const POST_ROW = "flex flex-col gap-1 px-3.5 py-3.5 text-foreground transition-colors duration-[var(--duration-fast)] [li:nth-child(even)>&]:bg-row press-row focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none md:py-4";

export function AnnouncementRow({ href, title, meta, pinButton }: {
  href?: string;
  title: ReactNode;
  meta: ReactNode;
  pinButton?: ReactNode;
}) {
  return (
    <li className="press-row flex items-center gap-2 pr-1.5 even:bg-row md:h-14 md:gap-2.5">
      <LayoutLink
        href={href}
        className={cn(
          "flex min-w-0 flex-1 flex-col gap-0.5 py-3 pl-3.5 text-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          "md:flex-row md:items-center md:gap-2.5 md:py-0",
        )}
      >
        <span className="break-words text-md max-md:line-clamp-2 md:min-w-0 md:flex-1 md:truncate">{title}</span>
        <span className="shrink-0 text-xs text-muted-foreground">{meta}</span>
      </LayoutLink>
      {pinButton}
    </li>
  );
}

export const MIX_ROW = "flex flex-wrap items-start gap-3 px-3.5 py-3.5 even:bg-row md:gap-3.5 md:py-4";
export const MIX_LINK = "group flex min-w-0 flex-col justify-center gap-1 rounded-sm touch:min-h-12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
export const MIX_COLUMN = "flex min-w-0 flex-1 flex-col gap-1";

export function PendingPosts({ board }: { board: CommunityBoardType }) {
  if (board === "ANNOUNCEMENT") {
    return (
      <ul className="rows-alt flex flex-col">
        {[0, 1, 2, 3, 4].map((index) => (
          <AnnouncementRow key={index} title={<SkeletonText className="w-44" />} meta={<SkeletonText />} />
        ))}
      </ul>
    );
  }
  if (board === "FEEDBACK") {
    return (
      <ul className="rows-alt flex flex-col">
        <SkeletonRows className={MIX_ROW} count={5}>
          <SkeletonCircle className="size-11 md:size-9" />
          <div className={MIX_COLUMN}>
            <span className={MIX_LINK}>
              <span className="text-md"><SkeletonText className="w-[45%]" /></span>
              <span className="text-ui"><SkeletonText className="w-[80%]" /></span>
            </span>
            <span className="text-xs"><SkeletonText /></span>
          </div>
        </SkeletonRows>
      </ul>
    );
  }
  return (
    <ul className="rows-alt flex flex-col">
      <SkeletonRows className={POST_ROW} count={5}>
        <span className="text-md font-medium"><SkeletonText className="w-[45%]" /></span>
        <span className="text-ui"><SkeletonText className="w-[80%]" /></span>
        <span className="text-xs"><SkeletonText /></span>
      </SkeletonRows>
    </ul>
  );
}

export function CommunityPostRow({ post, returnTo }: { post: CommunityPostSummary; returnTo: string }) {
  const preview = communityPreview(post.contentHtml);
  const meta = communityRowMeta(post);

  return (
    <li>
      <Link
        href={`/community/${post.id}?returnTo=${encodeURIComponent(returnTo)}`}
        className={POST_ROW}
      >
        <span className="line-clamp-2 break-words text-md font-medium"><UnreadLabel postId={post.id} />{post.title}</span>
        {preview ? <span className="truncate text-ui text-secondary-foreground">{preview}</span> : null}
        <span className="text-xs text-muted-foreground">{meta}</span>
      </Link>
    </li>
  );
}
