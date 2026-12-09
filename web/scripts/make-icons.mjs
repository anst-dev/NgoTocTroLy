// Sinh toàn bộ tài sản PWA từ ảnh master duyệt sẵn (assets-src/icon-master.jpg):
// icon 192/512, maskable-512 (nội dung nằm trong vòng an toàn 80%), apple-touch-icon 180,
// favicon 32 + favicon.svg, và 13 splash iOS khớp các thẻ <link rel="apple-touch-startup-image"> trong index.html.
// Chạy: node scripts/make-icons.mjs
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = fileURLToPath(new URL('..', import.meta.url));
const masterPath = `${root}/assets-src/icon-master.jpg`;
const LACQUER = { r: 140, g: 29, b: 24 }; // #8C1D18

const master = sharp(masterPath);
const meta = await master.metadata();
if (!meta.width || !meta.height) throw new Error('Không đọc được kích thước ảnh master');
const side = Math.min(meta.width, meta.height);
// Vuông hóa lấy phần giữa nếu master chưa vuông
const masterSquare = () =>
  sharp(masterPath).extract({
    left: Math.floor((meta.width - side) / 2),
    top: Math.floor((meta.height - side) / 2),
    width: side,
    height: side,
  });

await mkdir(`${root}/public/icons`, { recursive: true });
await mkdir(`${root}/public/splash`, { recursive: true });

// ── Icon chuẩn (full-bleed vuông) ──
for (const size of [192, 512]) {
  await masterSquare()
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toFile(`${root}/public/icons/icon-${size}.png`);
  console.log('icon-' + size + '.png');
}

// ── Maskable: icon thu ~76% đặt trên nền sơn đỏ, mọi vòng mask đều không cắt emblem ──
const inner = Math.round(512 * 0.76);
const innerBuf = await masterSquare().resize(inner, inner).png().toBuffer();
await sharp({
  create: { width: 512, height: 512, channels: 4, background: LACQUER },
})
  .composite([{ input: innerBuf, left: (512 - inner) >> 1, top: (512 - inner) >> 1 }])
  .png({ compressionLevel: 9 })
  .toFile(`${root}/public/icons/icon-maskable-512.png`);
console.log('icon-maskable-512.png');

// ── Apple touch icon 180 (iOS tự bo góc) ──
await masterSquare().resize(180, 180).png({ compressionLevel: 9 }).toFile(`${root}/public/icons/apple-touch-icon.png`);
console.log('apple-touch-icon.png');

// ── Favicon 32 + favicon.svg (icon bo góc đặt trên nền sơn đỏ, không phụ thuộc font) ──
await masterSquare().resize(32, 32).png().toFile(`${root}/public/icons/favicon-32.png`);

// Icon bo góc (masks trong suốt) — dùng cho favicon.svg + splash iOS
const roundedIcon = async (size, radiusRatio = 0.22) => {
  const r = Math.round(size * radiusRatio);
  const icon = await masterSquare().resize(size, size).png().toBuffer();
  const mask = Buffer.from(`<svg width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${r}" ry="${r}"/></svg>`);
  return sharp(icon).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
};
const roundedFavicon = await roundedIcon(56, 0.2);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="13" fill="#8C1D18"/><image href="data:image/png;base64,${roundedFavicon.toString('base64')}" x="4" y="4" width="56" height="56" /></svg>`;
await sharp(Buffer.from(svg)).resize(64, 64).png().toFile(`${root}/public/icons/favicon.svg`);
console.log('favicon-32.png + favicon.svg');

// ── Splash iOS: nền gradient sơn mài + icon bo góc đổ bóng giữa (không chữ — không phụ thuộc font) ──
// 13 kích thước khớp index.html: [w, h, cỡ icon]
const splashSizes = [
  [1170, 2532, 176], [1179, 2556, 176], [1290, 2796, 184], [1284, 2778, 184],
  [1242, 2688, 180], [828, 1792, 132], [1125, 2436, 168], [750, 1334, 120],
  [1242, 2208, 172], [1536, 2048, 192], [1668, 2388, 200], [1668, 2228, 200], [2048, 2732, 232],
];
const gradientSvg = (w, h) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">` +
      `<defs><radialGradient id="g" cx="50%" cy="0%" r="130%">` +
      `<stop offset="0%" stop-color="#A3271F"/><stop offset="46%" stop-color="#8C1D18"/><stop offset="100%" stop-color="#5A0F0B"/>` +
      `</radialGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/></svg>`,
  );

for (const [w, h, iconSize] of splashSizes) {
  const pad = 48; // chỗ cho bóng loè
  const icon = await roundedIcon(iconSize, 0.22);
  const r = Math.round(iconSize * 0.22);
  const shadow = Buffer.from(
    `<svg width="${iconSize + pad * 2}" height="${iconSize + pad * 2}">` +
      `<defs><filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="12"/></filter></defs>` +
      `<rect x="${pad}" y="${pad + 10}" width="${iconSize}" height="${iconSize}" rx="${r}" fill="black" opacity="0.38" filter="url(#b)"/>` +
    `</svg>`,
  );
  await sharp(gradientSvg(w, h))
    .composite([
      { input: shadow, left: (w - iconSize) >> 1 <= pad ? 0 : ((w - iconSize) >> 1) - pad, top: (h - iconSize) >> 1 <= pad ? 0 : ((h - iconSize) >> 1) - pad },
      { input: icon, left: (w - iconSize) >> 1, top: (h - iconSize) >> 1 },
    ])
    .png({ compressionLevel: 9 })
    .toFile(`${root}/public/splash/${w}x${h}.png`);
  console.log(`splash/${w}x${h}.png`);
}
console.log('HOÀN TẤT: toàn bộ tài sản PWA đã sinh.');
