// Re-compress big JPG/PNG images in public/ in place (same name and format),
// because next/image serves them unoptimized. A file is only replaced when
// the new one is smaller.
//   node scripts/compress-images.mjs [minKB=100] [maxWidth=1600]
import { readdir, readFile, writeFile, stat } from "node:fs/promises";
import { join, extname } from "node:path";
import sharp from "sharp";

const root = new URL("../public/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const minBytes = Number(process.argv[2] ?? 100) * 1024;
const maxWidth = Number(process.argv[3] ?? 1600);

async function* walk(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else yield p;
  }
}

let saved = 0;
for await (const file of walk(root)) {
  const ext = extname(file).toLowerCase();
  // WebP files are already compressed; re-encoding them saves ~1% and loses quality.
  if (![".jpg", ".jpeg", ".png"].includes(ext)) continue;
  const { size } = await stat(file);
  if (size < minBytes) continue;

  const input = await readFile(file);
  let img = sharp(input).rotate().resize({ width: maxWidth, withoutEnlargement: true });
  if (ext === ".png") img = img.png({ compressionLevel: 9, palette: true, quality: 80 });
  else img = img.jpeg({ quality: 78, mozjpeg: true });
  const out = await img.toBuffer();

  if (out.length < size) {
    await writeFile(file, out);
    saved += size - out.length;
    console.log(`${(size / 1024).toFixed(0)}K -> ${(out.length / 1024).toFixed(0)}K  ${file.slice(root.length)}`);
  }
}
console.log(`saved ${(saved / 1024).toFixed(0)}K`);
