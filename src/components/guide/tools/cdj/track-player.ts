import { GUIDE_TRACKS } from "@/lib/guide-tracks";
import type { GuideAudio } from "../audio";

type Loaded = { channels: Float32Array[]; sampleRate: number; start: number };
export type PlayerState = "loading" | "ready" | "failed";
export type Order = { on: boolean; follow: boolean; beat: number; rate: number; loop: { start: number; end: number } | null;
  /** 두 덱을 같은 소리 시계에 맞출 때만 쓴다. */
  mix?: { volume: number; pan: number; clock: number; bend: number };
  /** 빠르기를 바꿔도 음높이를 지킨다(MASTER TEMPO). */
  keyLock?: boolean;
  /** 음높이를 옮길 반음 수(KEY SHIFT). */
  keyShift?: number };

const WORKLET = "/guide-tracks/deck-worklet.js";
const modules = new WeakMap<BaseAudioContext, Promise<void>>();

type Range = { start: number; end: number };

/** 곡은 한 번에 하나씩 푼다. 두 덱을 함께 열어도 휴대폰 메모리가 겹쳐 늘지 않는다. */
let turn: Promise<unknown> = Promise.resolve();
function decode(track: number, range: Range | undefined, signal: AbortSignal): Promise<Loaded> {
  const run = turn.then(() => {
    signal.throwIfAborted();
    return read(track, range, signal);
  });
  turn = run.catch(() => undefined);
  return run;
}

async function read(track: number, range: Range | undefined, signal: AbortSignal): Promise<Loaded> {
  const { slug, bpm } = GUIDE_TRACKS[track]!;
  const response = await fetch(`/api/guide-tracks/${slug}`, { signal });
  if (!response.ok) throw new Error(`guide track ${response.status}`);
  const bytes = await response.arrayBuffer();
  // 휴대폰은 곡 하나가 차지하는 메모리를 줄이려고 32kHz로 푼다.
  const rate = window.matchMedia("(pointer: coarse)").matches ? 32000 : 44100;
  const buffer = await new OfflineAudioContext(2, 1, rate).decodeAudioData(bytes);
  const channels = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, i) => {
    const copy = new Float32Array(buffer.length);
    buffer.copyFromChannel(copy, i);
    return copy;
  });
  // 브라우저마다 AAC 앞 공백을 다르게 남기므로 첫 소리를 직접 찾아 첫 박으로 삼는다.
  const [left, right = left] = channels as [Float32Array, Float32Array?];
  let first = 0;
  while (first < left.length && Math.abs(left[first]! + right[first]!) < 0.04) first += 1;
  const start = first / rate + 0.006;
  if (!range) return { channels, sampleRate: rate, start };
  // 되풀이할 구간과 앞뒤 한 박만 남긴다.
  const from = Math.max(0, Math.floor((start + (range.start - 1) * 60 / bpm) * rate));
  const to = Math.ceil((start + (range.end + 1) * 60 / bpm) * rate);
  return { channels: channels.map((channel) => channel.slice(from, to)), sampleRate: rate, start: start - from / rate };
}

/** 곡 하나를 받아 두고, 소리가 허용되면 재생기로 넘긴다. */
export class TrackPlayer {
  state: PlayerState = "loading";
  private track = -1;
  private start = 0;
  private waiting: Loaded | null = null;
  private node: AudioWorkletNode | null = null;
  private gain: GainNode | null = null;
  private pan: StereoPannerNode | null = null;
  private volume = 1;
  private position = 0;
  private attaching = false;
  private abort: AbortController | null = null;
  private quiet = true;
  private disposed = false;

  constructor(private readonly onState: (state: PlayerState) => void, private readonly level = 1) {}

  private set(state: PlayerState) {
    this.state = state;
    if (!this.disposed) this.onState(state);
  }

  /** range(박)를 주면 그 구간만 들고 있는다. */
  load(track: number, range?: Range) {
    if (track === this.track && this.state !== "failed") return;
    this.track = track;
    this.abort?.abort();
    const abort = this.abort = new AbortController();
    this.waiting = null;
    this.stop();
    this.set("loading");
    decode(track, range, abort.signal).then((loaded) => {
      if (abort.signal.aborted) return;
      this.start = loaded.start;
      this.waiting = loaded;
      this.hand();
      this.set("ready");
    }, () => { if (!abort.signal.aborted) this.set("failed"); });
  }

  private hand() {
    if (!this.node || !this.waiting) return;
    const { channels, sampleRate } = this.waiting;
    this.waiting = null;
    this.node.port.postMessage({ channels, sampleRate }, channels.map((channel) => channel.buffer));
  }

  get connected() { return this.node !== null; }

  private async attach({ context, output }: GuideAudio, mix: Order["mix"]) {
    this.attaching = true;
    try {
      let ready = modules.get(context);
      if (!ready) modules.set(context, ready = context.audioWorklet.addModule(WORKLET));
      await ready;
      if (this.disposed) return;
      const pan = mix && new StereoPannerNode(context, { pan: mix.pan });
      this.node = new AudioWorkletNode(context, "guide-deck", { numberOfInputs: 0, outputChannelCount: [2] });
      this.volume = mix?.volume ?? 1;
      this.gain = new GainNode(context, { gain: this.level * this.volume });
      this.node.connect(this.gain);
      if (pan) {
        this.position = pan.pan.value;
        this.pan = pan;
        this.gain.connect(pan).connect(output);
      } else this.gain.connect(output);
      this.hand();
    } catch {
      modules.delete(context);
      if (!this.disposed) this.set("failed");
    } finally {
      this.attaching = false;
    }
  }

  /** 프레임마다 지금 위치(박)와 빠르기를 보낸다. */
  sync(audio: GuideAudio, order: Order) {
    if (!this.node) {
      if (!this.attaching && this.state !== "failed") void this.attach(audio, order.mix);
      return;
    }
    if (this.state !== "ready") return;
    const { mix } = order;
    if (mix && this.gain && this.pan) {
      if (this.volume !== mix.volume) {
        this.volume = mix.volume;
        this.gain.gain.setTargetAtTime(this.level * this.volume, audio.context.currentTime, 0.008);
      }
      if (this.position !== mix.pan) {
        this.position = mix.pan;
        this.pan.pan.setTargetAtTime(this.position, audio.context.currentTime, 0.008);
      }
    }
    const beat = 60 / GUIDE_TRACKS[this.track]!.bpm;
    const at = (value: number) => this.start + value * beat;
    this.quiet = !order.on;
    this.node.port.postMessage({
      on: order.on, follow: order.follow, rate: order.rate, at: at(order.beat), keyLock: order.keyLock, keyShift: order.keyShift,
      clock: mix?.clock, bend: mix?.bend,
      loop: order.loop && [at(order.loop.start), at(order.loop.end)],
    });
  }

  stop() {
    if (this.quiet) return;
    this.quiet = true;
    this.node?.port.postMessage({ on: false, follow: false, rate: 0, at: 0, loop: null });
  }

  dispose() {
    this.stop();
    this.disposed = true;
    this.abort?.abort();
    this.waiting = null;
    this.node?.disconnect();
    this.gain?.disconnect();
    this.pan?.disconnect();
    this.node = null;
  }
}
