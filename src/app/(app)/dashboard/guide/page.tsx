/**
 * @file src/app/(app)/dashboard/guide/page.tsx
 * @description 공용 가이드 첫 화면. (볼 수 있는) 첫 페이지를 이 주소에서 바로 그리고(redirect 없음), 페이지가 없으면 빈 화면(관리자는 새 페이지)을,
 * 가이드가 열리지 않은 학생에게는 안내(GuideClosedNotice)를 보인다.
 */
import { redirectPage } from "@/components/student-view/redirect-page";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { GuidePageScreen } from "./GuidePageScreen";

export const dynamic = "force-dynamic";
export const metadata = { title: "가이드" };

export default async function GuideIndexPage() {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");
  return <GuidePageScreen index session={session} />;
}
