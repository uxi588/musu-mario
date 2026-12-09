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

  play(name: SfxName) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    switch (name) {
      case 'jump':
        this.tone(300, t, 0.2, 'square', 0.12, 700);
        break;
      case 'coin':
        this.tone(988, t, 0.08, 'square', 0.1);
        this.tone(1319, t + 0.07, 0.25, 'square', 0.1);
        break;
      case 'stomp':
        this.tone(220, t, 0.12, 'square', 0.14, 90);
        break;
      case 'bump':
        this.tone(130, t, 0.1, 'triangle', 0.2, 80);
        break;
      case 'break':
        this.tone(200, t, 0.2, 'sawtooth', 0.1, 40);
        break;
      case 'hurt':
        this.tone(400, t, 0.3, 'sawtooth', 0.12, 100);
        break;
      case 'power':
        [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, t + i * 0.06, 0.12, 'square', 0.1));
        break;
      case 'die':
        [494, 466, 440, 415, 392, 330, 262].forEach((f, i) => this.tone(f, t + i * 0.1, 0.16, 'square', 0.12));
        break;
      case 'win':
        [523, 659, 784, 1047, 784, 1047, 1319, 1568].forEach((f, i) =>
          this.tone(f, t + i * 0.12, 0.2, 'square', 0.11),
        );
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
