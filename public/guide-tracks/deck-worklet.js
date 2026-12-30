/**
 * CDJ 연습 도구의 재생기. 곡 전체를 들고 앞뒤 어느 방향, 어떤 빠르기로도 읽는다.
 * 화면이 프레임마다 위치와 빠르기를 보내고, 루프와 이음새(딸깍 소리 방지)는 여기서 맞춘다.
 */
class GuideDeck extends AudioWorkletProcessor {
  constructor() {
    super();
    this.channels = null;
    this.at = 0;
    this.velocity = 0;
    this.gain = 0;
    this.jump = null;
    this.trim = 0;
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
      this.order = data;
      if (!data.on) return;
      // 손을 따라가는 중에는 소리가 잠깐 끊겨도 위치를 새로 잡지 않는다. 잡으면 움직임이 사라져 계속 무음이 된다.
      if (this.gain === 0 && !(data.follow && wasOn)) {
        this.at = data.at;
        this.velocity = data.follow ? 0 : data.rate;
        this.jump = null;
        this.trim = 0;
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

  process(_inputs, [output]) {
    if (!this.channels) return true;
    const { on, follow, rate, loop } = this.order;
    const fade = 1 / (0.003 * sampleRate);
    for (let i = 0; i < output[0].length; i += 1) {
      if (this.gain === 0 && this.jump !== null) {
        this.at = this.jump;
        this.velocity = rate;
        this.jump = null;
      }
      if (follow) {
        const pull = Math.max(-16, Math.min(16, (this.order.at - this.at) / 0.03));
        this.velocity += (pull - this.velocity) * 0.004;
      } else this.velocity += (rate + this.trim - this.velocity) * 0.01;
      const audible = on && this.jump === null && (!follow || Math.abs(this.velocity) > 0.03);
      this.gain = audible ? Math.min(1, this.gain + fade) : Math.max(0, this.gain - fade);
      if (this.gain > 0) {
        for (let c = 0; c < output.length; c += 1) {
          output[c][i] = this.gain * this.read(this.channels[c] || this.channels[0], this.at * this.sourceRate);
        }
      }
      if (on) this.at += this.velocity / sampleRate;
      if (loop && !follow && this.velocity > 0 && this.at >= loop[1]) this.at -= loop[1] - loop[0];
    }
    return true;
  }
}
registerProcessor("guide-deck", GuideDeck);
