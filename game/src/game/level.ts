export const TS = 32;
export const ROWS = 11;
export const COLS = 176;
/** Visible world width. Adjusted at runtime so the game fills the whole screen at any aspect ratio. */
export let VW = 640;
export function setViewWidth(w: number) {
  VW = w;
}
export const VH = ROWS * TS;

export const T = {
  EMPTY: 0,
  GROUND: 1,
  BRICK: 2,
  Q: 3,
  USED: 4,
  PTL: 5,
  PTR: 6,
  PL: 7,
  PR: 8,
  HARD: 9,
} as const;

export type Content = 'coin' | 'laddoo';

export interface Level {
  tiles: Uint8Array[];
  contents: Map<string, Content>;
  coins: { x: number; y: number }[];
  enemies: number[];
  flagX: number;
  checkpoints: number[];
}

export function buildLevel(): Level {
  const tiles = Array.from({ length: ROWS }, () => new Uint8Array(COLS));
  const contents = new Map<string, Content>();
  const coins: { x: number; y: number }[] = [];

  const pits: [number, number][] = [
    [40, 3], [56, 3], [70, 4], [90, 3], [112, 4], [128, 3], [146, 4],
  ];
  const isPit = (x: number) => pits.some(([s, w]) => x >= s && x < s + w);
  for (let x = 0; x < COLS; x++) {
    if (!isPit(x)) {
      tiles[9][x] = T.GROUND;
      tiles[10][x] = T.GROUND;
    }
  }

  const put = (x: number, y: number, t: number) => {
    tiles[y][x] = t;
  };
  const pipe = (x: number, h: number) => {
    for (let i = 0; i < h; i++) {
      const y = 8 - i;
      const top = i === h - 1;
      put(x, y, top ? T.PTL : T.PL);
      put(x + 1, y, top ? T.PTR : T.PR);
    }
  };
  const block = (x: number, y: number, c?: Content) => {
    if (c) {
      put(x, y, T.Q);
      contents.set(`${x},${y}`, c);
    } else put(x, y, T.BRICK);
  };
  const coinAt = (x: number, y: number) => coins.push({ x: x * TS + TS / 2, y: y * TS + TS / 2 });
  const coinRow = (x0: number, x1: number, y: number) => {
    for (let x = x0; x <= x1; x++) coinAt(x, y);
  };

  // pipes
  pipe(28, 2);
  pipe(36, 3);
  pipe(46, 2);
  pipe(84, 3);
  pipe(96, 2);
  pipe(104, 3);

  // block clusters
  block(16, 6, 'coin');
  block(20, 6);
  block(21, 6, 'laddoo');
  block(22, 6);
  block(23, 6, 'coin');
  block(24, 6);
  block(21, 3, 'coin');

  block(50, 6);
  block(51, 6, 'coin');
  block(52, 6);

  block(64, 5);
  block(65, 5, 'coin');
  block(66, 5, 'laddoo');
  block(67, 5, 'coin');
  block(68, 5);
  block(71, 6);
  block(72, 6);

  block(76, 6);
  block(77, 6, 'coin');
  block(78, 6);
  block(79, 6, 'coin');
  block(80, 6);
  block(78, 3, 'coin');

  for (let x = 100; x <= 106; x++) block(x, 3, x === 103 ? 'laddoo' : undefined);
  for (let x = 101; x <= 105; x++) block(x, 6, x === 103 ? 'coin' : undefined);

  block(118, 6);
  block(119, 6, 'coin');
  block(120, 6);
  block(121, 6, 'laddoo');
  block(122, 6);
  block(123, 6, 'coin');
  block(124, 6);

  block(135, 6);
  block(136, 6, 'coin');
  block(137, 6);
  block(138, 6, 'coin');
  block(139, 6);

  // stairs and flag
  for (let i = 0; i < 6; i++) {
    for (let h = 0; h <= i; h++) put(158 + i, 8 - h, T.HARD);
  }
  put(170, 8, T.HARD);

  // coins
  coinRow(17, 19, 5);
  coinRow(21, 23, 2);
  coinRow(60, 63, 6);
  [[70, 7], [71, 5], [72, 5], [73, 7]].forEach(([x, y]) => coinAt(x, y));
  [[90, 7], [91, 6], [92, 7]].forEach(([x, y]) => coinAt(x, y));
  [[112, 7], [113, 5], [114, 5], [115, 7]].forEach(([x, y]) => coinAt(x, y));
  coinRow(100, 106, 2);
  [[128, 7], [129, 6], [130, 7]].forEach(([x, y]) => coinAt(x, y));
  [[146, 7], [147, 5], [148, 5], [149, 7]].forEach(([x, y]) => coinAt(x, y));
  coinRow(132, 134, 7);
  coinRow(150, 154, 7);

  const enemies = [
    24, 31, 33, 43, 49, 52, 60, 64, 76, 80, 88, 93, 100, 108, 116, 120, 124, 134, 138, 150, 154,
  ];

  return { tiles, contents, coins, enemies, flagX: 170 * TS + 14, checkpoints: [2 * TS, 80 * TS] };
}
