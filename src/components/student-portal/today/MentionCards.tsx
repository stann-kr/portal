/**
 * @file src/components/student-portal/today/MentionCards.tsx
 * @description 학생 홈 맨 위의 아직 확인하지 않은 멘션(캔버스 Mentions1213 ④). 짧은 알림 카드와 같은 자리에 최신 위로 쌓인다.
 * "보기"는 그 댓글 자리(또는 글)로 가며 읽음으로 남기고, "확인"은 읽음만 남긴다. 누르면 카드는 바로 걷는다.
 * 알림 설정에서 멘션 푸시를 꺼도 이 카드는 보인다. 글이 휴지통에 가거나 댓글이 지워지면 서버 목록에서 빠진다.
 */
"use client";

import { useState } from "react";
import Link from "next/link";
import { Button, buttonClassName } from "@/components/ui/button";
import { markMyMentionRead } from "@/lib/actions/mentions";
import type { MentionInboxItem } from "@/lib/mention-records";
import { formatKstDot } from "@/lib/kst-format";
import { mentionHref } from "@/lib/mentions";
import { cn } from "@/lib/utils";

export function MentionCards({ mentions }: { mentions: MentionInboxItem[] }) {
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set());
  const visible = mentions.filter((mention) => !dismissed.has(mention.id));
  if (visible.length === 0) return null;

  const markRead = (mentionId: string) => {
    // 누르는 즉시 걷는다. 저장이 실패해도 다음 방문 때 다시 보이므로 따로 알리지 않는다.
    setDismissed((current) => new Set(current).add(mentionId));
    void markMyMentionRead(mentionId).catch(() => undefined);
  };

  return (
    <div className="flex flex-col gap-2.5 md:gap-3">
      {visible.map((mention) => {
        const place = mention.commentId ? "댓글" : "글";
        return (
          <section
            key={mention.id}
            aria-label={`${mention.authorName}님의 멘션`}
            className="flex flex-col gap-2.5 rounded-[10px] border border-border bg-background px-4 py-3.5 md:flex-row md:items-center md:gap-4 md:px-5 md:py-4"
          >
            <div className="flex min-w-0 flex-1 flex-col gap-2.5 md:gap-1.5">
              <p className="text-xs text-muted-foreground">
                <span className="font-medium text-highlight">멘션</span> · 커뮤니티 ·{" "}
                <span className="font-mono">{formatKstDot(mention.createdAt, { time: true })}</span>
              </p>
              <p className="break-words text-body text-foreground">
                <b className="font-semibold">{mention.authorName}</b>님이 ‘{mention.postTitle}’ {place}에서 불렀어요.
              </p>
              {mention.excerpt ? (
                <p className="line-clamp-2 break-words text-ui text-secondary-foreground">{mention.excerpt}</p>
              ) : null}
            </div>
            <div className="flex justify-end gap-2 md:shrink-0">
              <Button
                type="button"
                variant="outline"
                className="h-11 rounded-touch px-4 text-body md:h-9 md:rounded-md"
                onClick={() => markRead(mention.id)}
              >
                확인<span className="sr-only">: {mention.authorName}님의 멘션</span>
              </Button>
              <Link
                href={mentionHref(mention)}
                onClick={() => markRead(mention.id)}
                className={cn(buttonClassName(), "h-11 rounded-touch px-4 text-body font-medium md:h-9 md:rounded-md")}
              >
                보기<span className="sr-only">: ‘{mention.postTitle}’ {place}</span>
              </Link>
            </div>
          </section>
        );
      })}
    </div>
  );
}
