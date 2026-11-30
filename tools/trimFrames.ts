// Crops all frames of a unit rendered by tools/render_sprites.py to one shared box: from the topmost
// to the bottommost opaque row of any frame, and horizontally symmetric around the frame center
// (the model origin, where sprites are anchored). Frames keep one size and pixel scale, so nothing
// jitters, while the empty margins are gone and the atlas stays small.
// Usage: node tools/trimFrames.ts <unit> <inDir> <outDir>
import { mkdirSync, readdirSync } from 'node:fs';
import sharp from 'sharp';

const [unit, inDir, outDir] = process.argv.slice(2);
if (!unit || !inDir || !outDir) {
  console.error('Usage: node tools/trimFrames.ts <unit> <inDir> <outDir>');
  process.exit(1);
}

const files = readdirSync(inDir).filter((f) =>
  new RegExp(`^${unit}_[a-z]+_\\d_\\d+\\.png$`).test(f),
);
if (!files.length) throw new Error(`${inDir}: no ${unit}_*.png frames`);

let top = Infinity;
let bottom = -1;
let half = 0;
let size = { w: 0, h: 0 };
for (const file of files) {
  const { data, info } = await sharp(`${inDir}/${file}`)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (size.w && (info.width !== size.w || info.height !== size.h)) {
    throw new Error(`${file}: frames must share one size`);
  }
  size = { w: info.width, h: info.height };
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * 4 + 3] <= 8) continue;
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      half = Math.max(half, Math.abs(x + 0.5 - info.width / 2));
    }
  }
}
if (bottom < 0) throw new Error(`${inDir}: all frames are empty`);

const w = Math.min(size.w, 2 * Math.ceil(half) + 2);
const box = { left: Math.floor((size.w - w) / 2), top, width: w, height: bottom - top + 1 };
mkdirSync(outDir, { recursive: true });
for (const file of files) {
  await sharp(`${inDir}/${file}`).extract(box).png().toFile(`${outDir}/${file}`);
}
console.log(`${files.length} frames → ${outDir}, ${box.width}×${box.height}`);
