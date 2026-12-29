import type { GuideAudio } from "../audio";
import { BPM, length, section } from "./deck";

// An integer number of samples per beat keeps long loops on their grid.
const samples = 9600;
export type Voice = "A" | "B" | number;
function drum(beat: number, voice: Voice) {
  const data = new Float32Array(samples);
  const part = section(beat);
  const song = typeof voice === "number";
  const main = song && part === "메인";
  const kick = !song || part !== "브레이크";
  const pitch = song ? 45 + voice * 4 : voice === "B" ? 57 : 47;
  let seed = beat + 1;
  for (let i = 0; i < samples; i++) {
    const x = i / samples;
    seed = seed * 16807 % 2147483647;
    const noise = seed / 1073741824 - 1;
    const low = Math.sin(2 * Math.PI * (pitch * x * 60 / BPM + 1.6 * (1 - Math.exp(-x * 32))));
    const hat = voice === "B" || song ? noise * Math.exp(-(x % 0.5) * 36) * (x >= 0.5 ? 0.17 : 0.07) : 0;
    const clap = main && beat % 2 ? noise * 0.18 * Math.exp(-x * 13) : 0;
    const bass = main && x > 0.5 ? 0.31 * Math.sin((x - 0.5) * 24 * Math.PI) * Math.sin((x - 0.5) * 2 * Math.PI) : 0;
    data[i] = hat + clap + bass + (kick ? low * 0.72 * Math.exp(-x * 5) : 0);
  }
  return data;
}

function synth(context: AudioContext, voice: Voice) {
  const beats = typeof voice === "number" ? length : 4;
  const buffer = context.createBuffer(1, samples * beats, samples * BPM / 60);
  const patterns = new Map<string, Float32Array>();
  for (let i = 0; i < beats; i++) {
    const key = section(i) + i % 4;
    const pattern = patterns.get(key) ?? drum(i, voice);
    patterns.set(key, pattern);
    buffer.getChannelData(0).set(pattern, i * samples);
  }
  return buffer;
}

export class Player {
  private source?: AudioBufferSourceNode;
  private buffer?: AudioBuffer;
  private voice?: Voice;
  private gain?: GainNode;
  private lastTime = 0;
  private lastBeat = 0;
  private rate = 0;
  private grain = false;
  private muted = false;

  stop() {
    this.source?.stop();
    this.source?.disconnect();
    this.source = undefined;
    this.gain?.disconnect();
    this.gain = undefined;
  }

  sync(audio: GuideAudio, voice: Voice, beat: number, beatsPerSecond: number, muted = false, scrub = false) {
    const { context, output } = audio;
    const now = context.currentTime;
    const repeat = typeof voice !== "number";
    const changed = voice !== this.voice;
    if (!this.buffer || changed) {
      this.voice = voice;
      this.buffer = synth(context, voice);
    }
    const predicted = this.lastBeat + (now - this.lastTime) * this.rate;
    if (scrub && !changed && this.source && this.grain && now - this.lastTime < 0.032) return;
    if (!this.source || changed || this.grain || scrub || Math.abs(predicted - beat) > 0.018) {
      this.stop();
      this.source = context.createBufferSource();
      this.gain = context.createGain();
      let offset = (repeat ? beat % 4 : beat) * 60 / BPM;
      const level = muted ? 0 : 0.75;
      this.muted = muted;
      this.gain.gain.setValueAtTime(level, now);
      this.source.buffer = this.buffer;
      if (scrub) {
        // Reverse only the short window under the hand, not the whole song.
        if (beatsPerSecond < 0 || (!changed && beat < this.lastBeat)) {
          const end = Math.round(beat * samples);
          const clip = context.createBuffer(1, Math.ceil(0.075 * this.buffer.sampleRate), this.buffer.sampleRate);
          const src = this.buffer.getChannelData(0);
          const dest = clip.getChannelData(0);
          for (let i = 0; i < dest.length && i < end; i++) dest[i] = src[end - i - 1];
          this.source.buffer = clip;
          offset = 0;
        }
        this.gain.gain.setValueAtTime(0, now);
        this.gain.gain.linearRampToValueAtTime(level, now + 0.003);
        this.gain.gain.linearRampToValueAtTime(0, now + 0.075);
      }
      this.source.loop = repeat;
      this.source.connect(this.gain).connect(output);
      this.source.start(now, offset);
      if (scrub) this.source.stop(now + 0.075);
      this.lastBeat = beat;
    } else {
      this.lastBeat = predicted;
    }
    this.grain = scrub;
    this.lastTime = now;
    this.rate = scrub ? BPM / 60 : beatsPerSecond;
    this.source.playbackRate.value = this.rate * 60 / BPM;
    if (this.gain && this.muted !== muted) {
      this.muted = muted;
      this.gain.gain.setTargetAtTime(muted ? 0 : 0.75, now, 0.004);
    }
  }
}
