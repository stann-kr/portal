import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
/**
 * 수강 종료한 학생의 보기 전용 상세(캔버스 UxReview1120Policies ⑩, 2026-11-20 사용자 결정).
 * '수강 종료한 학생' 목록의 이름에서 온다. 노트·과제·Q&A·디깅을 복원하지 않고 읽기만 하고, 고치기·추가·삭제는 없다.
 * 관리자이면서 대상이 수강 종료한 학생일 때만 그린다. 수강 중인 학생이면 원래 학생 상세로 보낸다.
 */
import { ArchivedDetailLayout, TABS } from "./ArchivedDetailLayout";
import { notFound } from "next/navigation";
import { redirectPage } from "@/components/student-view/redirect-page";
import { Paperclip } from "lucide-react";
import { RichTextContent } from "@/components/editor/RichTextContent";
import { DiggingTabs } from "@/components/digging/DiggingTabs";
import { DiggingBoard } from "@/components/digging/DiggingBoard";
import { DiggingFeedbackList } from "@/components/digging/DiggingFeedbackPanel";
import { formatDugOn } from "@/lib/digging-day";
import { MixAnalysisRating } from "@/components/feedback/MixAnalysisReview";
import { mediaSourceLabel } from "@/components/player/media-source";
import { ReplyCard } from "@/components/qna/ReplyCard";
import { getStudentById } from "@/lib/actions/students";
import {
  loadArchivedStudentRecords,
  resolveArchivedRecordTab,
  type ArchivedAssignmentRecord,
  type ArchivedDiggingRecord,
} from "@/lib/archived-student-records";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { formatKstDot } from "@/lib/kst-format";
import { formatAnalysisClock } from "@/lib/mix-analysis";
import { getRequestNow } from "@/lib/request-time";
import { formatTimestamp } from "@/lib/utils/format";
import { formatTimeRange } from "@/lib/time-range";
import { ArchivedRecordRow } from "./ArchivedRecordRow";
import { ArchivedStudentBanner } from "./ArchivedStudentBanner";

export const metadata = { title: "수강 종료한 학생" };

const PLAYLIST_PROVIDER_LABEL = { beatport: "Beatport", soundcloud: "SoundCloud" } as const;

/** 디깅 탭(보기 전용): Stann의 디깅 피드백, 플레이리스트, 아티스트·레이블, 트랙 보드. */
function DiggingRecords({ record, studentId }: { record: ArchivedDiggingRecord; studentId: string }) {
  const playlistHeading = `archived-playlists-heading-${studentId}`;
  return (
    <div className="flex flex-col gap-8 pt-4">
      <DiggingFeedbackList feedbacks={record.feedbacks} />
      <DiggingTabs key={studentId} initialNames={record.names} trackCount={record.tracks.length}>
        {record.playlists.length === 0 && (record.columns.length === 0 || record.tracks.length === 0) ? (
          <p className="text-body text-muted-foreground">남긴 트랙 기록이 없습니다.</p>
        ) : null}
        {record.playlists.length > 0 ? (
          <section aria-labelledby={playlistHeading} className="flex flex-col gap-2">
            <h2 id={playlistHeading} className="flex min-h-9 items-center bg-muted px-3.5 text-ui font-semibold text-foreground">플레이리스트</h2>
            <ul className="flex flex-col">
              {record.playlists.map((playlist) => (
                <li key={playlist.id} className="flex flex-col gap-0.5 px-3.5 py-2.5 even:bg-row">
                  <a
                    href={playlist.url}
                    target="_blank"
                    rel="noreferrer"
                    className="self-start text-body font-medium hover:text-secondary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {playlist.title || `${PLAYLIST_PROVIDER_LABEL[playlist.provider]} 플레이리스트`}
                    <span aria-hidden="true"> ↗</span>
                    <span className="sr-only">(새 창에서 열기)</span>
                  </a>
                  <span className="label-ko text-muted-foreground">
                    <span className="sr-only">디깅한 날 </span>{formatDugOn(playlist.dugOn)} · {PLAYLIST_PROVIDER_LABEL[playlist.provider]}
                  </span>
                  {playlist.note ? <p className="whitespace-pre-wrap break-words text-ui text-secondary-foreground">{playlist.note}</p> : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {record.columns.length > 0 && record.tracks.length > 0 ? (
          <DiggingBoard
            heading={<h2 className="flex min-h-9 items-center bg-muted px-3.5 text-ui font-semibold text-foreground">트랙</h2>}
            initialColumns={record.columns.map((column) => ({ ...column, isDefault: column.isDefault ?? false, sortOrder: column.sortOrder ?? 0 }))}
            initialTracks={record.tracks}
            readonly
          />
        ) : null}
      </DiggingTabs>
    </div>
  );
}

function AssignmentBody({ record }: { record: ArchivedAssignmentRecord }) {
  return (
    <div className="flex flex-col gap-4">
      <section aria-label="제출" className="flex flex-col gap-2">
        {record.mediaUrl ? (
          <a
            href={record.mediaUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 max-w-full items-center gap-1.5 self-start bg-plate-key px-3 text-ui text-foreground transition-colors hover:bg-plate-key-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-7 md:px-2.5 md:text-xs"
          >
            <Paperclip className="size-3.5 shrink-0" strokeWidth={1.6} aria-hidden="true" />
            <span className="truncate">{record.mediaUrl.startsWith("/") ? "제출 파일" : mediaSourceLabel(record.mediaUrl)}</span>
            <span className="sr-only">(새 창에서 열기)</span>
          </a>
        ) : null}
        {record.analysis ? (
          <>
            <MixAnalysisRating analysis={record.analysis} />
            {record.analysis.entries.length > 0 ? (
              <ul className="flex flex-col gap-1 text-body leading-6">
                {record.analysis.entries.map((entry, index) => (
                  <li key={index} className="flex gap-2.5">
                    <span className="w-12 shrink-0 font-mono text-xs leading-6 tabular-nums text-muted-foreground">
                      {entry.at === null ? "–" : formatAnalysisClock(entry.at)}
                    </span>
                    <span className="min-w-0 break-words">{entry.memo}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : null}
        {record.textHtml ? <RichTextContent html={record.textHtml} className="text-body leading-6" /> : null}
      </section>
      <section aria-label="피드백" className="flex flex-col gap-1.5 bg-panel p-3">
        <h3 className="label-ko text-muted-foreground">피드백</h3>
        {record.feedbacks.length > 0 ? (
          <ul className="flex flex-col gap-1.5 text-body leading-6">
            {record.feedbacks.map((feedback) => (
              <li key={feedback.id} className="flex gap-2.5">
                <span className="w-12 shrink-0 font-mono text-xs leading-6 tabular-nums text-muted-foreground">
                  {feedback.timeMarker === null ? "전체" : formatTimeRange(feedback.timeMarker, feedback.timeMarkerEnd, formatTimestamp)}
                </span>
                <span className="min-w-0 whitespace-pre-wrap break-words">{feedback.content}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body text-muted-foreground">{record.reviewedAt ? "피드백 없이 확인했습니다." : "피드백이 없습니다."}</p>
        )}
      </section>
    </div>
  );
}

export default async function ArchivedStudentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");
  if (session.user.role !== "admin") return redirectPage("/dashboard/student");

  const { id: studentId } = await params;
  const query = await searchParams;
  const { tab } = query;
  const activeTab = resolveArchivedRecordTab(tab);
  const records = await loadArchivedStudentRecords(studentId, activeTab);
  if (!records) {
    // 복원한 학생은 원래 학생 상세에서 본다.
    if (await getStudentById(studentId)) return redirectPage(`/dashboard/admin/students/${encodeURIComponent(studentId)}`);
    notFound();
  }
  const now = new Date(getRequestNow());
  const dot = (value: Date | null) => (value ? formatKstDot(value, { referenceTime: now }) : "–");
  const { student, counts } = records;
  const emptyText = TABS.find((item) => item.key === activeTab)?.empty ?? "";

  return (
    <WorkPage feature="admin" role={session.user.role} actorId={session.user.id}
      pathname={`/dashboard/admin/students/archived/${encodeURIComponent(studentId)}`} params={query}
      title={student.name} skeleton="archived-detail" readAt={now.getTime()}>
    <ArchivedDetailLayout
      activeTab={activeTab}
      student={student}
      counts={counts}
      banner={<ArchivedStudentBanner studentId={student.id} name={student.name} archivedLabel={student.archivedAt ? dot(student.archivedAt) : null} />}
    >
      {records.tab === "digging" ? (
        records.rows.tracks.length === 0 && records.rows.playlists.length === 0 && records.rows.names.length === 0 && records.rows.feedbacks.length === 0 ? (
          <p className="py-4 text-body text-muted-foreground">{emptyText}</p>
        ) : (
          <DiggingRecords record={records.rows} studentId={student.id} />
        )
      ) : records.rows.length === 0 ? (
        <p className="py-4 text-body text-muted-foreground">{emptyText}</p>
      ) : (
        <ul aria-label={`${TABS.find((item) => item.key === activeTab)?.label ?? ""} 기록`} className="flex flex-col">
          {records.tab === "notes"
            ? records.rows.map((note) => (
                <ArchivedRecordRow key={note.id} title={note.title || "제목 없음"} meta={dot(note.date)}>
                  {note.contentHtml.trim() ? (
                    <RichTextContent html={note.contentHtml} className="text-body leading-6" />
                  ) : (
                    <p className="text-body text-muted-foreground">내용이 없습니다.</p>
                  )}
                </ArchivedRecordRow>
              ))
            : records.tab === "assignments"
              ? records.rows.map((record) => (
                  <ArchivedRecordRow key={record.id} title={record.title} meta={dot(record.submittedAt)}>
                    <AssignmentBody record={record} />
                  </ArchivedRecordRow>
                ))
              : records.rows.map((thread) => (
                  <ArchivedRecordRow key={thread.id} title={thread.title} meta={dot(thread.createdAt)}>
                    <ul
                      aria-label="질문과 답변"
                      className="flex flex-col [&>li:first-child]:pt-0 [&>li:last-child]:pb-0"
                    >
                      {thread.replies.map((reply) => (
                        <ReplyCard key={reply.id} reply={reply} />
                      ))}
                    </ul>
                  </ArchivedRecordRow>
                ))}
        </ul>
      )}
    </ArchivedDetailLayout>
    </WorkPage>
  );
}
