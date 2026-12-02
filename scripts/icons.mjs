// Writes the Worldsong mark and the site icons from one drawing: public/logo.svg (the mark),
// public/favicon.svg (the plain globe and dawn line, for tabs), public/favicon.ico (16 and 32 px) and
// public/apple-touch-icon.png (180 px), and public/artwork-512.png, the lock-screen player's
// artwork (src/now-playing.js). Run by hand when the mark changes:
//   CHROME_PATH=/path/to/chrome node scripts/icons.mjs   (CHROME_PATH optional)
import fs from 'node:fs';
import { chromium } from 'playwright';

const P = { night0: '#26426f', night1: '#0d1830', night2: '#05080f', day: '#2c4d82', gold: '#ffc46b', gold2: '#ffe2a6', rim: '#a6ecff' };
const f = n => +n.toFixed(2);

// The mark ("Dawn chorus"): the night globe with the line of dawn, sounding. Soft waves spread from
// its sunrise side; each is a lens (thick in the middle, pointed at the tips) that fades out at both
// ends. `small` is the 16 and 32 px tab icon: the globe and the line of dawn alone, no waves or city
// lights, filling the square. `pad` widens the view (in units of the 128 drawing) and `bg` fills it,
// for the home-screen icon.
function mark({ small = false, pad = 0, bg = null } = {}) {
  const cx = small ? 64 : 42, cy = 64, r = small ? 58 : 38;
  const lens = (R, a, w) => {
    const h = R * Math.sin(a), xt = cx + R * Math.cos(a);
    const rad = s => (h * h + s * s) / (2 * s);
    const so = cx + R + w / 2 - xt, si = cx + R - w / 2 - xt;
    return `M${f(xt)} ${f(cy - h)} A${f(rad(so))} ${f(rad(so))} 0 0 1 ${f(xt)} ${f(cy + h)} A${f(rad(si))} ${f(rad(si))} 0 0 0 ${f(xt)} ${f(cy - h)} Z`;
  };
  const set = small ? [] : [[r + 10, 0.74, 6, 1], [r + 20.5, 0.71, 5, .78], [r + 31, 0.68, 4, .56], [r + 41.5, 0.65, 3.2, .36]];
  const fade = [0, .3, .7];
  const waves = set.map(([R, a, w, o]) => `<path d="${lens(R, a, w)}" fill="url(#w)" opacity="${o}"/>`).join('');
  const lights = small ? '' : `<g clip-path="url(#c)" fill="${P.gold}">${[[-20, -16, 1.9, .85], [-11, -5, 1.6, .7], [-25, 3, 1.6, .6], [-14, 15, 1.9, .8], [-4, 25, 1.4, .6]]
    .map(([x, y, s, o]) => `<circle cx="${cx + x}" cy="${cy + y}" r="${s}" opacity="${o}"/>`).join('')}</g>`;
  const dawn = `M${f(cx + r * 0.05)} ${cy - r - 2} C${f(cx + r * 0.62)} ${f(cy - r * 0.55)} ${f(cx + r * 0.62)} ${f(cy + r * 0.55)} ${f(cx + r * 0.05)} ${cy + r + 2}`;
  const box = `${-pad} ${-pad} ${128 + 2 * pad} ${128 + 2 * pad}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">
  <defs>
    <radialGradient id="n" cx="${f((cx - r * 0.3) / 128 * 100)}%" cy="${f((cy - r * 0.35) / 128 * 100)}%" r="${f(r * 1.45 / 128 * 100)}%">
      <stop offset="0" stop-color="${P.night0}"/><stop offset=".62" stop-color="${P.night1}"/><stop offset="1" stop-color="${P.night2}"/>
    </radialGradient>
    <clipPath id="c"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath>
    <filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${f(r / 20)}"/></filter>
    <linearGradient id="w" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${P.gold}" stop-opacity="${fade[0]}"/><stop offset="${fade[1]}" stop-color="${P.gold}"/>
      <stop offset=".5" stop-color="${P.gold2}"/><stop offset="${fade[2]}" stop-color="${P.gold}"/><stop offset="1" stop-color="${P.gold}" stop-opacity="${fade[0]}"/>
    </linearGradient>
    <filter id="g" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.4"/></filter>
  </defs>
  ${bg ? `<rect x="${-pad}" y="${-pad}" width="${128 + 2 * pad}" height="${128 + 2 * pad}" fill="${bg}"/>` : ''}
  <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#n)"/>
  ${lights}
  <g clip-path="url(#c)">
    <path d="${dawn} L${cx + r + 4} ${cy + r + 4} L${cx + r + 4} ${cy - r - 4} Z" fill="${P.day}" opacity=".75"/>
    <path d="${dawn}" fill="none" stroke="${P.gold}" stroke-width="${small ? 16 : 9}" opacity=".5" filter="url(#b)"/>
    <path d="${dawn}" fill="none" stroke="${P.gold2}" stroke-width="${small ? 9 : 3.6}" stroke-linecap="round"/>
  </g>
  <circle cx="${cx}" cy="${cy}" r="${r - (small ? 2 : 0.8)}" fill="none" stroke="${P.rim}" stroke-opacity="${small ? .55 : .4}" stroke-width="${small ? 4 : 1.6}"/>
  ${small ? '' : `<g filter="url(#g)" opacity=".55">${waves}</g>`}
  ${waves}
</svg>`;
}

fs.writeFileSync('public/logo.svg', mark() + '\n');
fs.writeFileSync('public/favicon.svg', mark({ small: true }) + '\n');

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const png = async (svg, size) => {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
  const buf = await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  await page.close();
  return buf;
};
try {
  // Home-screen icon: square and full-bleed (the phone rounds the corners), the mark inset.
  fs.writeFileSync('public/apple-touch-icon.png', await png(mark({ pad: 14, bg: '#03050b' }), 180));
  // Lock-screen and notification player artwork: the same square, 512 px.
  fs.writeFileSync('public/artwork-512.png', await png(mark({ pad: 14, bg: '#03050b' }), 512));
  // favicon.ico holding 16 and 32 px PNGs of the small cut (the ICO format allows PNG entries).
  const imgs = [await png(mark({ small: true }), 16), await png(mark({ small: true }), 32)];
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
  console.log('wrote public/logo.svg, public/favicon.svg, public/favicon.ico (16, 32), public/apple-touch-icon.png (180), public/artwork-512.png (512)');
} finally {
  await browser.close();
}
