import { getRequestNow } from "@/lib/request-time";
import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { redirectPage } from "@/components/student-view/redirect-page";
import { LegacyDraftArchive } from "@/components/drafts/LegacyDraftArchive";
import { RecordPageFrame } from "@/components/notes/DocumentRecordFrame";
import { listLegacyServerDrafts } from "@/lib/actions/legacyDrafts";
import { getPortalSession } from "@/lib/auth-guard";

export const dynamic = "force-dynamic";
export const metadata = { title: "이전 초안 보관함" };

/** 실시간 공동 편집 전의 기기·계정 초안을 읽기 전용으로 보고 복사·삭제하는 화면. */
export default async function LegacyDraftsPage() {
  const session = await getPortalSession();
  if (!session?.user?.id) return redirectPage("/login");
  if (session.studentView) return redirectPage("/dashboard/student");
  const serverDrafts = await listLegacyServerDrafts();

  return (
    <WorkPage feature="admin" role={session.user.role} actorId={session.user.id!} pathname="/dashboard/drafts"
      title="이전 초안 보관함" skeleton="drafts" readAt={getRequestNow()}>
    <RecordPageFrame kind="drafts" backHref={session.user.role === "admin" ? "/dashboard/admin" : "/dashboard/student"}>
      <LegacyDraftArchive actorId={session.user.id} serverDrafts={serverDrafts} />
    </RecordPageFrame>
    </WorkPage>
  );
}
