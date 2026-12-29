/**
 * 관리자 목록의 지난 줄 "더 보기"(전체 과제·디깅·메모). 보이는 줄 수를 주소 `?past=`에 둬
 * 자동 새로고침·뒤로 가기·작업 탭 복원·returnTo 왕복 뒤에도 펼친 만큼 남는다.
 */
export const PAST_ROWS_STEP = 30;
export const PAST_ROWS_MAX = 600;

/** 주소 값을 30 단위의 줄 수로 읽는다. 정수가 아니거나 30보다 작으면 기본 30, 상한 600. */
export function parsePastRows(value: string | null | undefined): number {
  if (!value || !/^\d{1,6}$/u.test(value)) return PAST_ROWS_STEP;
  const steps = Math.max(1, Math.ceil(Number(value) / PAST_ROWS_STEP));
  return Math.min(PAST_ROWS_MAX, steps * PAST_ROWS_STEP);
}

/** 주소에 남길 값. 기본 줄 수면 남기지 않는다. */
export function pastRowsParam(rows: number): string | null {
  return rows > PAST_ROWS_STEP ? String(rows) : null;
}

/** 학생 필터와 지난 줄 수만 갖는 관리자 목록 주소. */
export function adminListHref(path: string, studentId: string | null, rows = PAST_ROWS_STEP): string {
  const params = new URLSearchParams();
  if (studentId) params.set("student", studentId);
  const past = pastRowsParam(rows);
  if (past) params.set("past", past);
  return params.size > 0 ? `${path}?${params}` : path;
}
