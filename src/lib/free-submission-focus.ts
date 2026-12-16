/**
 * "+ 만들기"의 자유 제출(캔버스 Simplify1216 ⑤): 과제 보기를 열면서 자유 제출 칸에 초점을 두라는 한 번짜리 요청.
 * 주소 값으로 넘기면 포탈의 주소 정리와 Next 라우터의 주소 동기화가 서로 덮어써서, 같은 앱 안의 모듈 상태와 이벤트로 넘긴다.
 * 요청은 한 번만 쓰이고 잠시 뒤(이동이 실패한 경우) 저절로 버려진다.
 */
const FREE_SUBMISSION_FOCUS_EVENT = "portal:free-submission-focus";
const REQUEST_TTL_MS = 10_000;

let requestedAt: number | null = null;

export function requestFreeSubmissionFocus(): void {
  requestedAt = Date.now();
  window.dispatchEvent(new window.Event(FREE_SUBMISSION_FOCUS_EVENT));
}

/** 지금 남은 요청이 있으면 바로, 이후 요청은 올 때마다 `listener`를 한 번 부른다. 구독 해제 함수를 돌려준다. */
export function onFreeSubmissionFocusRequest(listener: () => void): () => void {
  const consume = () => {
    if (requestedAt === null) return;
    const fresh = Date.now() - requestedAt < REQUEST_TTL_MS;
    requestedAt = null;
    if (fresh) listener();
  };
  consume();
  window.addEventListener(FREE_SUBMISSION_FOCUS_EVENT, consume);
  return () => window.removeEventListener(FREE_SUBMISSION_FOCUS_EVENT, consume);
}
