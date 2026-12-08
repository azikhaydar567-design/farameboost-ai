// FFmpeg.wasm fayllarini node_modules dan vendor/ffmpeg papkasiga nusxalaydi.
// Brauzer cross-origin worker ga ruxsat bermagani uchun fayllar loyiha ichida turishi kerak.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'vendor', 'ffmpeg');

// [node_modules ichidagi yo‘l, vendor/ffmpeg ichidagi nom]
// 814.ffmpeg.js nomi o‘zgarmasligi kerak: UMD build worker ni shu nom bilan topadi.
const files = [
  ['@ffmpeg/ffmpeg/dist/umd/ffmpeg.js', 'ffmpeg.js'],
  ['@ffmpeg/ffmpeg/dist/umd/814.ffmpeg.js', '814.ffmpeg.js'],
  ['@ffmpeg/util/dist/umd/index.js', 'util.js'],
  ['@ffmpeg/core/dist/umd/ffmpeg-core.js', 'ffmpeg-core.js'],
  ['@ffmpeg/core/dist/umd/ffmpeg-core.wasm', 'ffmpeg-core.wasm']
];

const missing = [];
mkdirSync(outDir, { recursive: true });

for (const [from, to] of files) {
  const src = join(root, 'node_modules', from);
  if (!existsSync(src)) {
    missing.push(from);
    continue;
  }
  copyFileSync(src, join(outDir, to));
  console.log(`  ✔ ${to}`);
}

if (missing.length) {
  console.error('Quyidagi fayllar topilmadi:');
  missing.forEach((m) => console.error('  - ' + m));
  console.error('Avval `npm install` buyrug‘ini ishga tushiring.');
  process.exit(1);
}

console.log('FFmpeg fayllari vendor/ffmpeg papkasiga nusxalandi.');
