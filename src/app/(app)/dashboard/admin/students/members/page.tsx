import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { redirectPage } from "@/components/student-view/redirect-page";
import Link from "@/components/ui/app-link";
import { BackLink, PageFrame, PageHeader } from "@/components/ui/page-frame";
import { getArchivedStudents } from "@/lib/actions/students";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { formatKstDot } from "@/lib/kst-format";
import { getRequestNow } from "@/lib/request-time";

export const metadata = { title: "커뮤니티 멤버" };

export default async function MembersPage() {
  const session = await getActiveAuthSession();
  if (!session) return redirectPage("/login");
  if (session.user.role !== "admin") return redirectPage("/dashboard/student");
  const members = await getArchivedStudents(true);
  const now = new Date(getRequestNow());
  return (
    <WorkPage feature="admin" role="admin" actorId={session.user.id} pathname="/dashboard/admin/students/members"
      title="커뮤니티 멤버" skeleton="members" readAt={now.getTime()}>
      <PageFrame width="list" back>
        <PageHeader title="커뮤니티 멤버" meta={`${members.length}명`} back={<BackLink href="/dashboard/admin?section=students">학생</BackLink>} />
        {!members.length ? <p className="text-body text-muted-foreground">커뮤니티 멤버가 없습니다.</p> : (
          <ul>
            {members.map(({ id, displayName, email, archivedAt }) => (
              <li key={id} className="even:bg-row">
                <Link href={`/dashboard/admin/students/members/${encodeURIComponent(id)}`}
                  className="flex min-h-12 items-center gap-3 px-3.5 py-2.5 hover:bg-plate-key focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                  <span className="min-w-0 flex-1 break-words text-body font-medium">
                    {displayName || email}
                    {displayName ? <span className="block text-ui font-normal text-muted-foreground">{email}</span> : null}
                  </span>
                  {archivedAt ? <span className="text-xs tabular-nums text-muted-foreground">{formatKstDot(archivedAt, { referenceTime: now })} 종료</span> : null}
                  <span aria-hidden="true">→</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </PageFrame>
    </WorkPage>
  );
}
