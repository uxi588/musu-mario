const sharp = require('sharp');
(async () => {
  for (const [name, size, pad] of [['icon-192', 192, 0.84], ['icon-512', 512, 0.84], ['icon-maskable-512', 512, 0.62]]) {
    const face = await sharp('public/faces/idle.png').resize(Math.round(size * pad), Math.round(size * pad)).toBuffer();
    await sharp({ create: { width: size, height: size, channels: 4, background: '#e63946' } })
      .composite([{ input: face, gravity: 'center' }]).png().toFile(`public/icons/${name}.png`);
  }
  console.log('pwa icons ok');
})();
