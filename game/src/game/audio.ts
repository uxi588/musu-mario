export type SfxName = 'jump' | 'coin' | 'stomp' | 'bump' | 'break' | 'die' | 'win' | 'power' | 'hurt';

const MELODY: (number | null)[][] = [
  [0, null, 4, null, 7, null, 12, null, 11, null, 7, null, 4, null, 7, null],
  [5, null, 9, null, 12, null, 9, null, 7, null, 4, null, 2, null, 0, null],
  [9, null, 12, null, 16, null, 12, null, 11, null, 7, null, 9, null, 7, null],
  [5, 7, 9, null, 7, 4, 2, 0, 4, null, 7, null, 0, null, null, null],
];
const BASS = [-12, -7, -3, -5];

export class Sfx {
  muted = false;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private timer = 0;
  private step = 0;
  private nextTime = 0;
  private musicOn = false;

  unlock() {
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.7;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.7;
  }

  private tone(freq: number, start: number, dur: number, type: OscillatorType, vol: number, end?: number) {
    if (!this.ctx || !this.master) return;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, start);
    if (end) o.frequency.exponentialRampToValueAtTime(end, start + dur);
    g.gain.setValueAtTime(vol, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(start);
    o.stop(start + dur + 0.02);
  }

  /** Tone with a wobble (vibrato) on the pitch - gives the cartoony "boing"/"wah" feel. */
  private wobble(freq: number, start: number, dur: number, type: OscillatorType, vol: number, rate: number, depth: number, end?: number) {
    if (!this.ctx || !this.master) return;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const lfo = this.ctx.createOscillator();
    const lg = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, start);
    if (end) o.frequency.exponentialRampToValueAtTime(end, start + dur);
    lfo.frequency.value = rate;
    lg.gain.value = depth;
    lfo.connect(lg);
    lg.connect(o.frequency);
    g.gain.setValueAtTime(vol, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(start);
    lfo.start(start);
    o.stop(start + dur + 0.02);
    lfo.stop(start + dur + 0.02);
  }

  /** Filtered noise burst (raspberries, crashes, pops). */
  private noise(start: number, dur: number, vol: number, freq: number, q = 1) {
    if (!this.ctx || !this.master) return;
    const n = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(start);
  }

  private say(text: string, pitch: number, rate = 1.1) {
    try {
      const s = window.speechSynthesis;
      if (!s || this.muted) return;
      s.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.pitch = pitch;
      u.rate = rate;
      u.volume = 0.9;
      s.speak(u);
    } catch {
      /* speech not available - ignore */
    }
  }

  play(name: SfxName) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const r = 0.9 + Math.random() * 0.25; // random pitch so repeats never sound the same
    switch (name) {
      case 'jump': // BOING
        this.wobble(220 * r, t, 0.32, 'sine', 0.3, 28, 60, 640 * r);
        this.tone(440 * r, t + 0.02, 0.2, 'square', 0.05, 1100 * r);
        break;
      case 'coin': // cash-register "ba-DING!" with a squeak
        this.tone(1319, t, 0.07, 'square', 0.08);
        this.tone(1760, t + 0.06, 0.3, 'triangle', 0.14);
        this.tone(2637 * r, t + 0.06, 0.12, 'sine', 0.05);
        break;
      case 'stomp': // squeaky-toy SQUEEEK + pop
        this.wobble(900 * r, t, 0.16, 'square', 0.1, 40, 120, 2200);
        this.noise(t, 0.05, 0.25, 1500, 2);
        this.tone(160, t + 0.02, 0.1, 'sine', 0.25, 60);
        break;
      case 'bump': // cartoon BONK
        this.tone(180, t, 0.12, 'sine', 0.35, 70);
        this.noise(t, 0.04, 0.2, 900, 3);
        this.tone(1400, t, 0.05, 'triangle', 0.08, 500);
        break;
      case 'break': // crash + falling tinkle
        this.noise(t, 0.25, 0.3, 1800, 0.7);
        [1568, 1319, 1047, 880].forEach((f, i) => this.tone(f * r, t + 0.05 + i * 0.05, 0.1, 'triangle', 0.07));
        break;
      case 'hurt': // sad trombone "waah waah" + raspberry
        this.wobble(330, t, 0.28, 'sawtooth', 0.12, 9, 14, 290);
        this.wobble(290, t + 0.3, 0.45, 'sawtooth', 0.12, 9, 14, 160);
        this.noise(t + 0.55, 0.2, 0.18, 220, 4);
        break;
      case 'power': // slide whistle up + sparkle
        this.wobble(300, t, 0.45, 'sine', 0.22, 12, 20, 2200);
        [1568, 1976, 2349, 3136].forEach((f, i) => this.tone(f, t + 0.45 + i * 0.05, 0.1, 'triangle', 0.06));
        break;
      case 'die': // slide whistle down, wah-wah-wah, boing
        this.wobble(1500, t, 0.7, 'sine', 0.22, 10, 30, 120);
        [392, 370, 349, 294].forEach((f, i) => this.wobble(f, t + 0.8 + i * 0.28, 0.26, 'sawtooth', 0.1, 8, 10, f * 0.93));
        this.noise(t + 1.95, 0.3, 0.2, 200, 4);
        this.say('Noooo!', 1.8);
        break;
      case 'win': // fanfare + party horn + cheer
        [523, 659, 784, 1047, 784, 1047, 1319, 1568].forEach((f, i) => this.tone(f, t + i * 0.12, 0.2, 'square', 0.1));
        this.wobble(500, t + 1.0, 0.5, 'sawtooth', 0.12, 14, 25, 700);
        this.noise(t + 1.0, 0.6, 0.12, 4000, 0.6);
        this.say('Yay! Musu wins!', 1.9, 1.2);
        break;
    }
  }
  startMusic() {
    if (!this.ctx || this.musicOn) return;
    this.musicOn = true;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.1;
    this.timer = window.setInterval(() => this.schedule(), 50);
  }

  stopMusic() {
    this.musicOn = false;
    window.clearInterval(this.timer);
  }

  private schedule() {
    if (!this.ctx) return;
    const stepDur = 0.2;
    while (this.nextTime < this.ctx.currentTime + 0.25) {
      const bar = Math.floor(this.step / 16) % 4;
      const i = this.step % 16;
      const note = MELODY[bar][i];
      if (!this.muted) {
        if (note !== null) this.tone(261.63 * 2 ** (note / 12), this.nextTime, stepDur * 1.6, 'square', 0.035);
        if (i % 4 === 0) this.tone(261.63 * 2 ** (BASS[bar] / 12), this.nextTime, stepDur * 3, 'triangle', 0.09);
      }
      this.nextTime += stepDur;
      this.step++;
    }
  }
}
