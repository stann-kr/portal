"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { defaultCommunityBoardType } from "@/components/community/default-board";
import { useUnreadBoardKeys } from "@/components/community/CommunityUnread";
import Link from "@/components/ui/app-link";
import { SkeletonBar } from "@/components/ui/skeleton";
import { BOARD_LINKS, COMMUNITY_BOARD_LABELS, COMMUNITY_SURVEYS_HREF, communityHref } from "@/lib/community-location";
import { cn } from "@/lib/utils";

export type SidebarChannel = { slug: string; name: string };

export function currentBoardKey(pathname: string, params: URLSearchParams, channels: SidebarChannel[]) {
  if (pathname === COMMUNITY_SURVEYS_HREF) return "SURVEY";
  if (pathname !== "/community") return null;
  const board = defaultCommunityBoardType(params.get("boardType"), channels.length);
  if (board !== "GENERAL") return board;
  const category = params.get("category");
  const channel = channels.find(({ slug }) => slug === category) ?? channels[0];
  return channel ? `#${channel.slug}` : null;
}

const fixedBoards = [
  ...BOARD_LINKS.map((key) => ({ key, href: communityHref(key, ""), label: COMMUNITY_BOARD_LABELS[key] })),
  { key: "SURVEY", href: COMMUNITY_SURVEYS_HREF, label: "설문" },
];

export function CommunityBoards({ id, folded, channels, current, pending, onNavigate }: {
  id: string;
  folded: boolean;
  channels: SidebarChannel[];
  current: string | null;
  pending?: boolean;
  onNavigate?: () => void;
}) {
  const unread = useUnreadBoardKeys();
  const [showAll, setShowAll] = useState(false);
  const firstExtra = useRef<HTMLAnchorElement>(null);
  useLayoutEffect(() => {
    if (showAll) firstExtra.current?.focus();
  }, [showAll]);
  // 뒤쪽 채널을 본문이나 주소에서 골라도 현재 줄이 더 보기 뒤에 숨지 않는다.
  const limited = channels.length > 6 && !showAll && !channels.slice(5).some(({ slug }) => current === `#${slug}`);
  const boards = [
    ...fixedBoards,
    ...(limited ? channels.slice(0, 5) : channels).map(({ slug, name }) => ({
      key: `#${slug}`, href: communityHref("GENERAL", slug), label: `# ${name}`,
    })),
  ];
  const row = "relative flex h-11 w-full items-center gap-2 pl-14 pr-3 md:fine-hover:pl-12 text-ui focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:fine-hover:h-8";
  const idle = "text-secondary-foreground hover:bg-plate-hi hover:text-foreground";
  return (
    <div id={id} hidden={folded} className="shrink-0">
      {folded ? null : <>
        {boards.map(({ key, href, label }, index) => (
          <Link
            key={key}
            ref={index === fixedBoards.length + 5 ? firstExtra : undefined}
            href={href}
            prefetch={false}
            data-work-launch=""
            data-intent-only=""
            aria-current={current === key ? "page" : undefined}
            onClick={onNavigate}
            className={cn(row, current === key
              ? "bg-muted font-medium text-foreground before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-highlight"
              : idle)}
          >
            <span className="flex-1 truncate">{label}</span>
            {unread.has(key) ? <span role="img" aria-label="새 소식 있음" className="size-1.5 shrink-0 rounded-full bg-current" /> : null}
          </Link>
        ))}
        {limited ? <button type="button" className={cn(row, idle)} onClick={() => setShowAll(true)}>채널 더 보기</button> : null}
        {pending ? [1, 2, 3].map((key) => <span key={key} className={row}><SkeletonBar className="h-3 w-16" /></span>) : null}
      </>}
    </div>
  );
}
