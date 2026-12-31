import { useEffect, useRef, useState, type RefObject } from "react";
import type { GuideAudio } from "../audio";
import { TrackPlayer, type PlayerState } from "../cdj/track-player";
import { useTransport } from "../cdj/useTransport";
import { grooveOf, inGroove, type Pair } from "./match";
import type { Round } from "./practice";

/** 출력 시각과 현재 렌더링 시각의 차이. 아직 출력이 시작되지 않은 기기는 보고된 지연을 쓴다. */
function latency(context: AudioContext) {
  const stamp = context.getOutputTimestamp?.();
  const heard = stamp?.performanceTime && stamp.contextTime
    ? stamp.contextTime + (performance.now() - stamp.performanceTime) / 1000 : null;
  const delay = heard !== null ? context.currentTime - heard : (context.baseLatency || 0) + (context.outputLatency || 0);
  return Math.max(0, Math.min(0.5, delay));
}

type Decks = [TrackPlayer, TrackPlayer];
type Client = {
  update: (round: Round, seconds: number, delay: number) => void;
  interrupt: (stageClosed?: boolean) => void;
};
export function useDecks(root: RefObject<HTMLDivElement | null>, pair: Pair, round: RefObject<Round | null>,
  balance: number, split: boolean, client: Client) {
  const decks = useRef<Decks | null>(null);
  const clock = useRef({ audio: null as GuideAudio | null, time: 0, paid: 0, delay: 0 });
  const [seen, setSeen] = useState(false);
  const [loads, setLoads] = useState<[PlayerState, PlayerState]>(["loading", "loading"]);

  useEffect(() => {
    const own: Decks = [
      new TrackPlayer(next => setLoads(([, b]) => [next, b])),
      new TrackPlayer(next => setLoads(([a]) => [a, next])),
    ];
    decks.current = own;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      setSeen(true);
    });
    if (root.current) observer.observe(root.current);
    return () => { observer.disconnect(); own.forEach(deck => deck.dispose()); };
  }, [root]);
  useEffect(() => {
    if (seen) pair.forEach((track, i) => decks.current?.[i]?.load(track, grooveOf(track)));
  }, [seen, pair]);

  function sync(r: Round) {
    const { audio, time } = clock.current;
    if (!audio) return;
    const s = r.match;
    decks.current?.forEach((deck, i) => {
      const track = r.pair[i]!;
      deck.sync(audio, {
        on: r.ready && (!i || s.mode !== "cue"), follow: false, loop: grooveOf(track),
        beat: inGroove(track, i ? s.b : s.a), rate: i ? 1 + s.tempo / 100 : 1,
        mix: { volume: Math.sqrt(i ? balance : 1 - balance), pan: split ? (i ? 1 : -1) : 0,
          clock: time, bend: i ? s.bend : 0 },
      });
    });
  }

  function silence() {
    decks.current?.forEach(deck => deck.stop());
    clock.current = { audio: null, time: 0, paid: 0, delay: 0 };
  }
  const { wake, prime, silent } = useTransport({
    frame(seconds, audio) {
      const r = round.current;
      if (!r || r.feedback || !decks.current) return false;
      const c = clock.current;
      c.audio = audio;
      c.time = audio?.context.currentTime ?? performance.now() / 1000;
      c.delay = audio ? latency(audio.context) : 0;
      // 준비 시간이 서로 달라도 둘 다 첫 킥부터 출발한다. 실패한 곡은 화면으로 이어 간다.
      if (!r.ready) {
        if (decks.current.some(deck => deck.state === "loading" || (audio && deck.state === "ready" && !deck.connected))) {
          sync(r);
          return true;
        }
        seconds = 0;
      }
      const elapsed = Math.max(0, seconds - c.paid);
      c.paid = Math.max(0, c.paid - seconds);
      client.update(r, elapsed, c.delay);
      if (round.current !== r) return false;
      sync(r);
      return true;
    },
    interrupt: client.interrupt, silence,
  });

  function play(next: Pair) {
    silence();
    next.forEach((track, i) => decks.current?.[i]?.load(track, grooveOf(track)));
    wake();
  }

  // PLAY와 CUE는 다음 화면 프레임을 기다리지 않는다. 지금 쓴 시간은 다음 프레임에서 빼 준다.
  function beforePress(r: Round) {
    const c = clock.current;
    const now = c.audio?.context.currentTime ?? performance.now() / 1000;
    const elapsed = Math.max(0, now - c.time);
    c.paid += elapsed;
    c.time = now;
    client.update(r, elapsed, c.delay);
    return c.delay;
  }

  return { play, prime, sync, beforePress, silence, silent, failed: loads.includes("failed") };
}
