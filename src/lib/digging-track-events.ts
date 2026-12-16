/**
 * 화면 밖("+ 만들기")에서 추가한 디깅 트랙을 열려 있는 디깅 보드에 알린다. 보드는 트랙을 자기 상태로 들고 있어
 * 서버 새로고침만으로는 새 트랙이 보이지 않는다. 같은 탭 안 이벤트이고 서버 데이터는 바꾸지 않는다.
 */
export const DIGGING_TRACK_CREATED_EVENT = "portal:digging-track-created";

export type CreatedDiggingTrack = {
  id: string;
  linkUrl: string | null;
  values: Record<string, unknown>;
  createdAt: Date;
};

export function announceDiggingTrackCreated(track: CreatedDiggingTrack): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<CreatedDiggingTrack>(DIGGING_TRACK_CREATED_EVENT, { detail: track }));
}

/** 알림을 받는다. 반환한 함수로 그만 받는다. */
export function onDiggingTrackCreated(listener: (track: CreatedDiggingTrack) => void): () => void {
  const handle = (event: Event) => {
    const detail = (event as CustomEvent<CreatedDiggingTrack>).detail;
    if (detail && typeof detail.id === "string") listener(detail);
  };
  window.addEventListener(DIGGING_TRACK_CREATED_EVENT, handle);
  return () => window.removeEventListener(DIGGING_TRACK_CREATED_EVENT, handle);
}
