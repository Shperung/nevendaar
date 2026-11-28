// Removes a pure green or magenta background (or, with `sampled`, a flat background of whatever
// color the corners have) from a render, trims and resizes it.
// Usage: node tools/keyCutout.ts <in> <out.png> [width=256] [key=green|magenta|sampled]
import sharp from 'sharp';
import { removeKeyColor, removeSampledKey, type KeyColor } from './imageUtils.ts';

const [input, output, widthArg, keyArg = 'green'] = process.argv.slice(2);
if (!input || !output || !['green', 'magenta', 'sampled'].includes(keyArg)) {
  console.error(
    'Usage: node tools/keyCutout.ts <in> <out.png> [width=256] [key=green|magenta|sampled]',
  );
  process.exit(1);
}
const width = Number(widthArg ?? 256);

const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
if (keyArg === 'sampled') removeSampledKey(data, info.width, info.height);
else removeKeyColor(data, keyArg as KeyColor);

const trimmed = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
  .trim()
  .png()
  .toBuffer();
await sharp(trimmed).resize({ width }).png().toFile(output);
console.log(`${output} written`);
