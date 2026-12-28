import { PasswordLayout } from "@/components/auth/AuthPageLayout";
import { redirectPage } from "@/components/student-view/redirect-page";
import { RequiredPasswordChange } from "@/components/auth/RequiredPasswordChange";
import { getSignedInSession } from "@/lib/auth-guard";

export const metadata = { title: "새 비밀번호 설정" };

/**
 * Stann이 발급한 임시 비밀번호로 로그인한 사용자는 이 화면에서 새 비밀번호를 정하기 전까지
 * 포탈의 다른 화면과 기능을 쓸 수 없다(캔버스 AccountPassword·MobileAccountPassword).
 */
export default async function RequiredPasswordChangePage() {
  const session = await getSignedInSession();
  if (!session) return redirectPage("/login");
  if (!session.user.passwordChangeRequired) {
    return redirectPage(session.user.role === "admin" ? "/dashboard/admin" : "/dashboard/student");
  }

  return (
    <PasswordLayout>
      <RequiredPasswordChange ownerId={session.user.id} accountEmail={session.user.email ?? null} />
    </PasswordLayout>
  );
}
