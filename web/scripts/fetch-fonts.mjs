// Tải font Be Vietnam Pro + Merriweather (Google Fonts, giấy phép OFL) dạng woff2 phân theo subset
// latin + vietnamese, rồi sinh ra src/styles/fonts.css. Chạy: node scripts/fetch-fonts.mjs
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const outDir = `${root}/public/fonts`;
const CSS_URL =
  'https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700&family=Merriweather:wght@700&display=swap';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

const css = await (await fetch(CSS_URL, { headers: { 'User-Agent': UA } })).text();
await mkdir(outDir, { recursive: true });
await mkdir(`${root}/src/styles`, { recursive: true });

const faces = [];
for (const block of css.matchAll(/\/\*\s*(\w[\w-]*)\s*\*\/\s*@font-face\s*\{([^}]+)\}/g)) {
  const [, subset, body] = block;
  if (subset !== 'latin' && subset !== 'vietnamese') continue;
  const pick = (prop) => body.match(new RegExp(`${prop}:\\s*([^;]+);`))?.[1].trim();
  const family = pick('font-family').replace(/["']/g, '');
  const weight = pick('font-weight');
  const url = pick('src').match(/url\(([^)]+)\)/)[1].replace(/["']/g, '');
  const range = pick('unicode-range');
  const file = `${family.toLowerCase().replace(/\s+/g, '-')}-${weight}-${subset}.woff2`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Tải font thất bại ${file}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.subarray(0, 4).toString('latin1') !== 'wOF2') throw new Error(`${file} không phải woff2`);
  await writeFile(`${outDir}/${file}`, buf);
  faces.push(
    `@font-face {\n  font-family: '${family}';\n  font-style: normal;\n  font-weight: ${weight};\n  font-display: swap;\n  src: url('/fonts/${file}') format('woff2');\n  unicode-range: ${range};\n}`,
  );
  console.log('ok', file, buf.length, 'bytes');
}

const license = await fetch('https://raw.githubusercontent.com/google/fonts/main/ofl/bevietnampro/OFL.txt');
await writeFile(`${outDir}/OFL.txt`, license.ok ? await license.text() : 'SIL Open Font License 1.1');
await writeFile(
  `${root}/src/styles/fonts.css`,
  `/* Sinh tự động bởi scripts/fetch-fonts.mjs — Be Vietnam Pro & Merriweather (SIL OFL 1.1) */\n${faces.join('\n')}\n`,
);
console.log('fonts.css:', faces.length, '@font-face');
