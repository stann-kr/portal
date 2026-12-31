"use server";

import { and, desc, eq, gt, gte, isNotNull, isNull, notExists, or } from "drizzle-orm";
import { createDb } from "@/db/client";
import { profiles, surveyResponses, surveys } from "@/db/schema";
import { requireAdmin, requirePortalAuth } from "@/lib/auth-guard";
import { notifyPush } from "@/lib/push/notify";
import { audienceAccess } from "@/lib/community-audience";
import { signedUpRecipients } from "@/lib/push-notice-audience";
import { isReadOnlyRequest } from "@/lib/request-write-gate";
import { STUDENT_VIEW_WRITE_MESSAGE } from "@/lib/student-view";
import type { HomeSurvey } from "@/lib/student-today";
import { SURVEY_LIMITS } from "@/lib/survey";
import { createSurvey, getSurveyForEdit } from "./surveys";

/** 학생 홈과 다시 알리기에서 함께 쓰는 응답 가능 조건. */
function acceptingOnce(now: Date) {
  return and(
    isNull(surveys.deletedAt),
    eq(surveys.status, "OPEN"),
    eq(surveys.repeatable, false),
    or(isNull(surveys.closesAt), gt(surveys.closesAt, now)),
  );
}

export async function getMyHomeSurveys(): Promise<HomeSurvey[]> {
  const session = await requirePortalAuth();
  if (session.studentView || session.user.role !== "student" || await isReadOnlyRequest()) return [];
  const db = createDb();
  const now = new Date();
  const cutoff = new Date(now.getTime() - 90 * 86400_000);
  return db.select({ id: surveys.id, title: surveys.title, closesAt: surveys.closesAt })
    .from(surveys)
    .where(and(
      acceptingOnce(now),
      audienceAccess(surveys.audience, session),
      or(isNotNull(surveys.closesAt), gte(surveys.openedAt, cutoff)),
      notExists(db.select({ id: surveyResponses.id }).from(surveyResponses).where(and(
        eq(surveyResponses.surveyId, surveys.id), eq(surveyResponses.studentId, session.user.id),
      ))),
    ))
    .orderBy(desc(surveys.openedAt), surveys.id);
}

export async function remindUnansweredStudents(surveyId: string): Promise<
  { success: true; sentTo: number } | { success: false; error: string }
> {
  if (await isReadOnlyRequest()) return { success: false, error: STUDENT_VIEW_WRITE_MESSAGE };
  const session = await requireAdmin();
  if (session.studentView) return { success: false, error: STUDENT_VIEW_WRITE_MESSAGE };
  if (typeof surveyId !== "string" || !surveyId) return { success: false, error: "설문을 찾을 수 없습니다." };
  const db = createDb();
  // 설문 상태와 대상자를 한 번에 확인한다. 이름 없는 답이 있으면 대상자도 인원도 돌려주지 않는다.
  const targets = await db.select({ id: profiles.id, title: surveys.title })
    .from(surveys)
    .innerJoin(profiles, signedUpRecipients(surveys.audience))
    .where(and(
      eq(surveys.id, surveyId), acceptingOnce(new Date()),
      notExists(db.select({ id: surveyResponses.id }).from(surveyResponses).where(and(
        eq(surveyResponses.surveyId, surveys.id),
        or(eq(surveyResponses.named, false), eq(surveyResponses.studentId, profiles.id)),
      ))),
    ));
  const first = targets[0];
  if (!first) return { success: false, error: "알림을 보낼 수 없습니다. 설문 상태와 응답을 확인해 주세요." };
  await notifyPush(
    { kind: "profiles", profileIds: targets.map(({ id }) => id) },
    {
      category: "announcement",
      title: "설문 알림",
      body: `‘${first.title.length > 40 ? `${first.title.slice(0, 39)}…` : first.title}’ 설문에 답해 주세요.`,
      url: `/community/surveys/${encodeURIComponent(surveyId)}`,
      tag: `survey:${surveyId}:reminder`,
    },
    { excludeProfileId: session.user.id, community: { surveyId } },
  );
  return { success: true, sentTo: targets.length };
}

export async function copySurvey(surveyId: string, operationId: string) {
  if (await isReadOnlyRequest()) return { success: false as const, error: STUDENT_VIEW_WRITE_MESSAGE };
  const source = await getSurveyForEdit(surveyId);
  if (!source) return { success: false as const, error: "설문을 찾을 수 없습니다." };
  const suffix = " 복사본";
  const title = [...source.title].slice(0, SURVEY_LIMITS.title - suffix.length).join("").trimEnd() + suffix;
  return createSurvey({ survey: { ...source, title }, closesAt: null, operationId });
}
