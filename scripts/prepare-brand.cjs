// Resize the generated master into platform assets; never changes its design.
const Jimp = require('../mobile/node_modules/jimp-compact');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
(async () => {
  const source = await Jimp.read(path.join(root, 'assets/brand/selleros-mark-master.png'));
  await source.clone().resize(256, 256).writeAsync(path.join(root, 'web/public/selleros-mark.png'));
  await source.clone().resize(64, 64).writeAsync(path.join(root, 'web/public/favicon.png'));
  await source.clone().resize(512, 512).writeAsync(path.join(root, 'mobile/assets/selleros-mark.png'));
  const icon = new Jimp(1024, 1024, '#142329');
  icon.composite(source.clone().resize(780, 780), 122, 122);
  await icon.writeAsync(path.join(root, 'mobile/assets/icon.png'));
  const foreground = new Jimp(1024, 1024, 0x00000000);
  foreground.composite(source.clone().resize(680, 680), 172, 172);
  await foreground.writeAsync(path.join(root, 'mobile/assets/adaptive-icon.png'));
  console.log('Web, mobile, launcher and adaptive brand assets generated.');
})().catch((error) => { console.error(error.message); process.exitCode = 1; });
