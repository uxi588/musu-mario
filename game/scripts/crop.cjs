const sharp = require('sharp');
const d = '../char/';
const jobs = [
  ['idle',  'WhatsApp Image 2026-12-09 at 8.41.08 PM (1).jpeg', 190, 280, 310],
  ['win',   'WhatsApp Image 2026-12-09 at 8.41.05 PM.jpeg',     150, 240, 397],
  ['lose',  'WhatsApp Image 2026-12-09 at 8.41.10 PM.jpeg', 1290, 1260, 1030],
  ['jump',  'WhatsApp Image 2026-12-09 at 8.41.07 PM.jpeg',     300, 130, 440],
  ['smirk', 'WhatsApp Image 2026-12-09 at 8.41.08 PM (2).jpeg', 365, 650, 300],
  ['happy', 'WhatsApp Image 2026-12-09 at 8.41.08 PM.jpeg',     390, 130, 400],
];
const S = 256;
const mask = Buffer.from(`<svg width="${S}" height="${S}"><circle cx="${S/2}" cy="${S/2}" r="${S/2}"/></svg>`);
(async () => {
  for (const [n, f, l, t, s] of jobs) {
    await sharp(d + f).extract({ left: l, top: t, width: s, height: s }).resize(S, S)
      .composite([{ input: mask, blend: 'dest-in' }]).png().toFile(`public/faces/${n}.png`);
    console.log('ok', n);
  }
  // contact sheet for review
  await sharp({ create: { width: S*6, height: S, channels: 4, background: '#6b8cff' } })
    .composite(await Promise.all(jobs.map(async ([n], i) => ({ input: await sharp(`public/faces/${n}.png`).toBuffer(), left: i*S, top: 0 }))))
    .png().toFile('scripts/sheet.png');
})();
