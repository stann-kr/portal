import type { ReactElement } from "react";
import { redirect } from "next/navigation";
import { getPortalSession, resolveStudentView } from "@/lib/auth-guard";
import { withStudentView } from "@/lib/student-view";
import { StudentViewEnded } from "./StudentViewEnded";

/**
 * 서버 page·layout의 이동. `return redirectPage(...)`로 쓴다.
 * 학생 시선으로 보는 요청이면 도착지에 보기 표시를 이어 붙여, 새로고침하거나 새 창으로 열어도 관리자 권한이 되지 않게 한다.
 * 볼 학생이 없어졌으면 어디로도 보내지 않고 닫힌 안내를 그 자리에 그린다. 앱 안 이동은 셸(AppShell)을 다시 그리지 않으므로
 * 화면이 직접 닫아야 하고, 주소에 표시가 남아 새로고침해도 그대로 닫혀 있다. 그 밖의 요청은 Next의 `redirect` 그대로다.
 */
export async function redirectPage(href: string): Promise<ReactElement> {
  const view = await resolveStudentView();
  if (view.kind === "ended") return <StudentViewEnded />;
  if (href === "/login" && (await getPortalSession())?.membership) redirect("/dashboard/student");
  redirect(view.kind === "student" ? withStudentView(href, view.session.user.id) : href);
}
