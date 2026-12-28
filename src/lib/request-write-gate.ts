/**
 * 요청 범위의 읽기 전용 판정. "학생 시선으로 보기" 요청에서 나가는 쓰기(DB·R2·메일·푸시·원격 캘린더·공동 편집 room)를
 * 마지막 단계에서 거절한다. 상태를 어디에도 저장하지 않고 실행하는 순간 그 요청의 header(Next 요청 AsyncLocalStorage)에서
 * 다시 읽으므로, 같은 isolate에서 함께 처리되는 다른 요청으로 새지 않는다.
 */
import { headers } from "next/headers";
import { readStudentViewSignal, STUDENT_VIEW_ERROR_DIGEST, STUDENT_VIEW_WRITE_MESSAGE } from "@/lib/student-view";

export class StudentViewReadOnlyError extends Error {
  /** production은 action이 던진 문구를 지운다. digest는 그대로 전해져 보기 탭이 이유를 알린다. */
  readonly digest = STUDENT_VIEW_ERROR_DIGEST;
  constructor() {
    super(STUDENT_VIEW_WRITE_MESSAGE);
    this.name = "StudentViewReadOnlyError";
  }
}

/** 요청 밖(예약 실행·테스트·스크립트)에서만 null이다. 그 밖의 Next 오류는 삼키지 않는다. */
export async function readRequestHeaders(): Promise<Awaited<ReturnType<typeof headers>> | null> {
  try {
    return await headers();
  } catch (error) {
    if (error instanceof Error && error.message.includes("outside a request scope")) return null;
    throw error;
  }
}

type RequestHeaders = NonNullable<Awaited<ReturnType<typeof readRequestHeaders>>>;

/** 요청(그 요청의 header 객체)마다 끝난 판정. 로컬 개발 DB(동기)만 읽는다. */
const settledReadOnly = new WeakMap<object, boolean>();

export function rememberReadOnlyVerdict(requestHeaders: RequestHeaders, readOnly: boolean): void {
  settledReadOnly.set(requestHeaders, readOnly);
}

/** 로컬 개발 DB용. 표시가 있는데 판정이 끝나지 않았으면 거절한다. */
export function assertWritableRequestSync(requestHeaders: RequestHeaders): void {
  if (readStudentViewSignal(requestHeaders).kind === "none") return;
  if (settledReadOnly.get(requestHeaders) !== false) throw new StudentViewReadOnlyError();
}

/** 표시가 없는 보통 요청은 header만 보고 끝난다. 표시가 있으면 auth-guard의 판정을 따른다(관리자가 아니면 무시). */
export async function isReadOnlyRequest(): Promise<boolean> {
  const requestHeaders = await readRequestHeaders();
  if (!requestHeaders || readStudentViewSignal(requestHeaders).kind === "none") return false;
  const { resolveStudentView } = await import("@/lib/auth-guard");
  return (await resolveStudentView()).kind !== "none";
}

export async function assertWritableRequest(): Promise<void> {
  if (await isReadOnlyRequest()) throw new StudentViewReadOnlyError();
}
