/**
 * "+ 만들기"의 자유 제출(캔버스 Simplify1216 ⑤): 과제 보기를 열면서 자유 제출 칸에 초점을 두라는 한 번짜리 요청.
 * 주소 값으로 넘기면 포탈의 주소 정리와 Next 라우터의 주소 동기화가 서로 덮어써서, 같은 앱 안의 모듈 상태와 이벤트로 넘긴다.
 * 요청은 칸에 초점을 둔 쪽이 지우고, 쓰이지 않으면 잠시 뒤(이동이 실패한 경우) 저절로 버려진다.
 */
const FREE_SUBMISSION_FOCUS_EVENT = "portal:free-submission-focus";
const REQUEST_TTL_MS = 10_000;

let requestedAt: number | null = null;

export function requestFreeSubmissionFocus(): void {
  requestedAt = Date.now();
  window.dispatchEvent(new window.Event(FREE_SUBMISSION_FOCUS_EVENT));
}

/** 아직 쓰이지 않은(그리고 오래되지 않은) 요청이 있는지. */
export function hasFreeSubmissionFocusRequest(): boolean {
  if (requestedAt === null) return false;
  if (Date.now() - requestedAt < REQUEST_TTL_MS) return true;
  requestedAt = null;
  return false;
}

/** 칸에 실제로 초점을 둔 뒤 부른다. 개발 모드의 effect 두 번 실행처럼 첫 시도가 취소돼도 요청이 남아 있게 쓰는 쪽이 지운다. */
export function clearFreeSubmissionFocusRequest(): void {
  requestedAt = null;
}

/** 지금 남은 요청이 있으면 바로, 이후 요청은 올 때마다 `listener`를 부른다. 구독 해제 함수를 돌려준다. */
export function onFreeSubmissionFocusRequest(listener: () => void): () => void {
  const check = () => {
    if (hasFreeSubmissionFocusRequest()) listener();
  };
  check();
  window.addEventListener(FREE_SUBMISSION_FOCUS_EVENT, check);
  return () => window.removeEventListener(FREE_SUBMISSION_FOCUS_EVENT, check);
}
