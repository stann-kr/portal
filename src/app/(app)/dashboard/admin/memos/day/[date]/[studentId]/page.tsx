import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { MobileTopBar } from "@/components/app-shell/AppSidebar";
import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { MemoPage } from "@/components/lesson/MemoLayout";
import { InstructorMemoEditor } from "@/components/lesson/InstructorMemoEditor";
import { formatMemoDate } from "@/components/lesson/memo-date";
import { Button } from "@/components/ui/button";
import { getInstructorMemo, getRecentPaneMemoDates } from "@/lib/actions/instructorMemos";
import { findStudentTarget, getActiveAuthSession } from "@/lib/auth-guard";
import { adjacentNoteMemoDate, validNoteMemoDate } from "@/lib/note-memo-date";
import { getRequestNow } from "@/lib/request-time";
import { isWorkMemosEnabled } from "@/lib/work-tabs-rollout";
import { workDayMemoHref, workMemoContext } from "@/lib/work-note-links";

export const metadata = { title: "하루 메모" };

export default async function DayMemoPage({ params, searchParams }: {
  params: Promise<{ date: string; studentId: string }>;
  searchParams: Promise<{ fromNote?: string; fromStudent?: string; fromGroup?: string }>;
}) {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) redirect("/login");
  if (session.user.role !== "admin") redirect("/dashboard/student");
  const { date, studentId } = await params;
  if (!validNoteMemoDate(date)) notFound();
  const board = `/dashboard/admin/memos?${new URLSearchParams({ date, student: studentId })}`;
  if (!isWorkMemosEnabled(session.user.role)) redirect(board);
  const query = await searchParams;
  const context = workMemoContext(query);
  const student = await findStudentTarget(studentId);
  if (!student) notFound();
  const scope = { kind: "date" as const, date, studentId, paneNoteContext: context ?? undefined };
  const initial = await getInstructorMemo(scope);
  if (!initial) notFound();
  const recent = context ? await getRecentPaneMemoDates(scope) : null;
  const name = student.displayName?.trim() || student.email;
  const label = `${name} · ${formatMemoDate(date)}`;
  const href = (nextDate: string) => workDayMemoHref(studentId, nextDate, context);

  return (
    <WorkPage feature="memos" role={session.user.role} actorId={session.user.id} pathname={workDayMemoHref(studentId, date)}
      title={label} skeleton="memos" readAt={getRequestNow()} params={query}>
      <MemoPage>
        <MobileTopBar title="하루 메모" back={{ href: board, label: "메모판으로" }} />
        <section className="mx-auto grid w-full max-w-3xl gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-xl font-semibold tracking-title">{name} 하루 메모</h1>
            <Button asChild variant="ghost"><Link href={board}>메모판으로</Link></Button>
          </div>
          <nav className="flex flex-wrap items-center gap-2" aria-label="메모 날짜">
            <Button asChild variant="ghost"><Link href={href(adjacentNoteMemoDate(date, -1))}>전날</Link></Button>
            <time dateTime={date} className="text-ui tabular-nums">{formatMemoDate(date)}</time>
            <Button asChild variant="ghost"><Link href={href(adjacentNoteMemoDate(date, 1))}>다음 날</Link></Button>
          </nav>
          <InstructorMemoEditor scope={scope} initial={initial} actorId={session.user.id} label={label}
            placeholder="진도와 다음 수업에 참고할 메모" insertEnabled={false} />
          {recent?.length ? <details className="bg-row p-2 text-ui">
            <summary className="cursor-pointer px-2 py-2 font-medium">최근 메모 날짜</summary>
            <nav className="flex flex-wrap gap-1" aria-label="최근 메모 날짜">
              {recent.map((day) => <Button key={day} asChild variant="ghost">
                <Link href={href(day)} aria-current={date === day ? "date" : undefined}>{formatMemoDate(day)}</Link>
              </Button>)}
            </nav>
          </details> : null}
        </section>
      </MemoPage>
    </WorkPage>
  );
}
