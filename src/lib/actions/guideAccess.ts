/**
 * @file src/lib/actions/guideAccess.ts
 * @description 학생별 가이드 열람 권한을 Stann이 정하는 server action(학생 상세 · 개요의 "가이드" 구획).
 * 모든 action은 관리자 확인과 대상이 학생인지 확인을 먼저 한다. 판정 규칙은 src/lib/guide-access.ts에 있다.
 */
"use server";

import { revalidatePath } from "next/cache";
import { createDb, createDbContext } from "@/db/client";
import { listActiveStudentProfiles } from "@/lib/active-profile";
import { requireAdmin, requirePortalStudentAccount, requireStudentTarget } from "@/lib/auth-guard";
import {
  isGuideAccessSetting,
  listGuidePageViewers,
  readStudentGuideAccess,
  writeGuideAccess,
  writeGuideAccessPage,
  type GuideAccessSetting,
  type GuidePageViewer,
} from "@/lib/guide-access";
import { parseGuidePageId } from "@/lib/guide-content";
import { listGuidePageSummaries } from "@/lib/guide-store";

/** 학생 상세에 보일 값: 지금 설정, 고른 페이지, 가이드 목차 순서의 전체 페이지. */
export type StudentGuideAccessView = {
  setting: GuideAccessSetting;
  pageIds: string[];
  pages: { id: string; title: string }[];
};

export type GuideAccessWriteResult = { ok: true } | { ok: false; error: string };

const MAX_CHANGED_PAGES = 500;

function revalidateGuideAccess(studentId: string): void {
  revalidatePath(`/dashboard/admin/students/members/${studentId}`);
  revalidatePath("/dashboard/guide", "layout");
  revalidatePath(`/dashboard/admin/students/${studentId}`);
}

/** 받은 페이지 id 목록. 하나라도 모양이 다르면 null. */
function parsePageIds(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > MAX_CHANGED_PAGES) return null;
  const ids = value.map((id) => parseGuidePageId(id));
  return ids.every((id): id is string => id !== null) ? [...new Set(ids)] : null;
}

export async function getStudentGuideAccess(studentId: string): Promise<StudentGuideAccessView> {
  const student = await requirePortalStudentAccount(studentId);
  const context = createDbContext();
  const [access, pages] = await Promise.all([
    readStudentGuideAccess(context, student.id),
    listGuidePageSummaries(context),
  ]);
  const existing = new Set(pages.map((page) => page.id));
  return {
    setting: access.setting,
    pageIds: access.pageIds.filter((id) => existing.has(id)),
    pages: pages.map((page) => ({ id: page.id, title: page.title })),
  };
}

/** 가이드 페이지 화면의 "열람 학생" 패널: 이 페이지를 기준으로 본 모든 학생. 없는 페이지면 null. */
export type GuidePageViewersView = {
  pageId: string;
  totalPages: number;
  students: GuidePageViewer[];
};

export async function getGuidePageViewers(pageId: string): Promise<GuidePageViewersView | null> {
  await requireAdmin();
  const id = parseGuidePageId(pageId);
  if (!id) return null;
  const context = createDbContext();
  const [pages, students] = await Promise.all([listGuidePageSummaries(context), listActiveStudentProfiles(createDb())]);
  const existingPageIds = new Set(pages.map((page) => page.id));
  if (!existingPageIds.has(id)) return null;
  return {
    pageId: id,
    totalPages: pages.length,
    students: await listGuidePageViewers(context, { pageId: id, existingPageIds, students }),
  };
}

/** 학생 상세에서 고른 값을 한 번에 저장한다. open·close는 저장된 값에서 바꾼 페이지만 담는다. */
export async function saveStudentGuideAccess(
  studentId: string,
  input: { setting: GuideAccessSetting; open: string[]; close: string[] },
): Promise<GuideAccessWriteResult> {
  const student = await requirePortalStudentAccount(studentId);
  if (!isGuideAccessSetting(input?.setting)) return { ok: false, error: "열람 설정을 다시 골라 주세요." };
  const open = parsePageIds(input.open);
  const close = parsePageIds(input.close);
  if (!open || !close || open.some((id) => close.includes(id))) return { ok: false, error: "페이지를 다시 골라 주세요." };
  const context = createDbContext();
  if (open.length > 0) {
    const existing = new Set((await listGuidePageSummaries(context)).map((page) => page.id));
    if (open.some((id) => !existing.has(id))) {
      return { ok: false, error: "고른 페이지 중 없는 페이지가 있습니다. 이미 삭제되었을 수 있습니다." };
    }
  }
  await writeGuideAccess(context, { studentId: student.id, setting: input.setting, open, close, now: new Date() });
  revalidateGuideAccess(student.id);
  return { ok: true };
}

/** 가이드 페이지의 "열람 학생" 패널에서 "선택" 학생에게 그 페이지를 열거나 닫는다. */
export async function setStudentGuideAccessPage(
  studentId: string,
  pageId: string,
  open: boolean,
): Promise<GuideAccessWriteResult> {
  const student = await requireStudentTarget(studentId);
  const id = parseGuidePageId(pageId);
  if (!id || typeof open !== "boolean") return { ok: false, error: "페이지를 다시 골라 주세요." };
  const context = createDbContext();
  if (open && !(await listGuidePageSummaries(context)).some((page) => page.id === id)) {
    return { ok: false, error: "가이드 페이지를 찾을 수 없습니다. 이미 삭제되었을 수 있습니다." };
  }
  await writeGuideAccessPage(context, { studentId: student.id, pageId: id, open, now: new Date() });
  revalidateGuideAccess(student.id);
  return { ok: true };
}
