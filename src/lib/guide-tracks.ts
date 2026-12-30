/**
 * CDJ 연습 도구에서 트는 Stann Lumo의 곡. 음원은 공개 저장소에 두지 않고 R2 `guide-tracks/<slug>.m4a`에 있다.
 * 박과 브레이크(킥이 빠지는 구간, 박 단위)는 음원을 분석한 값이고, 파형은 `public/guide-tracks/<slug>.wave`다.
 */
export type GuideTrack = {
  slug: string;
  title: string;
  bpm: number;
  beats: number;
  breaks: readonly (readonly [number, number])[];
};

export const GUIDE_TRACKS: readonly GuideTrack[] = [
  { slug: "shadow-of-solitude", title: "Shadow of Solitude", bpm: 138, beats: 775, breaks: [[96, 128], [224, 256], [352, 384], [480, 512], [608, 640]] },
  { slug: "astral-prologue", title: "Astral Prologue", bpm: 136, beats: 836, breaks: [[224, 256], [448, 512], [672, 704]] },
  { slug: "eclipse-horizon", title: "Eclipse Horizon", bpm: 137, beats: 756, breaks: [[384, 512]] },
  { slug: "ethereal-drift", title: "Ethereal Drift", bpm: 138, beats: 837, breaks: [[240, 256], [448, 512]] },
  { slug: "frame-dragging", title: "Frame Dragging", bpm: 138, beats: 875, breaks: [[512, 576]] },
  { slug: "internal-frame", title: "Internal Frame", bpm: 140, beats: 904, breaks: [[384, 512], [752, 768]] },
];

export const guideTrackObjectKey = (slug: string) => `guide-tracks/${slug}.m4a`;
