/**
 * 관리자 전체 노트 표(개선 2차 시안 3번): 제목(링크) · 학생 · 종류 · 수정 시각 · 학생 열람(0044, 학생이 마지막으로 연 때).
 * 넓은 화면은 표, 좁은 화면은 같은 행을 두 줄 목록으로 접는다. 행 데이터는 서버가 권한을 확인한 노트만 받는다.
 */
import Link from "next/link";
import { PendingNoteCards, PendingNoteRows } from "./NotePlaceholders";
import { FileText } from "lucide-react";
import { UnifiedItemStudentChip } from "@/components/ui/unified-item-type";
import type { NotesDatabaseRow } from "@/lib/notes-database";
import { buildPrivateNoteHref, GroupNoteBadge } from "./PrivateNoteList";
import { formatListUpdatedLabel } from "./note-display";

export type AllNotesTableRow = NotesDatabaseRow & {
  studentLabel: string;
  kindLabel: string;
  /** 학생이 마지막으로 연 때(그룹 노트는 가장 최근 연 멤버). 아직 안 열었으면 null. */
  viewedLabel: string | null;
};

function ViewedText({ label }: { label: string | null }) {
  return label ? <>{label}</> : <span className="text-muted-foreground">아직 안 봄</span>;
}

export function AllNotesTable(props: { rows: AllNotesTableRow[]; returnTo: string; now?: number } | { pending: true }) {
  const data = "pending" in props ? null : props;
  return (
    <div className="@container">
      {/* 학생·종류·수정·열람 510px에 제목 240px가 들어갈 때만 표를 쓴다. */}
      <div className="hidden @min-[750px]:block">
        <table className="w-full table-fixed border-collapse text-body">
          <caption className="sr-only">전체 학생 노트 표. 최근 수정순입니다.</caption>
          <thead>
            <tr className="bg-muted">
              <th scope="col" className="label-ko h-9 pl-3.5 pr-2 text-left text-muted-foreground">제목</th>
              <th scope="col" className="label-ko w-[140px] px-2 text-left text-muted-foreground">학생</th>
              <th scope="col" className="label-ko w-[110px] px-2 text-left text-muted-foreground">종류</th>
              <th scope="col" aria-sort="descending" className="label-ko w-[130px] px-2 text-left text-foreground">수정 ↓</th>
              <th scope="col" className="label-ko w-[130px] px-2 text-left text-muted-foreground">학생 열람</th>
            </tr>
          </thead>
          <tbody className="rows-alt">
            {!data ? <PendingNoteRows columns={5} /> : data.rows.map((row) => (
              <tr key={row.id} className="relative transition-colors hover:bg-muted [&:nth-child(even)]:bg-row [&:nth-child(even)]:hover:bg-muted">
                <td className="h-11 overflow-hidden pl-3.5 pr-2">
                  <Link
                    href={buildPrivateNoteHref(row.id, data.returnTo)}
                    className="flex min-w-0 items-center gap-2.5 text-foreground after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
                  >
                    <FileText className="size-[15px] shrink-0 text-item-note" strokeWidth={1.6} aria-hidden="true" />
                    <span className="min-w-0 max-w-[70%] shrink-0 truncate font-medium">{row.title}</span>
                    <span className="min-w-0 flex-1 truncate text-ui text-muted-foreground">{row.preview}</span>
                  </Link>
                </td>
                <td className="truncate px-2 text-ui text-secondary-foreground">{row.studentLabel}</td>
                <td className="truncate px-2 text-ui text-secondary-foreground">{row.kindLabel}</td>
                <td className="truncate px-2 text-ui tabular-nums text-muted-foreground">{formatListUpdatedLabel(row, data.now)}</td>
                <td className="truncate px-2 text-ui text-muted-foreground" data-testid="note-viewed"><ViewedText label={row.viewedLabel} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul aria-label="노트 목록" className="flex flex-col @min-[750px]:hidden">
        {!data ? <PendingNoteCards all /> : data.rows.map((row) => (
          <li key={row.id} className="even:bg-row">
            <Link
              href={buildPrivateNoteHref(row.id, data.returnTo)}
              aria-label={`${row.title}, ${row.studentLabel}${row.groupName ? "" : " 학생"}, ${row.kindLabel}, 수정 ${formatListUpdatedLabel(row, data.now)}, 학생 열람 ${row.viewedLabel ?? "아직 안 봄"}`}
              className="flex flex-col gap-1 px-3.5 py-[11px] text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="truncate text-md font-medium">{row.title}</span>
                {row.groupName ? <GroupNoteBadge groupName={row.groupName} /> : null}
              </span>
              <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-secondary-foreground">
                <UnifiedItemStudentChip label={row.studentLabel} />
                <span className="shrink-0">{row.kindLabel}</span>
                <span className="text-muted-foreground">
                  {formatListUpdatedLabel(row, data.now)} 수정 · {row.viewedLabel ? `${row.viewedLabel} 열람` : "안 봄"}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
