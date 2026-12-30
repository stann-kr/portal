import { GUIDE_TRACKS } from "@/lib/guide-tracks";
import { initial, PADS, trackOf, type Deck } from "./deck";
import { models } from "./models";

const keyOf = (key: string) => "guide-cdj:v1:" + key;

export function saveDeck(key: string | undefined, deck: Deck, follow: boolean) {
  if (!key) return;
  const tracks = Object.fromEntries(GUIDE_TRACKS.flatMap(({ slug }, i) => {
    const hot = deck.hot[i], memory = deck.memories[i];
    return memory?.length || (hot && Object.keys(hot).length) ? [[slug, { hot, memory }]] : [];
  }));
  try {
    localStorage.setItem(keyOf(key), JSON.stringify({ model: deck.model, track: trackOf(deck).slug, follow, tracks }));
    return true;
  } catch {
    return false;
  }
}

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

// 저장한 큐와 루프만 복사한다. 덱의 재생 상태나 위치를 덮어쓰지 않는다.
function point(value: unknown, beats: number) {
  if (!object(value)) return;
  const { start, end } = value;
  if (typeof start !== "number" || !Number.isFinite(start) || start < 0 || start >= beats) return;
  if (end === undefined) return { start };
  if (typeof end === "number" && end > start && end <= beats) return { start, end };
}

export function restoreDeck(key?: string) {
  const deck: Deck = { ...initial, hot: {}, memories: {} };
  const result = { deck, follow: true };
  if (!key) return result;
  try {
    const data: unknown = JSON.parse(localStorage.getItem(keyOf(key)) ?? "null");
    if (!object(data)) return result;
    result.follow = data.follow !== false;
    deck.model = models.find(model => model === data.model) ?? initial.model;
    deck.track = Math.max(0, GUIDE_TRACKS.findIndex(track => track.slug === data.track));
    const tracks = data.tracks;
    if (!object(tracks)) return result;
    GUIDE_TRACKS.forEach(({ slug, beats }, i) => {
      const saved = tracks[slug];
      if (!object(saved)) return;
      if (object(saved.hot)) {
        for (let pad = 0; pad < PADS.length; pad++) {
          const entry = point(saved.hot[pad], beats);
          if (entry) (deck.hot[i] ??= {})[pad] = entry;
        }
      }
      if (Array.isArray(saved.memory)) {
        deck.memories[i] = saved.memory.slice(0, 10).flatMap(value => point(value, beats) ?? []).sort((a, b) => a.start - b.start);
      }
    });
  } catch {
    // 저장소가 막혀 있거나 이전 값이 깨져 있어도 연습할 수 있다.
    return { deck: initial, follow: true };
  }
  return result;
}
