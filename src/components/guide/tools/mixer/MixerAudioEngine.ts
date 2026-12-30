import type { GuideAudio } from "../audio";
import { eqValueToDb, type ChannelId, type ChannelState, type MixerState } from "./logic";

type ChannelStrip = {
  input: GainNode;
  lowKill: BiquadFilterNode[];
  low: BiquadFilterNode;
  mid: BiquadFilterNode;
  hi: BiquadFilterNode;
  analyser: AnalyserNode;
  fader: GainNode;
  meterBuffer: Uint8Array<ArrayBuffer>;
};

const INPUT = 0.6;

function createChannelStrip(context: AudioContext, destination: AudioNode): ChannelStrip {
  const input = context.createGain();
  // 두 입력의 피크가 1로 겹쳐도 공용 볼륨(0.6) 뒤 0.72. 다른 연습 도구와 비슷한 크기로 들린다.
  input.gain.value = INPUT;

  // LOW 최소에서 320Hz 하이패스 두 단과 -36dB 셸프를 함께 쓴다.
  const lowKill = [context.createBiquadFilter(), context.createBiquadFilter()];
  for (const filter of lowKill) {
    filter.type = "highpass";
    filter.frequency.value = 20;
    filter.Q.value = -3; // Web Audio highpass의 Q는 dB 단위다.
  }

  const low = context.createBiquadFilter();
  low.type = "lowshelf";
  low.frequency.value = 240;

  const mid = context.createBiquadFilter();
  mid.type = "peaking";
  mid.frequency.value = 1000;
  mid.Q.value = 0.85;

  const hi = context.createBiquadFilter();
  hi.type = "highshelf";
  hi.frequency.value = 3800;

  // 채널 미터는 페이더를 지나기 전(pre-fader) 크기를 잽니다.
  const analyser = context.createAnalyser();
  analyser.fftSize = 256;
  analyser.smoothingTimeConstant = 0.72;

  const fader = context.createGain();
  fader.gain.value = 0;

  input
    .connect(lowKill[0]!)
    .connect(lowKill[1]!)
    .connect(low)
    .connect(mid)
    .connect(hi)
    .connect(analyser)
    .connect(fader)
    .connect(destination);

  return {
    input,
    lowKill,
    low,
    mid,
    hi,
    analyser,
    fader,
    meterBuffer: new Uint8Array(new ArrayBuffer(analyser.fftSize)),
  };
}

function applyChannelParams(strip: ChannelStrip, state: ChannelState, time: number): void {
  strip.fader.gain.setTargetAtTime(state.fader, time, 0.015);
  strip.hi.gain.setTargetAtTime(eqValueToDb(state.eq.hi), time, 0.015);
  strip.mid.gain.setTargetAtTime(eqValueToDb(state.eq.mid), time, 0.015);
  strip.low.gain.setTargetAtTime(eqValueToDb(state.eq.low), time, 0.015);

  const killFreq = 20 + Math.max(0, 1 - state.eq.low / 0.18) * 300;
  for (const filter of strip.lowKill) filter.frequency.setTargetAtTime(killFreq, time, 0.015);
}

export class MixerAudioEngine {
  private readonly context: AudioContext;
  private readonly a: ChannelStrip;
  private readonly b: ChannelStrip;

  constructor(audio: GuideAudio, initialState: MixerState) {
    this.context = audio.context;
    this.a = createChannelStrip(audio.context, audio.output);
    this.b = createChannelStrip(audio.context, audio.output);
    this.update(initialState);
  }

  update(state: MixerState): void {
    const now = this.context.currentTime;
    applyChannelParams(this.a, state.a, now);
    applyChannelParams(this.b, state.b, now);
  }

  get inputs() {
    return [this.a.input, this.b.input] as const;
  }

  /** pre-fader 채널 미터 크기(0~1)를 읽습니다. */
  readMeter(channel: ChannelId): number {
    const strip = channel === "a" ? this.a : this.b;
    strip.analyser.getByteTimeDomainData(strip.meterBuffer);
    let peak = 0;
    for (let index = 0; index < strip.meterBuffer.length; index += 1) {
      const normalized = Math.abs(strip.meterBuffer[index] - 128) / 128;
      if (normalized > peak) peak = normalized;
    }
    return Math.min(1, peak / INPUT * 0.8);
  }

  dispose(): void {
    this.a.fader.disconnect();
    this.b.fader.disconnect();
  }
}
