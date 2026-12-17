import type { ReactNode } from "react";
import { isAdminWorkspaceEnabled } from "@/lib/work-tabs-rollout";
import { renderStudentHubContent } from "./StudentHubContent";

export default async function StudentHubLayout({ children }: { children: ReactNode }) {
  return isAdminWorkspaceEnabled("admin") ? children : renderStudentHubContent(children);
}
