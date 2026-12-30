import type { CSSProperties } from "react";

export const models = ["CDJ-3000", "CDJ-2000NXS2", "XDJ-1000MK2"] as const;
export type Model = (typeof models)[number];
export type Panel = "loop" | "jump" | "perform" | "shift" | null;

// 실물 사진과 2-2 번호 그림의 상대 위치. 1000 × 1200 좌표이며 터치용 배치는 CSS에서 줄별로 재배열한다.
type Box = readonly [x: number, y: number, width: number, height: number];
type Layout = {
  screen: Box; jog: Box; vinyl: Box; tempo: Box; mt: Box; reset?: Box;
  in: Box; out: Box; exit: Box; four?: Box; eight?: Box; cutter?: Box;
  jumps?: Box; tracks: Box; search: Box; cue: Box; play: Box;
  pads?: Box; bank?: Box;
  time: Box; quantize: Box; range: Box; brake: Box; release?: Box; direction: Box;
  zoom: Box; slip?: Box; memory?: Box; erase?: Box;
  loops: readonly number[]; steps: readonly number[];
};

export const layout: Record<Model, Layout> = {
  "CDJ-3000": {
    time: [14, 182, 115, 66], quantize: [14, 322, 115, 62], slip: [14, 257, 115, 60],
    range: [867, 604, 114, 62], brake: [865, 386, 116, 88], direction: [20, 739, 148, 64],
    zoom: [865, 128, 116, 126], memory: [570, 484, 276, 60], erase: [14, 409, 115, 62],
    screen: [146, 16, 708, 380], jog: [190, 548, 636, 636],
    pads: [146, 410, 708, 60], in: [20, 500, 68, 68], out: [100, 500, 68, 68], exit: [180, 502, 64, 64],
    four: [20, 580, 68, 58], eight: [100, 580, 68, 58], jumps: [20, 669, 148, 58],
    tracks: [20, 834, 148, 58], search: [20, 920, 148, 58], cue: [48, 990, 90, 90], play: [48, 1094, 90, 90],
    vinyl: [862, 492, 124, 58], mt: [867, 678, 114, 60], tempo: [880, 758, 88, 418], reset: [811, 1020, 65, 65],
    loops: [1/4, 1/2, 1, 2, 4, 8, 16, 32, 64], steps: [1/2, 1, 2, 4, 8, 16, 32, 64],
  },
  "CDJ-2000NXS2": {
    time: [20, 114, 153, 64], quantize: [20, 193, 153, 62], slip: [133, 584, 78, 60],
    range: [863, 604, 114, 62], brake: [862, 297, 120, 90], release: [862, 398, 120, 90], direction: [12, 731, 138, 66],
    zoom: [850, 84, 126, 126], memory: [538, 419, 286, 62], erase: [22, 635, 92, 68],
    screen: [202, 18, 620, 380], jog: [158, 522, 660, 660],
    pads: [22, 280, 92, 276], bank: [22, 564, 92, 60],
    in: [146, 418, 68, 68], out: [225, 418, 68, 68], exit: [304, 420, 64, 64], cutter: [146, 500, 84, 62],
    tracks: [12, 834, 138, 58], search: [12, 920, 138, 58], cue: [30, 990, 94, 94], play: [30, 1094, 94, 94],
    vinyl: [855, 500, 126, 58], mt: [863, 678, 114, 60], tempo: [880, 758, 88, 418], reset: [811, 1020, 65, 65],
    loops: [1/16, 1/8, 1/4, 1/3, 1/2, 3/4, 1, 2, 4, 8, 16, 32], steps: [1, 2, 4, 8, 16],
  },
  "XDJ-1000MK2": {
    time: [20, 212, 144, 66], quantize: [20, 300, 144, 64],
    range: [866, 585, 116, 62], brake: [866, 398, 116, 90], direction: [15, 607, 120, 72], zoom: [851, 104, 124, 128],
    screen: [195, 18, 620, 380], jog: [154, 478, 684, 684],
    in: [30, 421, 76, 68], out: [117, 421, 68, 68], exit: [196, 423, 64, 64],
    tracks: [12, 791, 132, 60], search: [12, 876, 132, 60], cue: [30, 966, 94, 94], play: [30, 1074, 94, 94],
    vinyl: [866, 500, 116, 58], mt: [866, 660, 116, 60], tempo: [877, 738, 88, 432],
    loops: [1/2, 1, 2, 4, 8, 16], steps: [1, 2, 4],
  },
};

export function place([x, y, w, h]: Box, lamp?: string): CSSProperties {
  return { "--x": x, "--y": y, "--w": w, "--h": h, "--lamp": lamp } as CSSProperties;
}

export const beatLabel = (n: number) => n >= 1 ? String(n) : n === 0.75 ? "3/4" : "1/" + Math.round(1 / n);
