/**
 * @file src/app/(app)/dashboard/page.tsx
 * @description 로그인 후 역할(role) 기반 대시보드 자동 리다이렉트.
 * /dashboard 직접 접근 또는 로그인 성공 후 기본 랜딩 포인트로 사용.
 */
import { portalSearchString, type PortalSearchParams } from "@/lib/portal-location";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { redirectPage } from "@/components/student-view/redirect-page";

export default async function DashboardPage({ searchParams }: { searchParams: Promise<PortalSearchParams> }) {
  const session = await getActiveAuthSession();

  if (!session?.user) {
    return redirectPage("/login");
  }

  const path = session.user.role === "admin" ? "/dashboard/admin" : "/dashboard/student";
  const query = portalSearchString(await searchParams);
  return redirectPage(query ? path + "?" + query : path);
}
