const sharp = require('sharp');
const res = 'android/app/src/main/res/';
const dens = { mdpi: [48, 108], hdpi: [72, 162], xhdpi: [96, 216], xxhdpi: [144, 324], xxxhdpi: [192, 432] };
(async () => {
  for (const [d, [icon, fg]] of Object.entries(dens)) {
    const face = (s) => sharp('public/faces/idle.png').resize(s, s).toBuffer();
    const bg = { create: { width: icon, height: icon, channels: 4, background: '#e63946' } };
    const sq = await sharp(bg).composite([{ input: await face(Math.round(icon * 0.84)), gravity: 'center' }]).png().toBuffer();
    await sharp(sq).toFile(`${res}mipmap-${d}/ic_launcher.png`);
    const rmask = Buffer.from(`<svg width="${icon}" height="${icon}"><circle cx="${icon/2}" cy="${icon/2}" r="${icon/2}"/></svg>`);
    await sharp(sq).composite([{ input: rmask, blend: 'dest-in' }]).png().toFile(`${res}mipmap-${d}/ic_launcher_round.png`);
    await sharp({ create: { width: fg, height: fg, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: await face(Math.round(fg * 0.56)), gravity: 'center' }]).png().toFile(`${res}mipmap-${d}/ic_launcher_foreground.png`);
  }
  console.log('icons ok');
})();
