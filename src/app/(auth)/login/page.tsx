import { LoginLayout } from "@/components/auth/AuthPageLayout";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/LoginForm";
import { AccountCleanupBootstrap } from "@/components/auth/AccountCleanupBootstrap";
import { OwnerlessLegacyDraftCleanup } from "@/components/auth/OwnerlessLegacyDraftCleanup";
import { PASSWORD_CHANGE_PATH } from "@/auth.config";
import { getSignedInSession } from "@/lib/auth-guard";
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
  const signedInSession = await getSignedInSession();
  if (signedInSession) {
    redirect(
      signedInSession.user.passwordChangeRequired
        ? PASSWORD_CHANGE_PATH
        : signedInSession.user.role === "admin"
          ? "/dashboard/admin"
          : "/dashboard/student",
    );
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
        <div role="status" className="rounded-md bg-sidebar px-3 py-2.5 text-ui text-foreground">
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
