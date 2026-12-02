// Writes the site icons from one drawing: public/favicon.svg, public/favicon.ico (16 and 32 px)
// and public/apple-touch-icon.png (180 px). Run by hand when the mark changes:
//   CHROME_PATH=/path/to/chrome node scripts/icons.mjs   (CHROME_PATH optional)
import fs from 'node:fs';
import { chromium } from 'playwright';

// The night globe with the line of dawn, as on the start screen and the link-preview picture.
const globe = (bg) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs>
    <radialGradient id="g" cx="38%" cy="34%" r="72%">
      <stop offset="0" stop-color="#1a2b4d"/><stop offset=".7" stop-color="#08101f"/><stop offset="1" stop-color="#03050b"/>
    </radialGradient>
    <linearGradient id="d" x1="0" x2="1"><stop offset="0" stop-color="#3b5f96"/><stop offset="1" stop-color="#1c2f52"/></linearGradient>
    <clipPath id="c"><circle cx="32" cy="32" r="29"/></clipPath>
    <filter id="b" x="-50%" y="-10%" width="200%" height="120%"><feGaussianBlur stdDeviation="2.2"/></filter>
  </defs>
  ${bg ? `<rect width="64" height="64" fill="${bg}"/>` : ''}
  <circle cx="32" cy="32" r="29" fill="url(#g)"/>
  <g clip-path="url(#c)" fill="#ffc46b">
    <circle cx="19" cy="22" r="1.1" opacity=".85"/><circle cx="24" cy="28" r=".9" opacity=".7"/>
    <circle cx="15" cy="33" r=".9" opacity=".6"/><circle cx="22" cy="40" r="1.1" opacity=".8"/><circle cx="28" cy="46" r=".8" opacity=".6"/>
  </g>
  <g clip-path="url(#c)">
    <path d="M35 1 C52 13 52 51 35 63 L66 63 L66 1 Z" fill="url(#d)" opacity=".75"/>
    <path d="M35 1 C52 13 52 51 35 63" fill="none" stroke="#ffc46b" stroke-width="5" opacity=".8" filter="url(#b)"/>
    <path d="M35 1 C52 13 52 51 35 63" fill="none" stroke="#ffe2a6" stroke-width="1.8" stroke-linecap="round"/>
  </g>
  <circle cx="32" cy="32" r="29" fill="none" stroke="#a6ecff" stroke-opacity=".35" stroke-width="1.2"/>
</svg>`;

fs.writeFileSync('public/favicon.svg', globe(null) + '\n');

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const png = async (svg, size) => {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
  const buf = await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  await page.close();
  return buf;
};
try {
  // Home-screen icon: square and full-bleed (the phone rounds the corners), globe slightly inset.
  const touch = globe('#03050b').replace('viewBox="0 0 64 64"', 'viewBox="-6 -6 76 76"').replace('<rect width="64" height="64"', '<rect x="-6" y="-6" width="76" height="76"');
  fs.writeFileSync('public/apple-touch-icon.png', await png(touch, 180));
  // favicon.ico holding 16 and 32 px PNGs (the ICO format allows PNG entries).
  const imgs = [await png(globe(null), 16), await png(globe(null), 32)];
  const head = Buffer.alloc(6 + 16 * imgs.length);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(imgs.length, 4);
  let offset = head.length;
  imgs.forEach((buf, i) => {
    const size = i ? 32 : 16, e = 6 + 16 * i;
    head.writeUInt8(size, e); head.writeUInt8(size, e + 1); head.writeUInt8(0, e + 2); head.writeUInt8(0, e + 3);
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(buf.length, e + 8); head.writeUInt32LE(offset, e + 12);
    offset += buf.length;
  });
  fs.writeFileSync('public/favicon.ico', Buffer.concat([head, ...imgs]));
  console.log('wrote public/favicon.svg, public/favicon.ico (16, 32), public/apple-touch-icon.png (180)');
} finally {
  await browser.close();
}
