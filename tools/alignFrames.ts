// Aligns sliced frames of a wide unit (e.g. a quadruped) so clips don't jump when they switch.
// Each (clip, dir) is scaled so its median figure height equals `body` pixels, and every frame is
// re-centered on the figure's horizontal center of mass (a thin tail barely moves it), feet at the
// bottom. All frames share one height with headroom for rearing poses, so the renderer must scale
// the unit by `body`, not by the texture height (`bodyH` in src/assets/manifest.ts).
// Usage: node tools/alignFrames.ts <unit> <inDir> <outDir> [body=200]
import { mkdirSync, readdirSync } from 'node:fs';
import sharp from 'sharp';

const [unit, inDir, outDir, bodyArg] = process.argv.slice(2);
if (!unit || !inDir || !outDir) {
  console.error('Usage: node tools/alignFrames.ts <unit> <inDir> <outDir> [body=200]');
  process.exit(1);
}
const body = Number(bodyArg ?? 200);
const NAME = new RegExp(`^${unit}_([a-z]+)_(\\d)_(\\d+)\\.png$`);

const frames = await Promise.all(
  readdirSync(inDir)
    .filter((f) => NAME.test(f))
    .map(async (file) => {
      const [, clip, dir] = NAME.exec(file) as RegExpExecArray;
      const { data, info } = await sharp(`${inDir}/${file}`)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      let top = info.height;
      let bottom = -1;
      let sumX = 0;
      let n = 0;
      for (let y = 0; y < info.height; y++) {
        for (let x = 0; x < info.width; x++) {
          if (data[(y * info.width + x) * 4 + 3] <= 127) continue;
          top = Math.min(top, y);
          bottom = Math.max(bottom, y);
          sumX += x;
          n++;
        }
      }
      if (n === 0) throw new Error(`${file}: empty frame`);
      return { file, group: `${clip}_${dir}`, top, bottom, cx: sumX / n, w: info.width };
    }),
);
if (!frames.length) throw new Error(`${inDir}: no ${unit}_*.png frames`);

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2;
};
const scaleOf = new Map<string, number>();
for (const group of new Set(frames.map((f) => f.group))) {
  const hs = frames.filter((f) => f.group === group).map((f) => f.bottom - f.top + 1);
  scaleOf.set(group, body / median(hs));
}
const height = Math.ceil(
  Math.max(...frames.map((f) => (f.bottom - f.top + 1) * (scaleOf.get(f.group) as number))),
);

mkdirSync(outDir, { recursive: true });
for (const f of frames) {
  const k = scaleOf.get(f.group) as number;
  const h = f.bottom - f.top + 1;
  const scaled = await sharp(`${inDir}/${f.file}`)
    .extract({ left: 0, top: f.top, width: f.w, height: h })
    .resize({ width: Math.max(1, Math.round(f.w * k)), height: Math.max(1, Math.round(h * k)) })
    .png()
    .toBuffer({ resolveWithObject: true });
  const { width: sw, height: sh } = scaled.info;
  // Pad so the center of mass lands in the middle of the frame (sprites are anchored at x = 0.5).
  const cx = f.cx * k;
  const half = Math.ceil(Math.max(cx, sw - cx));
  await sharp(scaled.data)
    .extend({
      top: height - sh,
      left: Math.round(half - cx),
      right: Math.max(0, 2 * half - sw - Math.round(half - cx)),
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png()
    .toFile(`${outDir}/${f.file}`);
}
console.log(`${frames.length} frames → ${outDir}, height ${height}, body ${body}`);
