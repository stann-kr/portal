/**
 * @file src/app/(app)/dashboard/guide/[pageId]/edit/page.tsx
 * @description 관리자 전용 가이드 페이지 편집. 노트 편집과 같은 초안·충돌·이탈 보호를 쓴다.
 */
import { getRequestNow } from "@/lib/request-time";
import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { notFound } from "next/navigation";
import { redirectPage } from "@/components/student-view/redirect-page";
import { GuideEditorForm } from "@/components/guide/GuideEditorForm";
import { getGuidePage, updateGuidePage } from "@/lib/actions/guide";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { guidePagePath, parseGuidePageId } from "@/lib/guide-content";

export const dynamic = "force-dynamic";
export const metadata = { title: "가이드 편집" };

export default async function GuideEditPage({ params }: { params: Promise<{ pageId: string }> }) {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");
  const { pageId } = await params;
  if (session.user.role !== "admin") {
    return redirectPage(parseGuidePageId(pageId) ? guidePagePath(pageId) : "/dashboard/guide");
  }

  const page = await getGuidePage(pageId);
  if (!page) notFound();

  const body = (
    <GuideEditorForm
      page={{ id: page.id, title: page.title, contentHtml: page.contentHtml, version: page.version }}
      actorId={session.user.id}
      action={updateGuidePage.bind(null, page.id)}
    />
  );

  return (
    <WorkPage feature="documents" role={session.user.role} actorId={session.user.id} pathname={`/dashboard/guide/${encodeURIComponent(pageId)}/edit`}
      title={`${page.title} · 편집`} skeleton="guide-edit" readAt={getRequestNow()}>
      {body}
    </WorkPage>
  );
}
