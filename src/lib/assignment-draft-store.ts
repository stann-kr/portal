/**
 * 과제 글 계정 사본(0035 `assignment_drafts`)의 조회·정리 query. 서버 action에서만 부른다.
 * 제출 action은 성공한 뒤 같은 글의 사본을 지워 다른 기기가 제출 전 글을 다시 살리지 않게 한다.
 */
import { and, eq, isNotNull, max, or } from "drizzle-orm";
import type { DrizzleDb } from "@/db/client";
import { assignmentDrafts } from "@/db/schema";

/** 제출할 때 편집기가 채택한 버전 또는 전송한 내용과 일치하는 사본만 정리한다. */
export async function deleteSubmittedAssignmentDraft(
  db: DrizzleDb, ownerId: string, draftKey: string, data: FormData,
): Promise<void> {
  const version = Number(data.get("draftVersion"));
  const mediaUrl = String(data.get("mediaUrl") ?? "");
  try {
    // 과제가 지워진 분석은 자유 제출 key를 쓰므로 key가 아니라 보낸 값으로 모양을 가린다.
    const analysis = data.get("analysis");
    const payload = typeof analysis === "string"
      ? { mediaUrl, analysis: JSON.parse(analysis) as unknown }
      : {
          // form 전송은 줄바꿈을 CRLF로 바꾸고 초안은 LF로 저장한다.
          mediaUrl, text: String(data.get("text") ?? "").replaceAll("\r\n", "\n"),
          ...(draftKey === "free-submission:new" ? { operationId: data.get("operationId") } : {}),
        };
    await db.delete(assignmentDrafts).where(and(
      eq(assignmentDrafts.ownerId, ownerId),
      eq(assignmentDrafts.draftKey, draftKey),
      or(
        Number.isSafeInteger(version) && version > 0 ? eq(assignmentDrafts.version, version) : undefined,
        eq(assignmentDrafts.payloadJson, JSON.stringify(payload)),
      ),
    ));
  } catch (error) {
    // 제출 자체는 이미 확정됐다. 초안 정리만 실패했음을 남기되 입력값은 기록하지 않는다.
    console.warn("제출한 계정 초안 정리 실패", error instanceof Error ? error.name : "unknown");
  }
}

/** 자유 제출 자체를 지운 경우에는 그 제출의 수정 초안도 지운다. */
export async function deleteAssignmentDraftByKey(db: DrizzleDb, ownerId: string, draftKey: string): Promise<void> {
  try {
    await db.delete(assignmentDrafts).where(and(eq(assignmentDrafts.ownerId, ownerId), eq(assignmentDrafts.draftKey, draftKey)));
  } catch (error) {
    console.warn("삭제한 자유 제출의 초안 정리 실패", error instanceof Error ? error.name : "unknown");
  }
}

/** 학생 본인의 과제별 마지막 사본 시각(과제 목록의 "작성 중"). 본인 owner_id로만 좁힌다. */
export async function loadTaskDraftTimes(db: DrizzleDb, ownerId: string): Promise<Map<string, Date>> {
  const rows = await db
    .select({ taskId: assignmentDrafts.taskId, updatedAt: max(assignmentDrafts.updatedAt) })
    .from(assignmentDrafts)
    .where(and(eq(assignmentDrafts.ownerId, ownerId), isNotNull(assignmentDrafts.taskId)))
    .groupBy(assignmentDrafts.taskId);
  const times = new Map<string, Date>();
  for (const row of rows) {
    if (row.taskId && row.updatedAt) times.set(row.taskId, row.updatedAt);
  }
  return times;
}
