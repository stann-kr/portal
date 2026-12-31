import Link from "@/components/ui/app-link";
import type { RecentNote } from "@/lib/student-today";
import { formatKstDot } from "@/lib/kst-format";
import { RECENT_ROW_CLASS } from "./HomeSection";

/**
 * 최근 노트: 넓은 화면은 제목·미리보기·날짜 한 줄, 좁은 화면은 제목과 날짜 아래 미리보기 두 줄.
 * 새 노트는 "+ 만들기"가 맡는다(캔버스 Simplify1216 ⑤).
 */
export function RecentNotesList({
  notes,
  referenceTime,
  returnTo,
}: {
  notes: RecentNote[];
  referenceTime: Date;
  returnTo: string;
}) {
  return (
    <>
      {notes.length > 0 ? (
        <ul>
          {notes.map(({ item, preview }) => (
            <li key={item.id}>
              <Link
                href={`/dashboard/notes/${encodeURIComponent(item.id)}?returnTo=${encodeURIComponent(returnTo)}`}
                className={RECENT_ROW_CLASS}
              >
                <span className="min-w-0 max-sm:line-clamp-2 max-sm:break-words sm:truncate text-md font-medium md:max-w-[55%] md:shrink-0 md:text-body">
                  {item.title || "제목 없음"}
                </span>
                <span className="col-span-2 row-start-2 min-w-0 max-sm:line-clamp-2 max-sm:break-words sm:truncate text-ui text-muted-foreground max-md:empty:hidden md:flex-1">
                  {preview}
                </span>
                <span className="col-start-2 row-start-1 shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
                  {formatKstDot(item.date, { referenceTime })}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
