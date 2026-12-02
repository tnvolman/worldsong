// Letters the Worldsong wordmark from Marcellus SC (small caps, letter-spaced 0.1 em) and locks it
// up with the mark (public/logo.svg, from scripts/icons.mjs). Writes:
//   public/lockup.svg                  the mark beside the name, light ink: the page headers and the share image
//   public/brand/lockup-light.svg      the same in dark ink, for light backgrounds
//   public/brand/avatar-dark.svg, .png    stacked in a 1024 px square, for avatars on dark
//   public/brand/avatar-light.svg, .png   the same on light
// Run by hand when the mark or the name changes:
//   node scripts/wordmark.mjs <path to marcellus-sc-latin-400-normal.woff>   (CHROME_PATH optional)
// The font file comes from the @fontsource/marcellus-sc npm package (SIL Open Font License 1.1).
// The headers size the lockup in em: its height is LOCKUP_EM times the wordmark's font size.
import fs from 'node:fs';
import path from 'node:path';
import opentype from 'opentype.js';
import { chromium } from 'playwright';

const FONT = process.argv[2];
if (!FONT) { console.error('usage: node scripts/wordmark.mjs <marcellus-sc-latin-400-normal.woff>'); process.exit(1); }
const font = opentype.loadSync(path.resolve(FONT));
const INK = { dark: '#eef2fa', light: '#0d1830' };
const SIZE = 100, BASE = 100, TRACK = 0.1;            // font size and baseline in SVG units; tracking in em
const f = n => +n.toFixed(2);

const cmds = [];
let i = 0;
font.forEachGlyph('Worldsong', 0, BASE, SIZE, { kerning: true }, (g, x, y, fs) => {
  cmds.push(...g.getPath(x + i * TRACK * SIZE, y, fs).commands);
  i++;
});
const d = cmds.map(c => c.type === 'M' ? `M${f(c.x)} ${f(c.y)}` : c.type === 'L' ? `L${f(c.x)} ${f(c.y)}`
  : c.type === 'Q' ? `Q${f(c.x1)} ${f(c.y1)} ${f(c.x)} ${f(c.y)}` : c.type === 'C' ? `C${f(c.x1)} ${f(c.y1)} ${f(c.x2)} ${f(c.y2)} ${f(c.x)} ${f(c.y)}` : 'Z').join('');
const box = list => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of list) for (const [kx, ky] of [['x', 'y'], ['x1', 'y1'], ['x2', 'y2']]) if (c[kx] !== undefined) {
    x0 = Math.min(x0, c[kx]); x1 = Math.max(x1, c[kx]); y0 = Math.min(y0, c[ky]); y1 = Math.max(y1, c[ky]);
  }
  return { x0, y0, x1, y1 };
};
const b = box(cmds);
const cap = BASE - box(font.charToGlyph('H').getPath(0, BASE, SIZE).commands).y0;

// The mark is a 128-unit drawing: globe centre (42, 64), radius 38; its ink runs from x 4 to 123, y 16 to 112.
const mark = fs.readFileSync('public/logo.svg', 'utf8').trim();
const markAt = (x, y, s) => mark.replace(/^<svg [^>]*>/, `<svg x="${f(x)}" y="${f(y)}" width="${f(128 * s)}" height="${f(128 * s)}" viewBox="0 0 128 128">`);
const word = ink => `<path d="${d}" fill="${ink}"/>`;

// Beside: the globe as tall as a capital, sitting on the baseline, 0.12 em before the W.
const s = cap / 76, pad = 2;
const mx = b.x0 - 0.12 * SIZE - 123 * s, my = BASE - 102 * s;
const vx = mx + 4 * s - pad, vy = Math.min(b.y0, my + 16 * s) - pad, vw = b.x1 + pad - vx, vh = Math.max(b.y1, BASE) + pad - vy;
export const LOCKUP_EM = f(vh / SIZE);
const lockup = ink => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f(vx)} ${f(vy)} ${f(vw)} ${f(vh)}">${markAt(mx, my, s)}${word(ink)}</svg>\n`;

// Stacked, for square avatars: the mark 440 px wide over the name 640 px wide, centred, inside the
// circle a round avatar crops to.
const avatar = (bg, ink) => {
  const S = 440 / 119, k = 640 / (b.x1 - b.x0), markH = 96 * S, wordH = (b.y1 - b.y0) * k, gap = 64;
  const top = (1024 - (markH + gap + wordH)) / 2;
  const wordX = (1024 - 640) / 2 - b.x0 * k, wordY = top + markH + gap - b.y0 * k;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><rect width="1024" height="1024" fill="${bg}"/>`
    + `${markAt((1024 - 440) / 2 - 4 * S, top - 16 * S, S)}<g transform="translate(${f(wordX)} ${f(wordY)}) scale(${f(k)})">${word(ink)}</g></svg>\n`;
};

fs.mkdirSync('public/brand', { recursive: true });
fs.writeFileSync('public/lockup.svg', lockup(INK.dark));
fs.writeFileSync('public/brand/lockup-light.svg', lockup(INK.light));
const avatars = { 'avatar-dark': avatar('#03050b', INK.dark), 'avatar-light': avatar('#f4f1ea', INK.light) };
for (const [name, svg] of Object.entries(avatars)) fs.writeFileSync(`public/brand/${name}.svg`, svg);

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
  for (const [name, svg] of Object.entries(avatars)) {
    const page = await browser.newPage({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1 });
    await page.setContent(`<html><body style="margin:0">${svg.replace('<svg ', '<svg width="1024" height="1024" ')}</body></html>`);
    fs.writeFileSync(`public/brand/${name}.png`, await page.screenshot({ clip: { x: 0, y: 0, width: 1024, height: 1024 } }));
    await page.close();
  }
} finally {
  await browser.close();
}
console.log(`wrote public/lockup.svg (height ${LOCKUP_EM} em, width ${f(vw / SIZE)} em), public/brand/lockup-light.svg, avatar-dark and avatar-light (.svg, .png)`);
