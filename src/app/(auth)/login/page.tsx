import { LoginLayout } from "@/components/auth/AuthPageLayout";
import { redirectPage } from "@/components/student-view/redirect-page";
import { LoginForm } from "@/components/auth/LoginForm";
import { AccountCleanupBootstrap } from "@/components/auth/AccountCleanupBootstrap";
import { OwnerlessLegacyDraftCleanup } from "@/components/auth/OwnerlessLegacyDraftCleanup";
import { notificationQuery, PASSWORD_CHANGE_PATH } from "@/auth.config";
import { StudentViewEnded } from "@/components/student-view/StudentViewEnded";
import { getSignedInSession, resolveStudentView } from "@/lib/auth-guard";
import { accountDeletionLoginMessage } from "@/lib/account-privacy-policy";
import { loginErrorMessage } from "@/lib/login-messages";

export const metadata = { title: "로그인" };

/**
 * @file src/app/(auth)/login/page.tsx
 * @description 로그인 페이지(캔버스 Login·MobileLogin). 로고와 가운데 열은 (auth) layout이 그린다.
 * NextAuth `searchParams.error`를 읽어 실패 사유를 사용자에게 표시.
 */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    code?: string;
    callbackUrl?: string;
    accountDeleted?: string;
    deviceCleanup?: string;
  }>;
}) {
  // 학생 시선 탭에서 볼 학생이 사라지면 화면이 여기로 보낸다. 로그인은 그대로이므로 안내만 보인다.
  if ((await resolveStudentView()).kind === "ended") return <StudentViewEnded />;
  const signedInSession = await getSignedInSession();
  if (signedInSession) {
    const path = signedInSession.user.passwordChangeRequired
      ? PASSWORD_CHANGE_PATH
      : signedInSession.user.role === "admin" ? "/dashboard/admin" : "/dashboard/student";
    return redirectPage(path + notificationQuery((await searchParams).callbackUrl));
  }

  const { error, code, callbackUrl, accountDeleted, deviceCleanup } =
    await searchParams;
  const deletionMessage = accountDeletionLoginMessage(
    accountDeleted,
    deviceCleanup,
  );

  return (
    <LoginLayout bootstrap={<AccountCleanupBootstrap />} cleanup={<OwnerlessLegacyDraftCleanup />}>
      {deletionMessage && (
        <div role="status" className="bg-panel px-3 py-2.5 text-ui text-foreground">
          {deletionMessage}
        </div>
      )}

      <LoginForm
        callbackUrl={typeof callbackUrl === "string" ? callbackUrl : undefined}
        initialError={typeof error === "string" ? loginErrorMessage(error, typeof code === "string" ? code : null) : null}
      />
    </LoginLayout>
  );
}
