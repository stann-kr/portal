import type { ReactNode } from "react";
import { isAdminWorkspaceEnabled } from "@/lib/work-tabs-rollout";
import { StudentHubContent } from "./StudentHubContent";

export default function StudentHubLayout({ children }: { children: ReactNode }) {
  return isAdminWorkspaceEnabled("admin") ? children : <StudentHubContent>{children}</StudentHubContent>;
}
