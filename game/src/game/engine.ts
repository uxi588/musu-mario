import { COLS, ROWS, T, TS, VH, VW, buildLevel, setViewWidth, type Level } from './level';
import { Sfx } from './audio';
import { bumpStat } from './settings';

const RES = 2;
const GRAVITY = 0.6;
const START_TIME = 200;
const FACE_NAMES = ['idle', 'happy', 'smirk', 'jump', 'win', 'lose'] as const;

export type FaceName = (typeof FACE_NAMES)[number];
export type Status = 'title' | 'playing' | 'paused' | 'dying' | 'sliding' | 'gameover' | 'won';

export interface Hud {
  score: number;
  coins: number;
  lives: number;
  time: number;
  status: Status;
  best: number;
  shield: boolean;
}
export interface Input {
  left: boolean;
  right: boolean;
  jump: boolean;
  run: boolean;
}

interface Body {
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  onGround: boolean;
}
interface Enemy extends Body {
  alive: boolean;
  squish: number;
}
interface Item {
  x: number;
  y: number;
  rise: number;
}
interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: string;
  size: number;
  kind: 'debris' | 'coin' | 'spark';
}
interface Popup {
  x: number;
  y: number;
  text: string;
  life: number;
}

const BEST_KEY = 'musu-mario-best';
const rect = (a: Body, b: Body) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const approach = (v: number, target: number, d: number) =>
  v < target ? Math.min(v + d, target) : Math.max(v - d, target);

function makeTile(draw: (c: CanvasRenderingContext2D) => void) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = TS * RES;
  const c = cv.getContext('2d')!;
  c.scale(RES, RES);
  draw(c);
  return cv;
}

function buildTiles() {
  const dirt = (c: CanvasRenderingContext2D) => {
    c.fillStyle = '#c47a3c';
    c.fillRect(0, 0, TS, TS);
    c.fillStyle = '#a8612b';
    for (const [x, y] of [[4, 6], [20, 4], [12, 16], [26, 20], [6, 26], [18, 28]]) c.fillRect(x, y, 5, 3);
    c.fillStyle = '#d99456';
    for (const [x, y] of [[10, 3], [24, 12], [2, 18], [16, 24]]) c.fillRect(x, y, 3, 2);
  };
  return {
    dirt: makeTile(dirt),
    grass: makeTile((c) => {
      dirt(c);
      c.fillStyle = '#3ea03a';
      c.fillRect(0, 0, TS, 11);
      for (let x = 0; x < TS; x += 8) c.fillRect(x, 10, 5, 4);
      c.fillStyle = '#5ccd4b';
      c.fillRect(0, 0, TS, 8);
      c.fillStyle = '#8be86c';
      c.fillRect(0, 0, TS, 3);
    }),
    brick: makeTile((c) => {
      c.fillStyle = '#c75a2a';
      c.fillRect(0, 0, TS, TS);
      c.fillStyle = '#7a2f12';
      for (let y = 0; y < TS; y += 8) {
        c.fillRect(0, y, TS, 2);
        const off = (y / 8) % 2 ? 8 : 0;
        for (let x = off; x < TS; x += 16) c.fillRect(x, y, 2, 8);
      }
      c.fillStyle = '#e58a52';
      c.fillRect(0, 2, TS, 1);
      c.strokeStyle = '#5a2008';
      c.strokeRect(0.5, 0.5, TS - 1, TS - 1);
    }),
    q: makeTile((c) => {
      c.fillStyle = '#8a5a00';
      c.fillRect(0, 0, TS, TS);
      c.fillStyle = '#f5b82e';
      c.fillRect(2, 2, TS - 4, TS - 4);
      c.fillStyle = '#ffd966';
      c.fillRect(2, 2, TS - 4, 3);
      c.fillStyle = '#8a5a00';
      for (const [x, y] of [[4, 4], [26, 4], [4, 26], [26, 26]]) c.fillRect(x, y, 2, 2);
      c.font = 'bold 22px Arial';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = '#8a5a00';
      c.fillText('?', 17, 18);
      c.fillStyle = '#fff6d0';
      c.fillText('?', 16, 17);
    }),
    used: makeTile((c) => {
      c.fillStyle = '#5c4426';
      c.fillRect(0, 0, TS, TS);
      c.fillStyle = '#9a7b53';
      c.fillRect(2, 2, TS - 4, TS - 4);
      c.fillStyle = '#5c4426';
      for (const [x, y] of [[4, 4], [26, 4], [4, 26], [26, 26]]) c.fillRect(x, y, 2, 2);
    }),
    hard: makeTile((c) => {
      c.fillStyle = '#6e4a28';
      c.fillRect(0, 0, TS, TS);
      c.fillStyle = '#b98a56';
      c.fillRect(2, 2, TS - 4, TS - 4);
      c.fillStyle = '#e0b784';
      c.fillRect(2, 2, TS - 4, 3);
      c.fillRect(2, 2, 3, TS - 4);
      c.fillStyle = '#946a3c';
      c.fillRect(TS - 5, 4, 3, TS - 6);
      c.fillRect(4, TS - 5, TS - 6, 3);
    }),
    ptl: pipeTile(true, true),
    ptr: pipeTile(true, false),
    pl: pipeTile(false, true),
    pr: pipeTile(false, false),
  };
}

function pipeTile(top: boolean, left: boolean) {
  return makeTile((c) => {
    const inset = top ? 0 : 2;
    const x0 = left ? inset : 0;
    const x1 = left ? TS : TS - inset;
    c.fillStyle = '#14602a';
    c.fillRect(x0, 0, x1 - x0, TS);
    c.fillStyle = '#2fa84f';
    c.fillRect(x0 + (left ? 2 : 0), top ? 2 : 0, x1 - x0 - 2, top ? TS - 4 : TS);
    c.fillStyle = '#7be08c';
    c.fillRect(left ? x0 + 6 : x0 + 4, top ? 4 : 0, 4, top ? TS - 8 : TS);
    c.fillStyle = '#1d8a3b';
    c.fillRect(left ? x1 - 6 : x1 - 8, top ? 4 : 0, 4, top ? TS - 8 : TS);
  });
}

export class Game {
  input: Input = { left: false, right: false, jump: false, run: false };
  sfx = new Sfx();
  status: Status = 'title';

  private ctx: CanvasRenderingContext2D;
  private faces = {} as Record<FaceName, HTMLImageElement>;
  private tiles = buildTiles();
  private sky: CanvasGradient;
  private level!: Level;
  private p!: Body;
  private enemies: Enemy[] = [];
  private coins: { x: number; y: number; got: boolean }[] = [];
  private items: Item[] = [];
  private particles: Particle[] = [];
  private popups: Popup[] = [];
  private bumps = new Map<string, number>();

  private score = 0;
  private coinCount = 0;
  private lives = 3;
  private time = START_TIME;
  private timeAcc = 0;
  private best = 0;
  private playTicks = 0;
  private shield = false;
  private invuln = 0;
  private hurtTimer = 0;
  private happyTimer = 0;
  private facing = 1;
  private coyote = 0;
  private jumpBuf = 0;
  private prevJump = false;
  private walk = 0;
  private deathTimer = 0;
  private slideTimer = 0;
  private flagY = 0;
  private checkX = 0;
  private cam = 0;
  private tick = 0;
  private raf = 0;
  private last = 0;
  private acc = 0;
  private lastHud = '';
  private clouds = Array.from({ length: 14 }, (_, i) => ({ x: i * 230 + 40, y: 30 + ((i * 53) % 90), s: 0.8 + ((i * 7) % 5) / 8 }));
  private hills = Array.from({ length: 12 }, (_, i) => ({ x: i * 420 + 60, w: 180 + ((i * 41) % 120), h: 50 + ((i * 29) % 50) }));
  private onVisibility = () => {
    if (document.hidden && this.status === 'playing') this.pause();
  };

  private onHud: (h: Hud) => void;
  private canvas: HTMLCanvasElement;

  /** Fit the world to the screen: keep full height, widen/narrow the visible width to match the aspect ratio. */
  resize(aspect: number) {
    const w = Math.round(Math.min(1000, Math.max(480, VH * aspect)));
    if (w === VW) return;
    setViewWidth(w);
    this.canvas.width = VW * RES;
    this.canvas.height = VH * RES;
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'high';
    this.cam = Math.min(this.cam, Math.max(0, COLS * TS - VW));
  }

  constructor(canvas: HTMLCanvasElement, onHud: (h: Hud) => void) {
    this.onHud = onHud;
    this.canvas = canvas;
    canvas.width = VW * RES;
    canvas.height = VH * RES;
    this.ctx = canvas.getContext('2d')!;
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'high';
    this.sky = this.ctx.createLinearGradient(0, 0, 0, VH);
    this.sky.addColorStop(0, '#4a86e8');
    this.sky.addColorStop(0.7, '#8fcbff');
    this.sky.addColorStop(1, '#cdeeff');
    for (const n of FACE_NAMES) {
      const img = new Image();
      img.src = `${import.meta.env.BASE_URL}faces/${n}.png`;
      this.faces[n] = img;
    }
    try {
      this.best = Number(localStorage.getItem(BEST_KEY)) || 0;
    } catch {
      this.best = 0;
    }
    this.resetWorld();
    document.addEventListener('visibilitychange', this.onVisibility);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.sfx.stopMusic();
  }

  // ---------- lifecycle ----------
  private resetWorld() {
    this.level = buildLevel();
    this.coins = this.level.coins.map((c) => ({ ...c, got: false }));
    this.enemies = this.level.enemies.map((c) => ({
      x: c * TS + 2,
      y: 9 * TS - 26,
      w: 28,
      h: 26,
      vx: -0.8,
      vy: 0,
      onGround: true,
      alive: true,
      squish: 0,
    }));
    this.items = [];
    this.particles = [];
    this.popups = [];
    this.bumps.clear();
    this.checkX = this.level.checkpoints[0];
    this.placePlayer();
    this.cam = 0;
  }

  private placePlayer() {
    this.p = { x: this.checkX, y: 9 * TS - 42, w: 24, h: 42, vx: 0, vy: 0, onGround: true };
    this.facing = 1;
  }

  start() {
    this.sfx.unlock();
    bumpStat('games');
    this.score = 0;
    this.coinCount = 0;
    this.lives = 3;
    this.time = START_TIME;
    this.timeAcc = 0;
    this.shield = false;
    this.invuln = 0;
    this.hurtTimer = 0;
    this.happyTimer = 0;
    this.resetWorld();
    this.status = 'playing';
    this.sfx.stopMusic();
    this.sfx.startMusic();
    this.emit();
  }

  pause() {
    if (this.status !== 'playing') return;
    this.status = 'paused';
    this.sfx.stopMusic();
    this.emit();
  }

  resume() {
    if (this.status !== 'paused') return;
    this.status = 'playing';
    this.sfx.unlock();
    this.sfx.startMusic();
    this.emit();
  }

  togglePause() {
    if (this.status === 'playing') this.pause();
    else if (this.status === 'paused') this.resume();
  }

  get bestScore() {
    return this.best;
  }

  resetBest() {
    this.best = 0;
    this.emit(true);
  }

  setMuted(m: boolean) {
    this.sfx.setMuted(m);
  }

  private emit(force = false) {
    const h: Hud = {
      score: this.score,
      coins: this.coinCount,
      lives: this.lives,
      time: Math.max(0, Math.ceil(this.time)),
      status: this.status,
      best: this.best,
      shield: this.shield,
    };
    const s = JSON.stringify(h);
    if (force || s !== this.lastHud) {
      this.lastHud = s;
      this.onHud(h);
    }
  }

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    this.acc += Math.min(100, now - this.last);
    this.last = now;
    while (this.acc >= 1000 / 60) {
      if (this.status === 'playing' && ++this.playTicks >= 60) {
        this.playTicks = 0;
        bumpStat('playSeconds');
      }
      this.step();
      this.acc -= 1000 / 60;
    }
    this.render();
    this.emit();
  };

  // ---------- simulation ----------
  private solid(tx: number, ty: number) {
    if (tx < 0 || tx >= COLS) return true;
    if (ty < 0 || ty >= ROWS) return false;
    return this.level.tiles[ty][tx] !== T.EMPTY;
  }

  private moveX(b: Body) {
    b.x += b.vx;
    const top = Math.floor(b.y / TS);
    const bot = Math.floor((b.y + b.h - 0.01) / TS);
    let hit = false;
    if (b.vx > 0) {
      const tx = Math.floor((b.x + b.w - 0.01) / TS);
      for (let ty = top; ty <= bot; ty++)
        if (this.solid(tx, ty)) {
          b.x = tx * TS - b.w;
          b.vx = 0;
          hit = true;
          break;
        }
    } else if (b.vx < 0) {
      const tx = Math.floor(b.x / TS);
      for (let ty = top; ty <= bot; ty++)
        if (this.solid(tx, ty)) {
          b.x = (tx + 1) * TS;
          b.vx = 0;
          hit = true;
          break;
        }
    }
    return hit;
  }

  private moveY(b: Body): { tx: number; ty: number } | null {
    b.y += b.vy;
    b.onGround = false;
    const l = Math.floor(b.x / TS);
    const r = Math.floor((b.x + b.w - 0.01) / TS);
    if (b.vy > 0) {
      const ty = Math.floor((b.y + b.h) / TS);
      for (let tx = l; tx <= r; tx++)
        if (this.solid(tx, ty)) {
          b.y = ty * TS - b.h;
          b.vy = 0;
          b.onGround = true;
          break;
        }
    } else if (b.vy < 0) {
      const ty = Math.floor(b.y / TS);
      let best = -1;
      let bestD = 1e9;
      const cx = (b.x + b.w / 2) / TS;
      for (let tx = l; tx <= r; tx++)
        if (this.solid(tx, ty)) {
          const d = Math.abs(tx + 0.5 - cx);
          if (d < bestD) {
            bestD = d;
            best = tx;
          }
        }
      if (best >= 0) {
        b.y = (ty + 1) * TS;
        b.vy = 0;
        return { tx: best, ty };
      }
    }
    return null;
  }

  private step() {
    this.tick++;
    this.updateFx();
    switch (this.status) {
      case 'title':
      case 'paused':
      case 'gameover':
      case 'won':
        return;
      case 'dying':
        return this.updateDying();
      case 'sliding':
        return this.updateSliding();
    }

    this.updatePlayer();
    this.updateEnemies();
    this.updateItems();
    if (this.status !== 'playing') return;

    this.timeAcc += 1 / 60;
    if (this.timeAcc >= 1) {
      this.timeAcc -= 1;
      this.time -= 1;
      if (this.time <= 0) this.kill();
    }
    if (this.p.x > this.level.checkpoints[1] + 40) this.checkX = this.level.checkpoints[1];
    const target = Math.min(Math.max(0, this.p.x + this.p.w / 2 - VW * 0.4), COLS * TS - VW);
    this.cam += (target - this.cam) * 0.15;
  }

  private updatePlayer() {
    const p = this.p;
    const dir = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);
    const max = this.input.run ? 4.3 : 2.9;
    if (dir) this.facing = dir;
    p.vx = approach(p.vx, dir * max, p.onGround ? (dir ? 0.32 : 0.45) : 0.2);

    if (this.input.jump && !this.prevJump) this.jumpBuf = 8;
    this.prevJump = this.input.jump;
    if (this.jumpBuf > 0) this.jumpBuf--;
    this.coyote = p.onGround ? 7 : Math.max(0, this.coyote - 1);
    if (this.jumpBuf > 0 && this.coyote > 0) {
      p.vy = -12.2 - Math.abs(p.vx) * 0.25;
      this.jumpBuf = 0;
      this.coyote = 0;
      p.onGround = false;
      this.sfx.play('jump');
    }
    const g = p.vy < 0 && !this.input.jump ? GRAVITY * 2.2 : GRAVITY;
    p.vy = Math.min(12, p.vy + g);

    this.moveX(p);
    if (p.x < 0) p.x = 0;
    const wasAir = !p.onGround;
    const head = this.moveY(p);
    if (head) this.hitBlock(head.tx, head.ty);
    if (wasAir && p.onGround) this.burst(p.x + p.w / 2, p.y + p.h, '#e8d9b8', 4, 'spark');

    if (p.onGround) this.walk += Math.abs(p.vx) * 0.12;
    if (this.invuln > 0) this.invuln--;
    if (this.hurtTimer > 0) this.hurtTimer--;
    if (this.happyTimer > 0) this.happyTimer--;

    if (p.y > VH + 40) return this.kill();

    // flag pole
    const fx = this.level.flagX;
    if (p.x + p.w > fx - 2 && p.x < fx + 6 && p.y + p.h > 3 * TS && p.y < 8 * TS) this.startSlide();
  }

  private startSlide() {
    const p = this.p;
    const height = Math.max(0, Math.min(1, 1 - (p.y - 3 * TS) / (5 * TS)));
    const bonus = Math.round((height * 4000 + 400) / 100) * 100;
    this.addScore(bonus, p.x, p.y);
    this.status = 'sliding';
    this.slideTimer = 0;
    this.flagY = 3 * TS + 8;
    p.x = this.level.flagX - p.w + 3;
    p.vx = 0;
    p.vy = 0;
    this.sfx.stopMusic();
    this.sfx.play('win');
  }

  private updateSliding() {
    const p = this.p;
    this.slideTimer++;
    if (p.y + p.h < 9 * TS) {
      p.y = Math.min(9 * TS - p.h, p.y + 3);
      this.flagY = Math.min(8 * TS - 20, this.flagY + 3);
    } else if (this.slideTimer > 100) {
      const bonus = this.time * 10;
      this.score += bonus;
      this.time = 0;
      if (this.score > this.best) {
        this.best = this.score;
        try {
          localStorage.setItem(BEST_KEY, String(this.best));
        } catch {
          /* ignore */
        }
      }
      this.status = 'won';
      bumpStat('wins');
      this.emit();
    }
    const target = Math.min(Math.max(0, p.x - VW * 0.4), COLS * TS - VW);
    this.cam += (target - this.cam) * 0.1;
  }

  private kill() {
    if (this.status !== 'playing') return;
    this.status = 'dying';
    bumpStat('deaths');
    this.deathTimer = 0;
    this.p.vy = -11;
    this.p.vx = 0;
    this.shield = false;
    this.sfx.stopMusic();
    this.sfx.play('die');
  }

  private updateDying() {
    const p = this.p;
    this.deathTimer++;
    if (this.deathTimer > 20) {
      p.vy += 0.5;
      p.y += p.vy;
    }
    if (this.deathTimer > 110) {
      this.lives--;
      if (this.lives <= 0) {
        this.status = 'gameover';
        if (this.score > this.best) {
          this.best = this.score;
          try {
            localStorage.setItem(BEST_KEY, String(this.best));
          } catch {
            /* ignore */
          }
        }
      } else {
        this.placePlayer();
        for (const e of this.enemies) if (Math.abs(e.x - this.p.x) < 260) e.alive = false;
        this.time = START_TIME;
        this.timeAcc = 0;
        this.invuln = 120;
        this.cam = Math.max(0, this.p.x - VW * 0.4);
        this.status = 'playing';
        this.sfx.startMusic();
      }
      this.emit();
    }
  }

  private hurt() {
    if (this.invuln > 0 || this.status !== 'playing') return;
    if (this.shield) {
      this.shield = false;
      this.invuln = 100;
      this.hurtTimer = 45;
      this.sfx.play('hurt');
    } else this.kill();
  }

  private updateEnemies() {
    const p = this.p;
    for (const e of this.enemies) {
      if (e.squish > 0) {
        e.squish--;
        continue;
      }
      if (!e.alive) continue;
      if (e.x > this.cam + VW + 200 || e.x < this.cam - 300) continue;
      e.vy = Math.min(12, e.vy + GRAVITY);
      if (this.moveX(e)) e.vx = -e.vx;
      this.moveY(e);
      if (e.onGround) {
        const aheadX = e.vx > 0 ? e.x + e.w + 2 : e.x - 2;
        if (!this.solid(Math.floor(aheadX / TS), Math.floor((e.y + e.h + 2) / TS))) e.vx = -e.vx;
      }
      if (e.y > VH + 64) e.alive = false;
      if (!e.alive || this.status !== 'playing') continue;
      if (rect(p, e)) {
        const prevBottom = p.y + p.h - p.vy;
        if (p.vy > 0 && prevBottom <= e.y + 14) {
          e.alive = false;
          e.squish = 24;
          p.vy = this.input.jump ? -11 : -7.5;
          this.happyTimer = 45;
          this.addScore(100, e.x, e.y);
          this.burst(e.x + e.w / 2, e.y + e.h / 2, '#f3c25b', 8, 'spark');
          this.sfx.play('stomp');
          bumpStat('stomps');
        } else this.hurt();
      }
    }
  }

  private updateItems() {
    const p = this.p;
    for (const c of this.coins) {
      if (c.got) continue;
      if (Math.abs(c.x - (p.x + p.w / 2)) < 18 && Math.abs(c.y - (p.y + p.h / 2)) < 28) {
        c.got = true;
        this.coinCount++;
        bumpStat('coins');
        this.happyTimer = 30;
        this.addScore(100, c.x - 10, c.y - 10);
        this.sfx.play('coin');
      }
    }
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      if (it.rise < 26) it.rise += 1.5;
      const box: Body = { x: it.x, y: it.y - it.rise, w: 26, h: 26, vx: 0, vy: 0, onGround: true };
      if (rect(p, box)) {
        this.items.splice(i, 1);
        this.shield = true;
        this.happyTimer = 60;
        this.addScore(1000, it.x, it.y - 30);
        this.sfx.play('power');
      }
    }
    for (const [k, v] of this.bumps) {
      if (v <= 1) this.bumps.delete(k);
      else this.bumps.set(k, v - 1);
    }
  }

  private hitBlock(tx: number, ty: number) {
    const lv = this.level;
    const t = lv.tiles[ty][tx];
    const key = `${tx},${ty}`;
    if (t === T.Q) {
      lv.tiles[ty][tx] = T.USED;
      this.bumps.set(key, 10);
      const c = lv.contents.get(key);
      if (c === 'laddoo') {
        this.items.push({ x: tx * TS + 3, y: ty * TS, rise: 0 });
        this.sfx.play('bump');
      } else {
        this.coinCount++;
        bumpStat('coins');
        this.addScore(200, tx * TS, ty * TS - 8);
        this.particles.push({ x: tx * TS + 16, y: ty * TS - 4, vx: 0, vy: -9, life: 36, max: 36, color: '#ffd23f', size: 7, kind: 'coin' });
        this.sfx.play('coin');
      }
      this.stompAbove(tx, ty);
    } else if (t === T.BRICK) {
      lv.tiles[ty][tx] = T.EMPTY;
      this.addScore(50, tx * TS, ty * TS);
      for (let i = 0; i < 6; i++)
        this.particles.push({
          x: tx * TS + 16, y: ty * TS + 16,
          vx: (i % 3 - 1) * 2.2 + (Math.random() - 0.5), vy: -6 - Math.random() * 3,
          life: 50, max: 50, color: '#c75a2a', size: 6, kind: 'debris',
        });
      this.sfx.play('break');
      this.stompAbove(tx, ty);
    } else this.sfx.play('bump');
  }

  private stompAbove(tx: number, ty: number) {
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (e.x + e.w > tx * TS && e.x < (tx + 1) * TS && Math.abs(e.y + e.h - ty * TS) < 6) {
        e.alive = false;
        e.squish = 24;
        this.addScore(100, e.x, e.y);
      }
    }
  }

  private addScore(n: number, x: number, y: number) {
    this.score += n;
    this.popups.push({ x, y, text: String(n), life: 50 });
  }

  private burst(x: number, y: number, color: string, n: number, kind: Particle['kind']) {
    for (let i = 0; i < n; i++)
      this.particles.push({
        x, y, vx: (Math.random() - 0.5) * 4, vy: -Math.random() * 3 - 0.5,
        life: 24, max: 24, color, size: 3, kind,
      });
  }

  private updateFx() {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const q = this.particles[i];
      q.x += q.vx;
      q.y += q.vy;
      q.vy += q.kind === 'coin' ? 0.55 : 0.4;
      if (--q.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.popups.length - 1; i >= 0; i--) {
      this.popups[i].y -= 0.6;
      if (--this.popups[i].life <= 0) this.popups.splice(i, 1);
    }
  }

  // ---------- rendering ----------
  private faceFor(): FaceName {
    if (this.status === 'dying' || this.status === 'gameover' || this.hurtTimer > 0) return 'lose';
    if (this.status === 'sliding' || this.status === 'won') return 'win';
    const p = this.p;
    if (!p.onGround) return 'jump';
    if (this.happyTimer > 0) return 'happy';
    for (const e of this.enemies)
      if (e.alive && Math.abs(e.x - p.x) < 120 && Math.abs(e.y - p.y) < 80) return 'smirk';
    if (Math.abs(p.vx) > 3.6) return 'happy';
    return 'idle';
  }

  private render() {
    const c = this.ctx;
    const cam = Math.round(this.cam * RES) / RES;
    c.setTransform(RES, 0, 0, RES, 0, 0);
    c.fillStyle = this.sky;
    c.fillRect(0, 0, VW, VH);

    // far hills + clouds (parallax)
    c.fillStyle = '#8fd48a';
    for (const h of this.hills) {
      const x = h.x - cam * 0.35;
      if (x < -300 || x > VW + 300) continue;
      c.beginPath();
      c.ellipse(x + h.w / 2, 9 * TS, h.w / 2, h.h * 1.4, 0, Math.PI, 0);
      c.fill();
    }
    c.fillStyle = '#6cc46a';
    for (const h of this.hills) {
      const x = h.x + 210 - cam * 0.55;
      if (x < -300 || x > VW + 300) continue;
      c.beginPath();
      c.ellipse(x + h.w / 3, 9 * TS, h.w / 3, h.h, 0, Math.PI, 0);
      c.fill();
    }
    c.fillStyle = 'rgba(255,255,255,0.92)';
    for (const cl of this.clouds) {
      const x = cl.x - cam * 0.25;
      if (x < -120 || x > VW + 120) continue;
      c.beginPath();
      c.ellipse(x, cl.y, 28 * cl.s, 13 * cl.s, 0, 0, Math.PI * 2);
      c.ellipse(x + 22 * cl.s, cl.y + 3, 24 * cl.s, 11 * cl.s, 0, 0, Math.PI * 2);
      c.ellipse(x - 22 * cl.s, cl.y + 4, 22 * cl.s, 10 * cl.s, 0, 0, Math.PI * 2);
      c.fill();
    }

    c.save();
    c.translate(-cam, 0);
    this.drawTiles(cam);
    this.drawFlagAndCastle();
    this.drawCoins();
    this.drawItems();
    for (const e of this.enemies) this.drawEnemy(e);
    this.drawPlayer();
    this.drawFx();
    c.restore();
  }

  private drawTiles(cam: number) {
    const c = this.ctx;
    const x0 = Math.max(0, Math.floor(cam / TS));
    const x1 = Math.min(COLS - 1, x0 + Math.ceil(VW / TS) + 1);
    const tl = this.tiles;
    for (let ty = 0; ty < ROWS; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const t = this.level.tiles[ty][tx];
        if (t === T.EMPTY) continue;
        let img: HTMLCanvasElement;
        switch (t) {
          case T.GROUND:
            img = this.level.tiles[ty - 1]?.[tx] === T.GROUND ? tl.dirt : tl.grass;
            break;
          case T.BRICK: img = tl.brick; break;
          case T.Q: img = tl.q; break;
          case T.USED: img = tl.used; break;
          case T.PTL: img = tl.ptl; break;
          case T.PTR: img = tl.ptr; break;
          case T.PL: img = tl.pl; break;
          case T.PR: img = tl.pr; break;
          default: img = tl.hard;
        }
        const b = this.bumps.get(`${tx},${ty}`);
        const off = b ? -Math.sin((b / 10) * Math.PI) * 8 : 0;
        c.drawImage(img, tx * TS, ty * TS + off, TS, TS);
      }
    }
  }

  private drawFlagAndCastle() {
    const c = this.ctx;
    const fx = this.level.flagX;
    c.fillStyle = '#e6eef2';
    c.fillRect(fx - 2, 3 * TS, 4, 5 * TS);
    c.fillStyle = '#ffd23f';
    c.beginPath();
    c.arc(fx, 3 * TS - 3, 6, 0, Math.PI * 2);
    c.fill();
    const fy = this.status === 'sliding' || this.status === 'won' ? this.flagY : 3 * TS + 8;
    c.fillStyle = '#e63946';
    c.beginPath();
    c.moveTo(fx - 2, fy);
    c.lineTo(fx - 34, fy + 12);
    c.lineTo(fx - 2, fy + 24);
    c.fill();
    c.fillStyle = '#fff';
    c.beginPath();
    c.arc(fx - 14, fy + 12, 4, 0, Math.PI * 2);
    c.fill();
    // castle
    const cx = 172 * TS;
    const gy = 9 * TS;
    c.fillStyle = '#b5543a';
    c.fillRect(cx, gy - 96, 104, 96);
    c.fillStyle = '#8f3d28';
    for (let i = 0; i < 4; i++) c.fillRect(cx + i * 28 - 2, gy - 112, 18, 16);
    c.fillStyle = '#2a1a14';
    c.beginPath();
    c.moveTo(cx + 36, gy);
    c.lineTo(cx + 36, gy - 30);
    c.arc(cx + 52, gy - 30, 16, Math.PI, 0);
    c.lineTo(cx + 68, gy);
    c.fill();
    c.fillRect(cx + 14, gy - 74, 12, 16);
    c.fillRect(cx + 78, gy - 74, 12, 16);
  }

  private drawCoins() {
    const c = this.ctx;
    for (const co of this.coins) {
      if (co.got) continue;
      const w = Math.abs(Math.cos(this.tick * 0.08 + co.x * 0.01)) * 7 + 2;
      c.fillStyle = '#c98a00';
      c.beginPath();
      c.ellipse(co.x, co.y, w + 1.5, 10.5, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#ffd23f';
      c.beginPath();
      c.ellipse(co.x, co.y, w, 9, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#fff0a0';
      c.fillRect(co.x - 1, co.y - 5, 2, 8);
    }
  }

  private drawItems() {
    const c = this.ctx;
    for (const it of this.items) {
      const cx = it.x + 13;
      const cy = it.y - it.rise + 13;
      const g = c.createRadialGradient(cx - 4, cy - 4, 2, cx, cy, 14);
      g.addColorStop(0, '#ffd45a');
      g.addColorStop(1, '#e07b00');
      c.fillStyle = g;
      c.beginPath();
      c.arc(cx, cy, 13, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#b25800';
      for (const [dx, dy] of [[-5, -3], [4, -5], [0, 4], [-6, 5], [7, 3]]) c.fillRect(cx + dx, cy + dy, 2, 2);
    }
  }

  private drawEnemy(e: Enemy) {
    if (!e.alive && e.squish <= 0) return;
    const c = this.ctx;
    const sq = e.alive ? 1 : 0.3;
    const h = e.h * sq;
    const y = e.y + e.h - h;
    const cx = e.x + e.w / 2;
    // feet
    if (e.alive) {
      const ph = Math.floor(this.tick / 8) % 2;
      c.fillStyle = '#4a2a10';
      c.beginPath();
      c.ellipse(e.x + 7 + (ph ? 2 : 0), e.y + e.h - 2, 6, 3.5, 0, 0, Math.PI * 2);
      c.ellipse(e.x + e.w - 7 - (ph ? 2 : 0), e.y + e.h - 2, 6, 3.5, 0, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = '#e0a43a';
    c.strokeStyle = '#8a4f0e';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(cx, y);
    c.lineTo(e.x + e.w, y + h - 3);
    c.quadraticCurveTo(cx, y + h + 1, e.x, y + h - 3);
    c.closePath();
    c.fill();
    c.stroke();
    if (!e.alive) return;
    c.fillStyle = '#f2c46b';
    c.beginPath();
    c.moveTo(cx, y + 3);
    c.lineTo(cx + 6, y + 12);
    c.lineTo(cx - 6, y + 12);
    c.fill();
    c.fillStyle = '#fff';
    c.fillRect(cx - 7, y + 12, 5, 6);
    c.fillRect(cx + 2, y + 12, 5, 6);
    c.fillStyle = '#111';
    const d = e.vx > 0 ? 2 : 0;
    c.fillRect(cx - 6 + d, y + 14, 2, 4);
    c.fillRect(cx + 3 + d, y + 14, 2, 4);
    c.strokeStyle = '#4a2a10';
    c.beginPath();
    c.moveTo(cx - 8, y + 10);
    c.lineTo(cx - 1, y + 13);
    c.moveTo(cx + 8, y + 10);
    c.lineTo(cx + 1, y + 13);
    c.stroke();
  }

  private drawPlayer() {
    const c = this.ctx;
    const p = this.p;
    if (this.invuln > 0 && Math.floor(this.tick / 4) % 2 === 0 && this.status === 'playing') return;
    const cx = Math.round(p.x + p.w / 2);
    const dying = this.status === 'dying';
    const bottom = p.y + p.h;
    const moving = p.onGround && Math.abs(p.vx) > 0.3;
    const step = moving ? Math.sin(this.walk * 2) : 0;

    // body
    c.save();
    c.translate(cx, 0);
    c.scale(this.facing, 1);
    // boots
    c.fillStyle = '#5b3414';
    const air = !p.onGround;
    const lf = air ? -3 : step * 4;
    const rf = air ? 3 : -step * 4;
    c.fillRect(-10 + lf, bottom - 6, 9, 6);
    c.fillRect(1 + rf, bottom - 6, 9, 6);
    // torso
    c.fillStyle = '#e63946';
    c.fillRect(-9, bottom - 15, 18, 10);
    c.fillStyle = '#2a5bd7';
    c.fillRect(-8, bottom - 13, 16, 10);
    c.fillRect(-7, bottom - 16, 4, 5);
    c.fillRect(3, bottom - 16, 4, 5);
    c.fillStyle = '#ffd23f';
    c.fillRect(-6, bottom - 15, 2, 2);
    c.fillRect(4, bottom - 15, 2, 2);
    // arms + gloves
    const sw = air ? -5 : step * 3;
    c.fillStyle = '#e63946';
    c.fillRect(-13, bottom - 16 + (air ? -3 : 0), 5, 8);
    c.fillRect(8, bottom - 16 + (air ? -3 : 0), 5, 8);
    c.fillStyle = '#fff';
    c.beginPath();
    c.arc(-11, bottom - 7 + sw * 0.3 + (air ? -4 : 0), 3.5, 0, Math.PI * 2);
    c.arc(11, bottom - 7 - sw * 0.3 + (air ? -4 : 0), 3.5, 0, Math.PI * 2);
    c.fill();
    c.restore();

    // head
    const bob = moving ? Math.abs(Math.sin(this.walk * 2)) * -1.5 : 0;
    const hy = p.y + 16 + bob;
    c.save();
    c.translate(cx, hy);
    c.rotate(dying ? this.deathTimer * 0.12 : p.vx * 0.025);
    if (this.shield) {
      c.strokeStyle = `rgba(80,220,255,${0.55 + 0.3 * Math.sin(this.tick * 0.2)})`;
      c.lineWidth = 3;
      c.beginPath();
      c.arc(0, 8, 28, 0, Math.PI * 2);
      c.stroke();
    }
    const img = this.faces[this.faceFor()];
    c.save();
    c.beginPath();
    c.arc(0, 0, 17, 0, Math.PI * 2);
    c.clip();
    if (img.complete && img.naturalWidth) c.drawImage(img, -17, -17, 34, 34);
    else {
      c.fillStyle = '#e0ac84';
      c.fillRect(-17, -17, 34, 34);
    }
    c.restore();
    c.strokeStyle = '#1b1b1b';
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(0, 0, 17, 0, Math.PI * 2);
    c.stroke();
    // cap
    c.fillStyle = '#e63946';
    c.beginPath();
    c.arc(0, 0, 18, Math.PI * 1.17, Math.PI * 1.83);
    c.closePath();
    c.fill();
    c.strokeStyle = '#8f1d27';
    c.lineWidth = 1.2;
    c.stroke();
    c.fillStyle = '#c42f3b';
    c.beginPath();
    c.ellipse(this.facing * 10, -9, 9, 3, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  private drawFx() {
    const c = this.ctx;
    for (const q of this.particles) {
      c.globalAlpha = Math.min(1, q.life / (q.max * 0.5));
      if (q.kind === 'coin') {
        c.fillStyle = '#ffd23f';
        c.beginPath();
        c.ellipse(q.x, q.y, 4 + Math.abs(Math.cos(q.life * 0.5)) * 3, 8, 0, 0, Math.PI * 2);
        c.fill();
      } else {
        c.fillStyle = q.color;
        c.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size);
      }
    }
    c.globalAlpha = 1;
    c.font = 'bold 12px Arial';
    c.textAlign = 'center';
    c.lineWidth = 3;
    for (const t of this.popups) {
      c.globalAlpha = Math.min(1, t.life / 20);
      c.strokeStyle = '#1b1b1b';
      c.strokeText(t.text, t.x + 12, t.y);
      c.fillStyle = '#fff';
      c.fillText(t.text, t.x + 12, t.y);
    }
    c.globalAlpha = 1;
  }
}
