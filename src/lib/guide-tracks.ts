/**
 * 가이드 연습 도구에서 트는 Stann Lumo의 곡. 음원은 공개 저장소에 두지 않고 R2 `guide-tracks/<slug>.m4a`에 있다.
 * 박과 브레이크(킥이 빠지는 구간, 박 단위)는 음원을 분석한 값이고, 파형은 `public/guide-tracks/<slug>.wave`다.
 *
 * 0부터 센 박, 끝 박은 제외한다. 변화가 뚜렷한 구간만 골라 첫 박을 문제로 낸다.
 */
export type PhraseSection = {
  start: number;
  end: number;
  kind: "인트로" | "메인" | "브레이크" | "아웃트로";
  change: "킥이 빠집니다" | "킥이 돌아옵니다" | "고음이 들어옵니다" | "고음이 빠집니다";
};

export type GuideTrack = {
  sections: readonly PhraseSection[];
  slug: string;
  title: string;
  bpm: number;
  beats: number;
  breaks: readonly (readonly [number, number])[];
};

export const GUIDE_TRACKS: readonly GuideTrack[] = [
  {
    slug: "shadow-of-solitude", title: "Shadow of Solitude", bpm: 138, beats: 775, breaks: [[96, 128], [224, 256], [352, 384], [480, 512], [608, 640]],
    sections: [
      { start: 64, end: 96, kind: "인트로", change: "고음이 들어옵니다" },
      { start: 96, end: 128, kind: "브레이크", change: "킥이 빠집니다" },
      { start: 128, end: 224, kind: "메인", change: "킥이 돌아옵니다" },
      { start: 736, end: 768, kind: "아웃트로", change: "고음이 빠집니다" },
    ],
  },
  {
    slug: "astral-prologue", title: "Astral Prologue", bpm: 136, beats: 836, breaks: [[224, 256], [448, 512], [672, 704]],
    sections: [
      { start: 224, end: 256, kind: "브레이크", change: "킥이 빠집니다" },
      { start: 256, end: 448, kind: "메인", change: "킥이 돌아옵니다" },
      { start: 448, end: 512, kind: "브레이크", change: "킥이 빠집니다" },
      { start: 512, end: 672, kind: "메인", change: "킥이 돌아옵니다" },
    ],
  },
  {
    slug: "eclipse-horizon", title: "Eclipse Horizon", bpm: 137, beats: 756, breaks: [[384, 512]],
    sections: [
      { start: 64, end: 128, kind: "인트로", change: "고음이 들어옵니다" },
      { start: 384, end: 512, kind: "브레이크", change: "킥이 빠집니다" },
      { start: 512, end: 704, kind: "메인", change: "킥이 돌아옵니다" },
      { start: 704, end: 736, kind: "아웃트로", change: "킥이 빠집니다" },
    ],
  },
  {
    slug: "ethereal-drift", title: "Ethereal Drift", bpm: 138, beats: 837, breaks: [[240, 256], [448, 512]],
    sections: [
      { start: 128, end: 240, kind: "메인", change: "고음이 들어옵니다" },
      { start: 448, end: 512, kind: "브레이크", change: "킥이 빠집니다" },
      { start: 512, end: 704, kind: "메인", change: "킥이 돌아옵니다" },
      { start: 704, end: 832, kind: "아웃트로", change: "고음이 빠집니다" },
    ],
  },
  {
    slug: "frame-dragging", title: "Frame Dragging", bpm: 138, beats: 875, breaks: [[512, 576]],
    sections: [
      { start: 192, end: 240, kind: "메인", change: "고음이 들어옵니다" },
      { start: 512, end: 576, kind: "브레이크", change: "킥이 빠집니다" },
      { start: 576, end: 688, kind: "메인", change: "킥이 돌아옵니다" },
      { start: 832, end: 864, kind: "아웃트로", change: "킥이 빠집니다" },
    ],
  },
  {
    slug: "internal-frame", title: "Internal Frame", bpm: 140, beats: 904, breaks: [[384, 512], [752, 768]],
    sections: [
      { start: 64, end: 128, kind: "인트로", change: "고음이 들어옵니다" },
      { start: 384, end: 512, kind: "브레이크", change: "킥이 빠집니다" },
      { start: 512, end: 752, kind: "메인", change: "킥이 돌아옵니다" },
    ],
  },
];

export const guideTrackObjectKey = (slug: string) => `guide-tracks/${slug}.m4a`;
