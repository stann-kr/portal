import type { GuideAudio } from "../audio";

/** 비트매칭 도구의 A·B 드럼. 네 박을 만들어 되풀이한다. */
const BPM = 130;
// An integer number of samples per beat keeps long loops on their grid.
const samples = 9600;
export type Voice = "A" | "B";
function drum(beat: number, voice: Voice) {
  const data = new Float32Array(samples);
  const pitch = voice === "B" ? 57 : 47;
  let seed = beat + 1;
  for (let i = 0; i < samples; i++) {
    const x = i / samples;
    seed = seed * 16807 % 2147483647;
    const noise = seed / 1073741824 - 1;
    const low = Math.sin(2 * Math.PI * (pitch * x * 60 / BPM + 1.6 * (1 - Math.exp(-x * 32))));
    const hat = voice === "B" ? noise * Math.exp(-(x % 0.5) * 36) * (x >= 0.5 ? 0.17 : 0.07) : 0;
    data[i] = hat + low * 0.72 * Math.exp(-x * 5);
  }
  return data;
}

function synth(context: AudioContext, voice: Voice) {
  const buffer = context.createBuffer(1, samples * 4, samples * BPM / 60);
  for (let i = 0; i < 4; i++) buffer.getChannelData(0).set(drum(i, voice), i * samples);
  return buffer;
}

export class Player {
  private source?: AudioBufferSourceNode;
  private buffer?: AudioBuffer;
  private gain?: GainNode;
  private lastTime = 0;
  private lastBeat = 0;
  private rate = 0;
  private muted = false;

  constructor(private readonly voice: Voice) {}

  stop() {
    this.source?.stop();
    this.source?.disconnect();
    this.source = undefined;
    this.gain?.disconnect();
    this.gain = undefined;
  }

  sync(audio: GuideAudio, beat: number, beatsPerSecond: number, muted: boolean) {
    const { context, output } = audio;
    const now = context.currentTime;
    const predicted = this.lastBeat + (now - this.lastTime) * this.rate;
    if (!this.source || !this.gain || Math.abs(predicted - beat) > 0.018) {
      this.stop();
      this.buffer ??= synth(context, this.voice);
      this.source = context.createBufferSource();
      this.gain = context.createGain();
      this.muted = muted;
      this.gain.gain.setValueAtTime(muted ? 0 : 0.75, now);
      this.source.buffer = this.buffer;
      this.source.loop = true;
      this.source.connect(this.gain).connect(output);
      this.source.start(now, (beat % 4) * 60 / BPM);
      this.lastBeat = beat;
    } else {
      this.lastBeat = predicted;
    }
    this.lastTime = now;
    this.rate = beatsPerSecond;
    this.source.playbackRate.value = this.rate * 60 / BPM;
    if (this.muted !== muted) {
      this.muted = muted;
      this.gain.gain.setTargetAtTime(muted ? 0 : 0.75, now, 0.004);
    }
  }
}
