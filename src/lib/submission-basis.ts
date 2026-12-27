/**
 * 화면이 연 제출·과제의 기준값. 저장할 때 함께 보내 서버의 지금 값과 다르면 받지 않는다(다른 기기의 수정이나 출제 변경을 모르고 덮지 않게).
 * 제출에는 version 열이 없고 시각은 초 단위라 같은 초의 수정을 놓치므로, 저장된 링크·글·분석 내용의 hash를 비교한다.
 */
import { sha256 } from "@noble/hashes/sha256";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils";
import type { AssignmentSubmissionFormatValue } from "@/lib/assignment-recurrence";

export type SubmissionContent = { mediaUrl: string | null; textHtml: string | null; analysisJson: string | null };

/** 학생 수정·관리자 피드백 form이 싣는 제출 기준값. */
export const SUBMISSION_BASIS_FIELD = "submissionBasis";
/** 학생 제출 form이 싣는 과제 기준값(version·제출 형식). */
export const TASK_BASIS_FIELD = "taskBasis";

/** DB에 저장된 값 그대로 넣는다(정화·평문으로 바꾼 글을 넣으면 달라진다). */
export function submissionBasis({ mediaUrl, textHtml, analysisJson }: SubmissionContent): string {
  return bytesToHex(sha256(utf8ToBytes(JSON.stringify([mediaUrl, textHtml, analysisJson]))));
}

export function taskBasis(task: { version: number; submissionFormat: AssignmentSubmissionFormatValue }): string {
  return `${task.version}:${task.submissionFormat}`;
}

/** 보낸 기준값이 지금 값과 다른지. 기준값을 보내지 않는 요청(배포 전에 열어 둔 화면)은 다르다고 보지 않는다. */
export function isStaleBasis(sent: unknown, current: string): boolean {
  return typeof sent === "string" && sent !== "" && sent !== current;
}

export const SUBMISSION_EDIT_CONFLICT_ERROR =
  "다른 곳에서 이 제출을 먼저 고쳤습니다. 쓴 내용은 이 화면에 남아 있습니다. 필요한 글을 복사해 두고, 화면을 새로 고쳐 바뀐 제출을 확인한 뒤 다시 고쳐 주세요.";
