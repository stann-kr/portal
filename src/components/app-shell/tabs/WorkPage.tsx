import type { ReactNode } from "react";
import { isAdminWorkspaceEnabled, isWorkDocumentsEnabled, isWorkMemosEnabled, isWorkTabsEnabled } from "@/lib/work-tabs-rollout";
import { RouteEntry, type WorkRoute } from "./RouteEntry";
import { workResource } from "./tab-state";

export function WorkPage({ role, member, actorId, pathname, title, skeleton, readAt, params, children, feature, activeStudentIds, studentId, restoreUnavailable }: {
  role: string | undefined;
  member?: boolean;
  actorId: string;
  pathname: string;
  title: string;
  skeleton: Extract<WorkRoute, { kind: "page" }>["skeleton"];
  readAt: number;
  params?: Record<string, string | string[] | undefined>;
  children: ReactNode;
  activeStudentIds?: readonly string[];
  studentId?: string;
  restoreUnavailable?: boolean;
  feature?: "documents" | "memos" | "admin";
}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {})) {
    for (const item of typeof value === "string" ? [value] : value ?? []) query.append(key, item);
  }
  query.sort();
  // 학생은 스위치가 하나이고, 학생 등록 규칙에 있는 화면만 탭이 된다.
  const enabled = role === "student" ? isWorkTabsEnabled(role) && workResource(`${pathname}?${query}`, { role, member, documents: true }) !== null
    : feature === "documents" ? isWorkDocumentsEnabled(role)
    : feature === "memos" ? isWorkMemosEnabled(role)
      : feature === "admin" ? isAdminWorkspaceEnabled(role) : isWorkTabsEnabled(role);
  if (!enabled) return children;
  return <RouteEntry route={{ kind: "page", actorId, pathname, title, skeleton, readAt,
    search: params ? query.toString() : undefined, body: children, activeStudentIds, studentId, restoreUnavailable }} />;
}
