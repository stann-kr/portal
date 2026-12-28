/**
 * @file src/lib/actions/studentHome.ts
 * @description 학생 홈 "오늘 할 것"의 도착한 피드백·답변. 로그인한 학생 본인 것만 읽고, 확인(열기·"확인" 키)과 그 되돌리기도 본인 것만 다룬다.
 */
"use server";

import { isReadOnlyRequest } from "@/lib/request-write-gate";
import { createDb } from "@/db/client";
import { requireAuth } from "@/lib/auth-guard";
import {
  clearStudentHomeArrivalSeen,
  isStudentHomeArrivalKind,
  queryStudentHomeArrivals,
  recordStudentHomeArrivalSeen,
  type StudentHomeArrival,
} from "@/lib/student-home-arrivals";

/** 학생이 아니면 빈 목록. 다른 학생 id는 받지 않는다(세션의 학생만). */
export async function getMyHomeArrivals(referenceTime: Date = new Date()): Promise<StudentHomeArrival[]> {
  const session = await requireAuth();
  if (session.user.role !== "student" || !session.user.id) return [];
  return queryStudentHomeArrivals(createDb(), session.user.id, referenceTime);
}

/**
 * 도착한 것 하나를 확인했다(줄을 열었거나 "확인"을 눌렀다). 학생 본인 항목만 남기고, 관리자·남의 항목·모르는 종류는 아무것도 하지 않는다.
 * 홈은 누르는 즉시 줄을 걷고 결과를 기다리지 않는다(열기 이동을 막지 않는다).
 */
export async function markMyHomeArrivalSeen(kind: string, itemId: string, arrivedAt: Date): Promise<boolean> {
  // 학생 시선(보기 전용)은 기록을 남기지 않는다.
  if (await isReadOnlyRequest()) return false;
  const session = await requireAuth();
  if (session.user.role !== "student" || !session.user.id) return false;
  if (!isStudentHomeArrivalKind(kind) || typeof itemId !== "string" ||
      !(arrivedAt instanceof Date) || !Number.isFinite(arrivedAt.getTime())) return false;
  return recordStudentHomeArrivalSeen(createDb(), session.user.id, kind, itemId, arrivedAt);
}

/** 홈 "확인"을 되돌린다. 학생 본인의 확인 기록만 지우고, 관리자·모르는 종류는 아무것도 하지 않는다. */
export async function unmarkMyHomeArrivalSeen(kind: string, itemId: string, arrivedAt: Date): Promise<boolean> {
  // 학생 시선(보기 전용)은 기록을 남기지 않는다.
  if (await isReadOnlyRequest()) return false;
  const session = await requireAuth();
  if (session.user.role !== "student" || !session.user.id) return false;
  if (!isStudentHomeArrivalKind(kind) || typeof itemId !== "string" ||
      !(arrivedAt instanceof Date) || !Number.isFinite(arrivedAt.getTime())) return false;
  return clearStudentHomeArrivalSeen(createDb(), session.user.id, kind, itemId, arrivedAt);
}
