import { playBass, playClap, playHat, playKick, type GuideAudio } from "../audio";
import { eqValueToDb, type ChannelId, type ChannelState, type MixerState } from "./logic";

type ChannelStrip = {
  input: GainNode;
  lowKill: BiquadFilterNode;
  low: BiquadFilterNode;
  mid: BiquadFilterNode;
  hi: BiquadFilterNode;
  analyser: AnalyserNode;
  fader: GainNode;
  meterBuffer: Uint8Array<ArrayBuffer>;
};

function createChannelStrip(context: AudioContext, destination: AudioNode): ChannelStrip {
  const input = context.createGain();
  input.gain.value = 0.9;

  // LOW 노브를 끝까지 내릴 때 저음을 완전히 깎는 보조 하이패스
  const lowKill = context.createBiquadFilter();
  lowKill.type = "highpass";
  lowKill.frequency.value = 20;
  lowKill.Q.value = 0.7;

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
  fader.gain.value = 1;

  input
    .connect(lowKill)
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

  const killFreq = state.eq.low < 0.18 ? 20 + ((0.18 - state.eq.low) / 0.18) * 230 : 20;
  strip.lowKill.frequency.setTargetAtTime(killFreq, time, 0.015);
}

function playTrackBChord(context: AudioContext, output: AudioNode, time: number, freq: number): void {
  const osc = context.createOscillator();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(freq, time);
  const filter = context.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(1450, time);
  filter.Q.value = 1.4;
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.24, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.19);
  osc.connect(filter).connect(gain).connect(output);
  osc.start(time);
  osc.stop(time + 0.21);
}

function playTrackBKick(context: AudioContext, output: AudioNode, time: number): void {
  const osc = context.createOscillator();
  osc.frequency.setValueAtTime(132, time);
  osc.frequency.exponentialRampToValueAtTime(42, time + 0.1);
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.92, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.3);
  osc.connect(gain).connect(output);
  osc.start(time);
  osc.stop(time + 0.32);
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

  /** A와 B의 서로 다른 테크노 루프를 같은 16분음표 격자로 예약합니다. */
  scheduleStep(stepIndex: number, time: number): void {
    const step = stepIndex % 16;

    // 채널 A: 단단한 4/4 킥 + 55Hz 롤링 서브베이스 + 2·4 클랩 + 16칸 하이햇
    if (step === 0 || step === 4 || step === 8 || step === 12) {
      playKick(this.context, this.a.input, time, 0.95);
    }
    if (step === 4 || step === 12) {
      playClap(this.context, this.a.input, time, 0.42);
    }
    if (step === 2 || step === 6 || step === 10 || step === 14) {
      playBass(this.context, this.a.input, time, step === 14 ? 65.4 : 55, 0.16, 0.5);
    }
    playHat(this.context, this.a.input, time, step % 2 === 0 ? 0.14 : 0.08, false);

    // 채널 B: 낮은 킥 + 82Hz/98Hz 펄스 베이스 + 엇박 오픈 하이햇 + 중역 신스 스탭
    if (step === 0 || step === 4 || step === 8 || step === 12) {
      playTrackBKick(this.context, this.b.input, time);
    }
    if (step === 3 || step === 7 || step === 11 || step === 15) {
      playBass(this.context, this.b.input, time, step === 15 ? 98 : 82.4, 0.14, 0.44);
    }
    if (step === 2 || step === 6 || step === 10 || step === 14) {
      playHat(this.context, this.b.input, time, 0.28, true);
    }
    if (step === 2 || step === 10 || step === 14) {
      playTrackBChord(this.context, this.b.input, time, step === 14 ? 392 : 329.6);
    }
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
    return Math.min(1, peak * 1.8);
  }

  dispose(): void {
    this.a.fader.disconnect();
    this.b.fader.disconnect();
  }
}
