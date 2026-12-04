/**
 * Generates lightweight WebP copies of the heavy piece sets and of the knight logo.
 * Sources stay untouched; the app references the .webp outputs.
 *
 *   node scripts/optimize-piece-images.mjs
 */
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const PUBLIC = path.join(process.cwd(), "public");
/** Board squares rarely exceed ~120 CSS px; 320 px keeps pieces sharp on 2x/3x screens. */
const PIECE_MAX_PX = 320;

const HEAVY_SETS = [
  "pieces",
  "pieces/abysse",
  "pieces/chats",
  "pieces/constellation",
  "pieces/encre-jade",
  "pieces/horlogerie",
  "pieces/fireice",
  "pieces/earth-stone",
];

const LOGO_OUTPUTS = [
  { file: "knight-logo-64.webp", size: 64 },
  { file: "knight-logo-192.webp", size: 192 },
];

async function toWebp(src, dest, maxPx) {
  await sharp(src, { density: 300 })
    .resize({ width: maxPx, height: maxPx, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 86, alphaQuality: 100, effort: 6 })
    .toFile(dest);
  const [a, b] = await Promise.all([stat(src), stat(dest)]);
  return { before: a.size, after: b.size };
}

let totalBefore = 0;
let totalAfter = 0;

for (const dir of HEAVY_SETS) {
  const abs = path.join(PUBLIC, dir);
  const files = (await readdir(abs)).filter((f) => /^[wb][KQRBNP]\.(png|svg)$/.test(f));
  for (const file of files) {
    const dest = path.join(abs, file.replace(/\.(png|svg)$/, ".webp"));
    const { before, after } = await toWebp(path.join(abs, file), dest, PIECE_MAX_PX);
    totalBefore += before;
    totalAfter += after;
  }
  console.log(`${dir}: ${files.length} pieces`);
}

for (const { file, size } of LOGO_OUTPUTS) {
  await sharp(path.join(PUBLIC, "knight-logo.png"))
    .resize({ width: size, height: size, fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: 90, alphaQuality: 100 })
    .toFile(path.join(PUBLIC, file));
}
await sharp(path.join(PUBLIC, "knight-logo.png"))
  .resize({ width: 180, height: 180, fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .png({ compressionLevel: 9, palette: true })
  .toFile(path.join(process.cwd(), "app", "apple-icon.png"));
await sharp(path.join(PUBLIC, "knight-logo.png"))
  .resize({ width: 64, height: 64, fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .png({ compressionLevel: 9, palette: true })
  .toFile(path.join(process.cwd(), "app", "icon.png"));

const kb = (n) => `${Math.round(n / 1024)} KB`;
console.log(`pieces: ${kb(totalBefore)} -> ${kb(totalAfter)}`);
