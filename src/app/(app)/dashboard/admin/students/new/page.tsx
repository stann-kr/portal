import { redirectPage } from "@/components/student-view/redirect-page";
import { WorkPage } from "@/components/app-shell/tabs/WorkPage";
import { getActiveAuthSession } from "@/lib/auth-guard";
import { getRequestNow } from "@/lib/request-time";
import { NewStudentFormPage } from "./NewStudentFormPage";

export default async function NewStudentPage() {
  const session = await getActiveAuthSession();
  if (!session?.user?.id) return redirectPage("/login");
  if (session.user.role !== "admin") return redirectPage("/dashboard/student");
  return <WorkPage feature="admin" role={session.user.role} actorId={session.user.id}
    pathname="/dashboard/admin/students/new" title="수강생 추가" readAt={getRequestNow()} skeleton="student-new">
    <NewStudentFormPage />
  </WorkPage>;
}
