/**
 * @file src/lib/actions/studentHome.ts
 * @description 학생 홈 "오늘 할 것"의 도착한 피드백·답변. 로그인한 학생 본인 것만 읽는다.
 */
"use server";

import { createDb } from "@/db/client";
import { requireAuth } from "@/lib/auth-guard";
import { queryStudentHomeArrivals, type StudentHomeArrival } from "@/lib/student-home-arrivals";

/** 학생이 아니면 빈 목록. 다른 학생 id는 받지 않는다(세션의 학생만). */
export async function getMyHomeArrivals(referenceTime: Date = new Date()): Promise<StudentHomeArrival[]> {
  const session = await requireAuth();
  if (session.user.role !== "student" || !session.user.id) return [];
  return queryStudentHomeArrivals(createDb(), session.user.id, referenceTime);
}
