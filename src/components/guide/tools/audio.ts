/**
 * 가이드 도구가 함께 쓰는 소리. 음원 파일 없이 드럼과 베이스를 합성한다.
 * 한 번에 한 도구만 소리를 낸다: 다른 도구가 `claimGuideAudio`를 부르면 앞 도구의 stop이 불린다.
 */
export type GuideAudio = { context: AudioContext; output: AudioNode };

let shared: GuideAudio | null = null;
let stopCurrent: (() => void) | null = null;

/** 사용자가 누른 순간에만 부른다(브라우저가 그때만 소리를 허용한다). 소리를 쓸 수 없으면 null. */
export async function claimGuideAudio(stop: () => void): Promise<GuideAudio | null> {
  if (stopCurrent && stopCurrent !== stop) stopCurrent();
  stopCurrent = stop;
  try {
    // iPhone의 무음 스위치가 켜져 있어도 음악 앱처럼 소리가 나게 한다(지원하는 브라우저만).
    const device = navigator as Navigator & { audioSession?: { type: string } };
    if (device.audioSession) device.audioSession.type = "playback";
    if (!shared) {
      const context = new AudioContext();
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -8;
      limiter.ratio.value = 12;
      const volume = context.createGain();
      volume.gain.value = 0.6;
      volume.connect(limiter).connect(context.destination);
      shared = { context, output: volume };
    }
    if (shared.context.state !== "running") await shared.context.resume();
    // 기다리는 동안 다른 도구가 가져갔거나 멈췄으면 쓰지 않는다.
    return stopCurrent === stop ? shared : null;
  } catch {
    return null;
  }
}

/** 도구가 멈추거나 화면에서 사라질 때 부른다. */
export function releaseGuideAudio(stop: () => void): void {
  if (stopCurrent === stop) stopCurrent = null;
}

function envelope(context: BaseAudioContext, output: AudioNode, time: number, level: number, decay: number): GainNode {
  const gain = context.createGain();
  gain.gain.setValueAtTime(level, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + decay);
  gain.connect(output);
  return gain;
}

export function playKick(context: BaseAudioContext, output: AudioNode, time: number, level = 1): void {
  const tone = context.createOscillator();
  tone.frequency.setValueAtTime(150, time);
  tone.frequency.exponentialRampToValueAtTime(46, time + 0.09);
  tone.connect(envelope(context, output, time, level, 0.32));
  tone.start(time);
  tone.stop(time + 0.34);
}

const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();
function noise(context: BaseAudioContext): AudioBufferSourceNode {
  let buffer = noiseBuffers.get(context);
  if (!buffer) {
    buffer = context.createBuffer(1, Math.ceil(context.sampleRate * 0.5), context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1;
    noiseBuffers.set(context, buffer);
  }
  const source = context.createBufferSource();
  source.buffer = buffer;
  return source;
}

function playNoise(context: BaseAudioContext, output: AudioNode, time: number, type: BiquadFilterType, frequency: number, level: number, decay: number): void {
  const source = noise(context);
  const filter = context.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = frequency;
  source.connect(filter).connect(envelope(context, output, time, level, decay));
  source.start(time);
  source.stop(time + decay + 0.02);
}

export function playClap(context: BaseAudioContext, output: AudioNode, time: number, level = 0.5): void {
  playNoise(context, output, time, "bandpass", 1500, level, 0.16);
}

export function playHat(context: BaseAudioContext, output: AudioNode, time: number, level = 0.25, open = false): void {
  playNoise(context, output, time, "highpass", 8000, level, open ? 0.22 : 0.05);
}

export function playBass(context: BaseAudioContext, output: AudioNode, time: number, frequency = 55, length = 0.18, level = 0.45): void {
  const tone = context.createOscillator();
  tone.type = "sawtooth";
  tone.frequency.value = frequency;
  const filter = context.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 320;
  tone.connect(filter).connect(envelope(context, output, time, level, length));
  tone.start(time);
  tone.stop(time + length + 0.02);
}
