import type { GuideAudio } from "../audio";
import { bands, eqValueToDb, type Band, type MixerModel } from "./eq";
import type { ChannelId, ChannelState, MixerState } from "./logic";

const INPUT = 0.6;
const SMOOTH = 0.015;

// 설명서에 없는 컷오프 정의, 기울기와 Q는 실습용 추정값이다. 셸프는 Web Audio S=1,
// 중역은 피킹 Q=0.85. 끝까지 깎으면 셸프에 8차 Butterworth(48 dB/oct)를 더한다.
// 통과 필터만 놓고 본 -3 dB 지점은 표의 주파수로 잡았다. 12시에는 완전히 통과한다.
export function bandFilters(band: Band, value: number, sampleRate: number) {
  const gain = eqValueToDb(value, band);
  const low = band.key === "low";
  const type = low ? "lowshelf" : band.key === "hi" ? "highshelf" : "peaking";
  const specs: { type: BiquadFilterType; frequency: number; Q: number; gain: number }[] = [
    { type, frequency: band.hz, Q: 0.85, gain: Math.max(-36, gain) },
  ];
  if (band.min === -Infinity) {
    const depth = Math.max(0, 1 - value / 0.12);
    if (type === "peaking") {
      // ISOLATOR의 MID는 중심에서 -108 dB까지 감쇠한다.
      specs.push({ type, frequency: band.hz, Q: 0.85, gain: -72 * depth });
    } else {
      const bypass = low ? 0 : sampleRate / 2;
      for (let i = 0; i < 4; i++) {
        const q = 1 / (2 * Math.cos((2 * i + 1) * Math.PI / 16));
        specs.push({
          type: low ? "highpass" : "lowpass",
          frequency: bypass + (band.hz - bypass) * depth,
          Q: 20 * Math.log10(q), // Web Audio의 highpass/lowpass만 dB 단위
          gain: 0,
        });
      }
    }
  }
  return specs;
}

function ramp(param: AudioParam, target: number, time: number) {
  const current = param.value;
  param.cancelScheduledValues(time);
  param.setValueAtTime(current, time);
  param.linearRampToValueAtTime(target, time + SMOOTH);
}

function createChannelStrip(context: BaseAudioContext, destination: AudioNode, model: MixerModel, initial: ChannelState) {
  const input = context.createGain();
  input.gain.value = INPUT;
  let tail: AudioNode = input;
  const controls = bands[model].map(band => {
    let last = initial.eq[band.key];
    const filters = bandFilters(band, last, context.sampleRate).map(spec => {
      const filter = new BiquadFilterNode(context, spec);
      tail = tail.connect(filter);
      return filter;
    });
    return (state: ChannelState, time: number) => {
      const value = state.eq[band.key];
      if (last === value) return;
      last = value;
      bandFilters(band, value, context.sampleRate).forEach((spec, index) => {
        const filter = filters[index];
        if (spec.type === "highpass" || spec.type === "lowpass") ramp(filter.frequency, spec.frequency, time);
        else ramp(filter.gain, spec.gain, time);
      });
    };
  });

  const analyser = context.createAnalyser();
  analyser.fftSize = 256;
  analyser.smoothingTimeConstant = 0.72;
  const fader = context.createGain();
  fader.gain.value = 0;
  tail.connect(analyser).connect(fader).connect(destination);

  return {
    input, analyser, fader,
    meterBuffer: new Uint8Array(new ArrayBuffer(analyser.fftSize)),
    update(state: ChannelState, time: number) {
      for (const apply of controls) apply(state, time);
      if (model === "isolator") {
        const loudest = Math.max(state.eq.hi, state.eq.mid, state.eq.low);
        ramp(input.gain, INPUT * Math.min(1, loudest / 0.05), time);
      }
      fader.gain.setTargetAtTime(state.fader, time, SMOOTH);
    },
  };
}

type ChannelStrip = ReturnType<typeof createChannelStrip>;

export class MixerAudioEngine {
  private readonly context: AudioContext;
  private readonly a: ChannelStrip;
  private readonly b: ChannelStrip;
  private readonly bus: DynamicsCompressorNode;

  constructor(audio: GuideAudio, initialState: MixerState, model: MixerModel) {
    this.context = audio.context;
    // 두 채널을 모두 부스트해도 공용 볼륨과 리미터에 과도한 피크를 보내지 않는다.
    this.bus = new DynamicsCompressorNode(audio.context, { threshold: -1, knee: 0, ratio: 20, attack: 0, release: 0.1 });
    this.bus.connect(audio.output);
    this.a = createChannelStrip(audio.context, this.bus, model, initialState.a);
    this.b = createChannelStrip(audio.context, this.bus, model, initialState.b);
    this.update(initialState);
  }

  update(state: MixerState): void {
    const now = this.context.currentTime;
    this.a.update(state.a, now);
    this.b.update(state.b, now);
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
    this.bus.disconnect();
  }
}
