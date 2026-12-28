import { redirectPage } from "@/components/student-view/redirect-page";
import { PASSWORD_CHANGE_PATH } from "@/auth.config";
import { getSignedInSession } from "@/lib/auth-guard";

export default async function RootPage() {
  const session = await getSignedInSession();

  if (session?.user.passwordChangeRequired) return redirectPage(PASSWORD_CHANGE_PATH);
  if (session?.user) {
    const role = session.user.role;
    return redirectPage(`/dashboard/${role === "admin" ? "admin" : "student"}`);
  }

  return redirectPage("/login");
}
