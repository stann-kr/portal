"use server";

import { eq } from "drizzle-orm";
import { createDb } from "@/db/client";
import { assignments, lessonGroupMembers, privateNotes, qnaThreads } from "@/db/schema";
import { listActiveStudentProfiles } from "@/lib/active-profile";
import { requireAdmin, resolveStudentView } from "@/lib/auth-guard";
import { studentIdInAdminUrl, studentOwnedPage, type StudentOwnedPage } from "@/lib/student-view-entry";

export type StudentViewChoice = {
  /** `ownsPage`: 지금 문서(노트·제출·질문)가 이 학생이 보는 것인지. */
  students: { id: string; name: string; ownsPage: boolean }[];
  /** 지금 화면에 정해진 활성 학생. 없으면 고르게 한다. */
  current: string | null;
};

/** 문서를 볼 수 있는 학생들. 개인 노트·제출·질문은 한 명, 그룹 노트는 지금 멤버다. */
async function pageStudents(page: StudentOwnedPage): Promise<string[]> {
  const db = createDb();
  if (page.kind === "assignment") {
    const [row] = await db.select({ studentId: assignments.studentId }).from(assignments).where(eq(assignments.id, page.id)).limit(1);
    return row ? [row.studentId] : [];
  }
  if (page.kind === "qna") {
    const [row] = await db.select({ studentId: qnaThreads.studentId }).from(qnaThreads).where(eq(qnaThreads.id, page.id)).limit(1);
    return row ? [row.studentId] : [];
  }
  const [note] = await db.select({ studentId: privateNotes.studentId, groupId: privateNotes.groupId })
    .from(privateNotes).where(eq(privateNotes.id, page.id)).limit(1);
  if (!note) return [];
  if (!note.groupId) return [note.studentId];
  const members = await db.select({ studentId: lessonGroupMembers.studentId })
    .from(lessonGroupMembers).where(eq(lessonGroupMembers.groupId, note.groupId));
  return members.map((member) => member.studentId);
}

/**
 * "학생 시선으로 보기"를 켜거나 학생을 바꿀 때의 고르기 목록. 관리자만 부른다.
 * 보기 탭에서는 session이 학생으로 좁혀져 있으므로 실제로 로그인한 관리자를 판정 결과에서 확인한다.
 */
export async function getStudentViewChoice(pathname: string, search: string): Promise<StudentViewChoice> {
  if ((await resolveStudentView()).kind === "none") await requireAdmin();
  const path = typeof pathname === "string" ? pathname : "";
  const page = studentOwnedPage(path);
  const [profiles, owners] = await Promise.all([listActiveStudentProfiles(), page ? pageStudents(page) : Promise.resolve<string[]>([])]);
  const students = profiles
    .map((student) => ({ id: student.id, name: student.displayName?.trim() || student.email, ownsPage: owners.includes(student.id) }))
    .sort((a, b) => a.name.localeCompare(b.name, "ko"));
  const fixed = page ? (owners.length === 1 ? owners[0]! : null) : studentIdInAdminUrl(path, typeof search === "string" ? search : "");
  return { students, current: students.some((student) => student.id === fixed) ? fixed : null };
}
