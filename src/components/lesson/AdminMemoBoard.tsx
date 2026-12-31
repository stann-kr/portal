"use client";

import { NativeSelect } from "@/components/ui/native-select";
import Link from "@/components/ui/app-link";
import { useCallback } from "react";
import { CHIP_CLASS, MemoEntry, MemoLayout } from "./MemoLayout";
import { useProgressRouter } from "@/components/app-shell/NavigationProgress";
import { buildAdminMemoHref } from "@/components/app-shell/navigation";
import { MemoDayNotes } from "./MemoDayNotes";
import { InstructorMemoEditor } from "@/components/lesson/InstructorMemoEditor";
import { formatMemoDate, memoExcerpt } from "@/components/lesson/DatedInstructorMemos";
import { LEDGER_HEADER_LINK_CLASS, LedgerEmptyRow } from "@/components/student-portal/today/HomeSection";
import type { AdminMemoBoard as AdminMemoBoardData, AdminMemoBoardEntry } from "@/lib/actions/instructorMemos";
import { PastMoreLink } from "@/components/ui/past-more-link";
import { PAST_ROWS_STEP } from "@/lib/past-rows";
import { formatKstClock } from "@/lib/kst-format";
import { buildAdminStudentDetailHref } from "@/lib/student-space-routes";

const CHIP_GROUP_CLASS = "flex min-w-0 flex-wrap items-center gap-1.5 touch:gap-2";

function EntryRow({
  entry,
  label,
  showDate,
  href,
  current,
}: {
  entry: AdminMemoBoardEntry;
  /** 한 학생의 메모만 보이는 목록에서는 이름을 되풀이하지 않는다. */
  label?: string;
  showDate: boolean;
  href: string;
  current: boolean;
}) {
  return (
    <MemoEntry
      href={href}
      current={current}
      date={showDate ? formatMemoDate(entry.date) : undefined}
      label={label}
    >
      {memoExcerpt(entry.contentHtml) || "내용 없음"}
    </MemoEntry>
  );
}

/**
 * 관리자 "메모" 화면 본문(캔버스 MemoNav1127 ①). 날짜를 먼저 고르고 그날 레슨 학생부터 한 번에 고른다.
 * 학생을 고르면 오른쪽 목록은 그 학생의 지난 메모만 보이고, `?past=`만큼 펼친다(학생을 바꾸면 처음 줄 수로 돌아간다).
 * 날짜·학생은 주소(`?date=&student=`)에 둬 새로고침·뒤로가기가 같은 자리를 연다. 저장하면 목록과 점을 다시 받는다.
 */
export function AdminMemoBoard({ board, actorId }: { board: AdminMemoBoardData; actorId: string }) {
  const router = useProgressRouter();
  const { date, today, students, selectedStudentId, memo, dayEntries, recentEntries, recentTotal, pastRows } = board;
  const labels = new Map(students.map((student) => [student.id, student.label]));
  const label = (id: string) => labels.get(id) ?? "학생";
  const selected = selectedStudentId ? students.find((student) => student.id === selectedStudentId) ?? null : null;
  const lessonStudents = students.filter((student) => student.lessonAt);
  const otherStudents = students.filter((student) => !student.lessonAt);
  const href = (next: { date?: string; studentId?: string | null; pastRows?: number }) => {
    const studentId = next.studentId === undefined ? selectedStudentId : next.studentId;
    return buildAdminMemoHref({
      date: next.date ?? date,
      studentId,
      today,
      pastRows: next.pastRows ?? (studentId === selectedStudentId ? pastRows : undefined),
    });
  };

  const handleSaved = useCallback(() => router.refresh(), [router]);

  const chip = (student: (typeof students)[number]) => (
    <Link key={student.id} href={href({ studentId: student.id })} aria-current={student.id === selectedStudentId ? "true" : undefined} className={CHIP_CLASS}>
      {student.label}
      {student.lessonAt ? (
        <span className="font-mono text-xs tabular-nums">{formatKstClock(student.lessonAt)}</span>
      ) : null}
      {student.hasMemo ? <span aria-label="메모 있음" className="size-1.5 bg-current opacity-70" /> : null}
    </Link>
  );

  return (
    <MemoLayout
      date={date}
      today={today}
      data={{
        lessonCount: lessonStudents.length,
        dayCount: dayEntries.length,
        onDate: (date) => router.push(href({ date })),
        href,
        students: (
          <>
            {students.length === 0 ? (
              <p className="text-body text-muted-foreground">수강 중인 학생이 없습니다.</p>
            ) : (
              // 레슨 있는 학생과 나머지를 묶음으로 나눈다. 줄이 바뀌어도 두 묶음이 한 줄에 섞이지 않는다.
              <div className="flex flex-wrap gap-x-6 gap-y-4 max-sm:w-full max-sm:gap-y-2">
                {lessonStudents.length > 0 ? <div role="group" aria-label="이 날 레슨 학생" className={CHIP_GROUP_CLASS}>{lessonStudents.map(chip)}</div> : null}
                {otherStudents.length > 0 ? (
                  <>
                    <div role="group" aria-label="이 날 레슨 없는 학생" className={CHIP_GROUP_CLASS + " max-sm:hidden"}>{otherStudents.map(chip)}</div>
                    <NativeSelect
                      aria-label="이 날 레슨 없는 학생"
                      className="h-11 w-full min-w-0 px-3 text-base sm:hidden"
                      value={selected && !selected.lessonAt ? selected.id : ""}
                      onChange={(event) => router.push(href({ studentId: event.target.value }))}
                    >
                      <option value="" disabled>다른 학생 선택</option>
                      {otherStudents.map((student) => (
                        <option key={student.id} value={student.id}>{student.label}{student.hasMemo ? " · 메모 있음" : ""}</option>
                      ))}
                    </NativeSelect>
                  </>
                ) : null}
              </div>
            )}
          </>
        ),
        editor: (
          <>
            {selected && memo ? (
              <section aria-labelledby="admin-memo-editor-heading" className="flex max-w-[880px] flex-col gap-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 id="admin-memo-editor-heading" className="text-body font-medium">
                    {selected.label} · {formatMemoDate(date)}
                  </h2>
                  <Link
                    href={`${buildAdminStudentDetailHref(selected.id, "overview")}&memoDate=${date}#dated-instructor-memos`}
                    className="inline-flex items-center gap-1 text-ui text-secondary-foreground touch:min-h-11 hover:text-foreground"
                  >
                    학생 상세 <span aria-hidden="true">→</span>
                  </Link>
                </div>
                <MemoDayNotes studentId={selected.id} date={date}
                  returnTo={href({})} />
                <InstructorMemoEditor
                  key={`${selected.id}:${date}`}
                  scope={{ kind: "date", studentId: selected.id, date }}
                  initial={memo}
                  actorId={actorId}
                  label={`${selected.label} ${formatMemoDate(date)} 메모`}
                  placeholder="오늘 진도, 다음 수업에서 이어갈 것(학생에게 보이지 않음)"
                  minHeight="160px"
                  onSaved={handleSaved}
                />
              </section>
            ) : students.length > 0 ? (
              <p className="text-body text-muted-foreground">학생을 고르면 이 날짜 메모를 바로 씁니다.</p>
            ) : null}
          </>
        ),
        day: (
          <>
            {dayEntries.length === 0 ? (
              <LedgerEmptyRow>이 날 남긴 메모가 없습니다.</LedgerEmptyRow>
            ) : (
              <ul>
                {dayEntries.map((entry) => (
                  <EntryRow
                    key={entry.studentId}
                    entry={entry}
                    label={label(entry.studentId)}
                    showDate={false}
                    href={href({ date: entry.date, studentId: entry.studentId })}
                    current={entry.studentId === selectedStudentId}
                  />
                ))}
              </ul>
            )}
          </>
        ),
        recentTitle: selected ? `${selected.label} 지난 메모` : "최근 메모",
        recentCount: recentTotal,
        recentAside: selected ? <Link href={href({ studentId: null })} className={LEDGER_HEADER_LINK_CLASS}>전체 학생 보기</Link> : null,
        recent: (
          <>
            {recentEntries.length === 0 ? (
              <LedgerEmptyRow>아직 남긴 날짜 메모가 없습니다.</LedgerEmptyRow>
            ) : (
              <ul>
                {recentEntries.map((entry) => (
                  <EntryRow
                    key={`${entry.studentId}:${entry.date}`}
                    entry={entry}
                    label={selected ? undefined : label(entry.studentId)}
                    showDate
                    href={href({ date: entry.date, studentId: entry.studentId })}
                    current={entry.studentId === selectedStudentId && entry.date === date}
                  />
                ))}
              </ul>
            )}
            <PastMoreLink label="지난 메모" rows={pastRows} shown={recentEntries.length} total={recentTotal}
              nextHref={href({ pastRows: pastRows + PAST_ROWS_STEP })} />
          </>
        ),
      }}
    />
  );
}
