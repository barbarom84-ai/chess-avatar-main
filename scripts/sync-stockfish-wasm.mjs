/**
 * Download Stockfish.js 19 lite (single-threaded) into public/.
 *
 *   node scripts/sync-stockfish-wasm.mjs
 *
 * Uses the nmrugg/stockfish.js GitHub release (not the full ~94 MB NNUE build).
 */
import { createWriteStream } from "node:fs";
import { mkdir, rename, unlink } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "public");
const VERSION = "19.0.1";
const TAG = `v${VERSION}`;
const BASE =
  `https://github.com/nmrugg/stockfish.js/releases/download/${TAG}`;

const FILES = [
  "stockfish-19-lite-single.js",
  "stockfish-19-lite-single.wasm",
];

async function download(url, dest) {
  const res = await fetch(url);
  if (!res.ok || !res.body) {
    throw new Error(`Download failed ${res.status}: ${url}`);
  }
  const tmp = `${dest}.tmp`;
  await pipeline(res.body, createWriteStream(tmp));
  await rename(tmp, dest);
}

await mkdir(OUT_DIR, { recursive: true });

for (const name of FILES) {
  const url = `${BASE}/${name}`;
  const dest = path.join(OUT_DIR, name);
  console.log(`Fetching ${url}`);
  try {
    await download(url, dest);
  } catch (err) {
    try {
      await unlink(`${dest}.tmp`);
    } catch {
      // ignore
    }
    throw err;
  }
  console.log(`Wrote public/${name}`);
}

console.log(`Stockfish ${VERSION} lite-single synced.`);
