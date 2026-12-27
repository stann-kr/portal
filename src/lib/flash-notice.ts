/**
 * 앱 안 이동 한 번에만 보여 줄 안내(예: 수강 종료 뒤 학생 목록 위 "○○의 수강을 종료했습니다.").
 * 브라우저 메모리에만 두므로 새로고침하면 사라진다. 이동이 확정되면 넣고, 받는 화면이 활성 상태일 때 한 번만 전달한다.
 */
const notices = new Map<string, string>();
const receivers = new Map<string, (message: string) => void>();

export const STUDENT_LIST_NOTICE_KEY = "admin-students";

export function setFlashNotice(key: string, message: string): void {
  const receive = receivers.get(key);
  if (receive) receive(message);
  else notices.set(key, message);
}

/** 이동과 서버 응답 중 어느 쪽이 먼저 끝나도, 현재 탭에만 전달한다. */
export function receiveFlashNotice(key: string, receive: (message: string) => void): () => void {
  receivers.set(key, receive);
  const waiting = peekFlashNotice(key);
  if (waiting !== null) {
    clearFlashNotice(key);
    receive(waiting);
  }
  return () => {
    if (receivers.get(key) === receive) receivers.delete(key);
  };
}

export function peekFlashNotice(key: string): string | null {
  return notices.get(key) ?? null;
}

export function clearFlashNotice(key: string): void {
  notices.delete(key);
}
