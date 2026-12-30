import type { GuideTrack } from "@/lib/guide-tracks";
import { atCue, hotCues, trackOf, type Deck } from "./deck";

/** 박마다 16칸, 칸마다 저음·중음·고음 크기 1바이트씩. */
const DETAIL = 16;
const BANDS = [["#1f5fe0", 1], ["#e08a2a", 0.72], ["#fff3dc", 0.42]] as const;
const RED = "#e5231b", ORANGE = "#f47b20";
export const HOT_COLORS = ["#ff4a55", "#1fb6ff", "#3cff1f", "#a06bff", "#1fff4b", "#ff8a3d", "#6f7dff", "#ffe61f"];

const cache = new Map<string, Promise<Uint8Array>>();
export function loadWave(track: GuideTrack): Promise<Uint8Array> {
  let wave = cache.get(track.slug);
  if (!wave) {
    wave = fetch(`/guide-tracks/${track.slug}.wave`).then(async (response) => {
      if (!response.ok) throw new Error(`wave ${response.status}`);
      return new Uint8Array(await response.arrayBuffer());
    });
    cache.set(track.slug, wave);
    wave.catch(() => cache.delete(track.slug));
  }
  return wave;
}

/** 캔버스를 화면 밀도에 맞추고 CSS 픽셀 좌표로 그리게 한다. */
function prepare(canvas: HTMLCanvasElement) {
  const ratio = Math.min(3, window.devicePixelRatio || 1);
  const width = canvas.clientWidth, height = canvas.clientHeight;
  const w = Math.round(width * ratio), h = Math.round(height * ratio);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const c = canvas.getContext("2d");
  c?.setTransform(ratio, 0, 0, ratio, 0, 0);
  c?.clearRect(0, 0, width, height);
  return c && width ? { c, width, height } : null;
}

function triangle(c: CanvasRenderingContext2D, x: number, y: number, size: number, color: string) {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(x + size * 0.62, y + size);
  c.lineTo(x - size * 0.62, y + size);
  c.fill();
}

function pad(c: CanvasRenderingContext2D, x: number, y: number, index: number, size: number) {
  c.fillStyle = HOT_COLORS[index]!;
  c.fillRect(x - size / 2, y, size, size);
  c.fillStyle = "#000";
  c.font = `700 ${size - 2}px sans-serif`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText("ABCDEFGH"[index]!, x, y + size / 2 + 0.5);
}

/** 세 대역을 겹쳐 그린다. cell은 그릴 칸 번호를 파형의 칸으로 바꾼다. */
function drawBands(c: CanvasRenderingContext2D, wave: Uint8Array, first: number, last: number,
  x: (cell: number) => number, middle: number, reach: number, cell = (i: number) => i) {
  for (const [band, [color, scale]] of BANDS.entries()) {
    const level = (i: number) => Math.max(0.6, wave[cell(i) * 3 + band]! / 255 * scale * reach);
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(x(first), middle);
    for (let i = first; i <= last; i += 1) c.lineTo(x(i), middle - level(i));
    for (let i = last; i >= first; i -= 1) c.lineTo(x(i), middle + level(i));
    c.fill();
  }
}

/** 비트매칭의 한 줄: 되풀이하는 구간을 이어 그리고, 위아래 줄의 박 눈금을 맞대어 본다. */
export function drawStrip(canvas: HTMLCanvasElement, wave: Uint8Array | null, position: number, cellOf: (beat: number) => number, ticks: "top" | "bottom") {
  const view = prepare(canvas);
  if (!view) return;
  const { c, width, height } = view;
  const beat = width < 480 ? 44 : 64, center = width / 2;
  const x = (at: number) => center + (at - position) * beat;
  const from = Math.floor(position - center / beat), to = Math.ceil(position + center / beat);
  if (wave) drawBands(c, wave, from * DETAIL, to * DETAIL, (i) => x(i / DETAIL), height / 2, height / 2 - 6,
    (i) => Math.min(wave.length / 3 - 1, Math.floor(cellOf(i / DETAIL) * DETAIL)));
  for (let i = from; i <= to; i += 1) {
    c.fillStyle = i % 4 ? "#fff" : RED;
    c.fillRect(x(i) - 1, ticks === "top" ? 0 : height - 9, 2, 9);
  }
  c.fillStyle = "#fff";
  c.fillRect(center - 1, 0, 2, height);
}

/** 지금 자리가 가운데 오는 확대 파형. */
export function drawZoom(canvas: HTMLCanvasElement, wave: Uint8Array | null, s: Deck) {
  const view = prepare(canvas);
  if (!view) return;
  const { c, width, height } = view;
  const beat = (width < 480 ? 30 : 42) * s.zoom;
  const center = width / 2, top = 15, middle = top + (height - top - 14) / 2, reach = middle - top - (height > 110 ? 8 : 0);
  const x = (at: number) => center + (at - s.position) * beat;
  const beats = trackOf(s).beats;
  const from = Math.max(0, Math.floor(s.position - center / beat)), to = Math.min(beats, Math.ceil(s.position + center / beat));
  if (s.loop) {
    c.fillStyle = "rgba(244,123,32,.26)";
    c.fillRect(x(s.loop.start), top, (s.loop.end - s.loop.start) * beat, height - top - 14);
  }
  if (wave) drawBands(c, wave, from * DETAIL, Math.min(to * DETAIL, wave.length / 3 - 1), (i) => x(i / DETAIL), middle, reach);
  for (let i = from; i <= to; i += 1) {
    c.fillStyle = i % 4 ? "#fff" : RED;
    const w = i % 4 ? 1.5 : 2;
    c.fillRect(x(i) - w / 2, top, w, 7);
    c.fillRect(x(i) - w / 2, height - 21, w, 7);
  }
  triangle(c, x(s.cue), height - 12, 11, ORANGE);
  for (const [index, at] of Object.entries(hotCues(s))) pad(c, x(at.start), 0, Number(index), 13);
  // CDJ-3000: 멈춰 있고 큐에서 벗어나 있으면 위치 바가 빨갛다.
  c.fillStyle = s.model === "CDJ-3000" && !s.playing && !atCue(s) ? "#ff2a20" : "#fff";
  c.fillRect(center - 1.5, top - 3, 3, height - top - 8);
}

/** 곡 전체 파형. 지나온 곳은 어둡게 둔다. */
export function drawOverview(canvas: HTMLCanvasElement, wave: Uint8Array | null, s: Deck) {
  const view = prepare(canvas);
  if (!view) return;
  const { c, width, height } = view;
  const beats = trackOf(s).beats, x = (at: number) => at / beats * width;
  const base = height - 5, reach = base - 12, step = 3, now = x(s.position);
  if (wave) {
    const cells = wave.length / 3;
    // 저음은 거의 일정하므로 중음·고음을 섞어 곡의 구간 차이가 보이게 한다.
    const mean = (first: number, last: number) => {
      let sum = 0;
      for (let i = first; i < last; i += 1) sum += wave[i * 3]! * 0.42 + wave[i * 3 + 1]! * 0.38 + wave[i * 3 + 2]! * 0.2;
      return sum / (last - first) / 255;
    };
    const columns = Array.from({ length: Math.ceil(width / step) }, (_, i) => {
      const first = Math.min(cells - 1, Math.floor(i * step / width * cells));
      return mean(first, Math.max(first + 1, Math.min(cells, Math.floor((i + 1) * step / width * cells))));
    });
    const peak = Math.max(...columns);
    for (const [i, value] of columns.entries()) {
      const left = i * step, level = Math.max(1, (value / peak) ** 1.4 * reach);
      for (const [color, share] of [["#f6ebda", 1], ["#e08a2a", 0.86], ["#1f5fe0", 0.7]] as const) {
        c.fillStyle = color;
        c.fillRect(left, base - level * share, step - 0.7, level * share);
      }
    }
  }
  c.fillStyle = "rgba(0,0,0,.55)";
  c.fillRect(0, 12, now, base - 12);
  c.fillStyle = "#e9eaec";
  c.fillRect(now, base + 1, width - now, 3);
  c.fillStyle = "#6b6e74";
  c.fillRect(0, base + 1, now, 3);
  if (s.loop) { c.fillStyle = ORANGE; c.fillRect(x(s.loop.start), base + 1, Math.max(2, x(s.loop.end) - x(s.loop.start)), 3); }
  triangle(c, x(s.cue), 2, 9, ORANGE);
  for (const [index, at] of Object.entries(hotCues(s))) pad(c, Math.max(6, Math.min(width - 6, x(at.start))), 0, Number(index), 11);
  for (const point of s.memories[s.track] ?? []) triangle(c, x(point.start), 1, 7, "#fff");
  if (s.background) {
    c.fillStyle = "#fff";
    c.fillRect(x(s.background.position) - 1, 8, 2, height - 8);
  }
  c.fillStyle = s.background ? ORANGE : RED;
  c.fillRect(now - 1.5, 8, 3, height - 8);
}
