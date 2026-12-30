/**
 * CDJ 연습 도구의 재생기. 곡 전체를 들고 앞뒤 어느 방향, 어떤 빠르기로도 읽는다.
 * 화면이 프레임마다 위치와 빠르기를 보내고, 루프와 이음새(딸깍 소리 방지)는 여기서 맞춘다.
 */
/** 마스터 템포의 조각이 겹치는 시간(초)과 앞 조각에 맞는 자리를 찾는 폭(초). */
const HOP = 0.04, SEEK = 0.01;

class GuideDeck extends AudioWorkletProcessor {
  constructor() {
    super();
    this.channels = null;
    this.at = 0;
    this.velocity = 0;
    this.gain = 0;
    this.jump = null;
    this.trim = 0;
    this.grains = null;
    this.order = { on: false, follow: false, at: 0, rate: 0, loop: null };
    this.port.onmessage = ({ data }) => {
      if (data.channels) {
        this.channels = data.channels;
        this.sourceRate = data.sampleRate;
        this.order.on = false;
        this.gain = 0;
        return;
      }
      const wasOn = this.order.on;
      // 비트매칭은 누른 순간 바로 보낸다. 메시지가 도착할 때까지 흐른 시간도
      // 두 덱 모두 match.ts와 같은 조그 감쇠식으로 보낸 시각부터 채운다.
      if (data.on && data.clock !== undefined) {
        const elapsed = Math.max(0, currentTime - data.clock);
        const decay = Math.exp(-10 * elapsed);
        data.at += data.rate * (elapsed + data.bend * (1 - decay) / 10);
        data.bend *= decay;
        if (data.loop && data.at >= data.loop[1]) data.at -= data.loop[1] - data.loop[0];
      }
      this.order = data;
      if (!data.on) return;
      // 손을 따라가는 중에는 소리가 잠깐 끊겨도 위치를 새로 잡지 않는다. 잡으면 움직임이 사라져 계속 무음이 된다.
      if (this.gain === 0 && !(data.follow && wasOn)) {
        this.at = data.at;
        this.velocity = data.follow ? 0 : data.rate;
        this.jump = null;
        this.trim = 0;
        this.grains = null;
        return;
      }
      if (data.follow) {
        this.jump = null;
        return;
      }
      let gap = data.at - this.at;
      const span = data.loop ? data.loop[1] - data.loop[0] : 0;
      if (span) gap -= Math.round(gap / span) * span;
      const inTinyLoop = span > 0 && span < 0.1 && this.at >= data.loop[0] && this.at <= data.loop[1];
      this.jump = Math.abs(gap) > 0.035 && !inTinyLoop ? data.at : null;
      // 화면 위치와의 작은 차이는 음높이가 흔들리지 않을 만큼 천천히 좁힌다. 두 덱의 박을 귀로 맞출 때 필요하다.
      this.trim = this.jump !== null || inTinyLoop ? 0 : this.trim + (gap - this.trim) * 0.05;
    };
  }

  read(channel, position) {
    const i = Math.floor(position);
    if (i < 1 || i + 2 >= channel.length) return 0;
    const f = position - i;
    const a = channel[i - 1], b = channel[i], c = channel[i + 1], d = channel[i + 2];
    return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
  }

  /** 이어 듣던 소리(from)와 가장 비슷하게 이어지는 자리를 want 근처에서 찾는다. */
  align(want, from) {
    const data = this.channels[0], rate = this.sourceRate;
    const a = Math.round(want * rate), b = Math.round(from * rate), reach = Math.round(SEEK * rate), size = Math.round(0.012 * rate);
    if (Math.min(a, b) - reach < 0 || Math.max(a, b) + reach + size >= data.length) return want;
    let best = 0, top = -Infinity;
    const score = (offset) => {
      let sum = 0, power = 1e-6;
      for (let i = 0; i < size; i += 4) {
        const value = data[a + offset + i];
        sum += value * data[b + i];
        power += value * value;
      }
      const result = sum / Math.sqrt(power);
      if (result > top) { top = result; best = offset; }
    };
    for (let offset = -reach; offset <= reach; offset += 6) score(offset);
    const near = best;
    for (let offset = near - 5; offset <= near + 5; offset += 1) score(offset);
    return want + best / rate;
  }

  /**
   * 마스터 템포: 원래 음높이로 읽는 짧은 조각을 겹쳐 이어 붙이고, 조각의 출발점만 재생 위치를 따라가게 한다.
   * 조각은 [지금, 사라지는 것]이고 at이 null이면 재생 위치를 그대로 읽는다.
   */
  stretch(pitch, loop) {
    const wrap = (at) => loop && this.at < loop[1] && at >= loop[1] ? at - (loop[1] - loop[0])
      : loop && this.at >= loop[0] && at < loop[0] ? at + (loop[1] - loop[0]) : at;
    if (!this.grains) this.grains = { now: { at: null }, old: null, age: HOP };
    const g = this.grains;
    if (g.age >= HOP) {
      const want = wrap(this.at + (this.velocity - pitch) * HOP);
      g.old = g.now;
      g.now = { at: this.align(want, g.old.at === null ? this.at : g.old.at) };
      g.age = 0;
    }
    return g;
  }

  process(_inputs, [output]) {
    if (!this.channels) return true;
    const { on, follow, rate, loop, keyLock = false, keyShift = 0 } = this.order;
    const shift = 2 ** (keyShift / 12);
    const fade = 1 / (0.003 * sampleRate);
    const decay = this.order.bend ? Math.exp(-10 / sampleRate) : 1;
    for (let i = 0; i < output[0].length; i += 1) {
      if (this.gain === 0 && this.jump !== null) {
        this.at = this.jump;
        this.velocity = rate;
        this.jump = null;
        this.grains = null;
      }
      if (follow) {
        const pull = Math.max(-16, Math.min(16, (this.order.at - this.at) / 0.03));
        this.velocity += (pull - this.velocity) * 0.004;
      } else if (this.order.clock !== undefined) {
        this.velocity = rate * (1 + this.order.bend) + this.trim;
        this.order.bend *= decay;
      } else this.velocity += (rate + this.trim - this.velocity) * 0.01;
      const audible = on && this.jump === null && (!follow || Math.abs(this.velocity) > 0.03);
      this.gain = audible ? Math.min(1, this.gain + fade) : Math.max(0, this.gain - fade);
      // 손으로 돌리거나 빨리 감는 동안에는 실물처럼 소리의 높낮이가 함께 변한다.
      const pitch = (keyLock ? 1 : this.velocity) * shift;
      const held = !follow && this.velocity > 0.4 && this.velocity < 2.1 && Math.abs(pitch - this.velocity) > 0.0002;
      const grains = held ? this.stretch(pitch, loop) : this.grains = null;
      if (this.gain > 0) {
        const mix = grains ? 0.5 - 0.5 * Math.cos(Math.PI * grains.age / HOP) : 1;
        for (let c = 0; c < output.length; c += 1) {
          const channel = this.channels[c] || this.channels[0];
          const at = (grain) => this.read(channel, (grain.at === null ? this.at : grain.at) * this.sourceRate);
          output[c][i] = this.gain * (grains ? mix * at(grains.now) + (1 - mix) * at(grains.old) : this.read(channel, this.at * this.sourceRate));
        }
      }
      if (grains) {
        grains.age += 1 / sampleRate;
        for (const grain of [grains.now, grains.old]) {
          if (grain.at === null) continue;
          const before = grain.at;
          grain.at += pitch / sampleRate;
          if (loop && before < loop[1] && grain.at >= loop[1]) grain.at -= loop[1] - loop[0];
        }
      }
      if (on) this.at += this.velocity / sampleRate;
      if (loop && !follow && this.velocity > 0 && this.at >= loop[1]) this.at -= loop[1] - loop[0];
    }
    return true;
  }
}
registerProcessor("guide-deck", GuideDeck);
