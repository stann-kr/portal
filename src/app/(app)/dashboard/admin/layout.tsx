import { redirectPage } from "@/components/student-view/redirect-page";
import { getActiveAuthSession } from "@/lib/auth-guard";

export default async function AdminDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getActiveAuthSession();
  if (!session) return redirectPage("/login");
  if (session.user.role !== "admin") return redirectPage("/dashboard/student");
  return children;
}
