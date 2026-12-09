/** Persistent player settings, lifetime stats and haptics. Everything is stored in localStorage. */

export type Sensitivity = 'low' | 'medium' | 'high';

export interface Settings {
  music: number; // 0..1
  sfx: number; // 0..1
  haptics: boolean;
  voice: boolean;
  leftHanded: boolean;
  sensitivity: Sensitivity;
  muted: boolean;
}

export interface Stats {
  games: number;
  wins: number;
  deaths: number;
  coins: number;
  stomps: number;
  playSeconds: number;
}

const SETTINGS_KEY = 'musu-mario-settings';
const STATS_KEY = 'musu-mario-stats';
const BEST_KEY = 'musu-mario-best';

const DEFAULT_SETTINGS: Settings = {
  music: 0.7,
  sfx: 1,
  haptics: true,
  voice: true,
  leftHanded: false,
  sensitivity: 'medium',
  muted: false,
};

const DEFAULT_STATS: Stats = { games: 0, wins: 0, deaths: 0, coins: 0, stomps: 0, playSeconds: 0 };

function read<T extends object>(key: string, defaults: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return { ...defaults, ...(JSON.parse(raw) as Partial<T>) };
  } catch {
    /* storage unavailable or corrupt - fall back to defaults */
  }
  return { ...defaults };
}

function write(key: string, value: object) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

/** Live, mutable singletons: read them anywhere, change them through the helpers below. */
export const settings: Settings = read(SETTINGS_KEY, DEFAULT_SETTINGS);
export const stats: Stats = read(STATS_KEY, DEFAULT_STATS);

export function saveSettings() {
  write(SETTINGS_KEY, settings);
}

export function bumpStat(key: keyof Stats, n = 1) {
  stats[key] += n;
  write(STATS_KEY, stats);
}

export function resetProgress() {
  Object.assign(stats, DEFAULT_STATS);
  write(STATS_KEY, stats);
  try {
    localStorage.removeItem(BEST_KEY);
  } catch {
    /* ignore */
  }
}

/** Touch drag distances (px) for walk / run, scaled by the sensitivity setting. */
export function dragThresholds() {
  const k = settings.sensitivity === 'high' ? 0.6 : settings.sensitivity === 'low' ? 1.5 : 1;
  return { dead: 14 * k, run: 64 * k, stick: 96 * k };
}

// ---- Haptics -------------------------------------------------------------

type Pattern = number | number[];

const PATTERNS: Record<string, Pattern> = {
  jump: 12,
  coin: 8,
  stomp: 30,
  bump: 20,
  break: [20, 20, 40],
  hurt: [60, 40, 90],
  power: [15, 25, 15, 25, 40],
  die: [120, 60, 120, 60, 320],
  win: [50, 40, 50, 40, 50, 40, 220],
};

export function buzz(name: string) {
  if (!settings.haptics) return;
  const p = PATTERNS[name];
  if (p === undefined) return;
  try {
    navigator.vibrate?.(p);
  } catch {
    /* vibration not supported */
  }
}
