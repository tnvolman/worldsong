// Renders public/og.png (1200×630), the picture shown when a Worldsong link is shared: the mark
// (public/logo.svg, from scripts/icons.mjs) and the name over the live globe.
// Run by hand when the look changes:  node scripts/og-image.mjs <fonts-dir>
// (CHROME_PATH=/path/to/chrome picks a browser other than Playwright's own.)
// <fonts-dir> holds instrument-serif-latin-400-normal.woff2 and instrument-sans-latin-500-normal.woff2
// (from the @fontsource/instrument-serif and @fontsource/instrument-sans npm packages).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const ROOT = path.resolve('public');
const FONTS = path.resolve(process.argv[2] || 'fonts');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain' };

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const file = url.pathname.startsWith('/__fonts/')
    ? path.join(FONTS, path.basename(url.pathname))
    : path.join(ROOT, url.pathname === '/' ? 'index.html' : url.pathname);
  if (!file.startsWith(ROOT) && !file.startsWith(FONTS)) { res.writeHead(403).end(); return; }
  fs.readFile(file, (err, body) => {
    if (err) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }).end(body);
  });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  // Only this machine: no live feeds, so the picture is the same every time.
  await page.route('**/*', r => (r.request().url().startsWith(base) ? r.continue() : r.abort()));
  await page.goto(`${base}/?kiosk`, { waitUntil: 'load' });
  await page.waitForTimeout(7000);
  await page.addStyleTag({ content: `
    @font-face{font-family:"OG Serif";src:url(/__fonts/instrument-serif-latin-400-normal.woff2) format("woff2")}
    @font-face{font-family:"OG Sans";src:url(/__fonts/instrument-sans-latin-500-normal.woff2) format("woff2")}
    body > *:not(#globe):not(#og){display:none!important}
    #globe{transform:translateX(23%) scale(1.12)}
    #og{position:fixed;inset:0;z-index:9;pointer-events:none;
      background:linear-gradient(90deg,rgba(3,5,11,.96) 0%,rgba(3,5,11,.85) 34%,rgba(3,5,11,0) 62%)}
    #og img{position:absolute;left:64px;top:178px;width:112px;height:112px}
    #og h1{position:absolute;left:190px;top:176px;margin:0;font:400 112px/1 "OG Serif",serif;color:#eef2fa;letter-spacing:-.01em}
    #og p{position:absolute;left:76px;margin:0;font:500 30px/1.3 "OG Sans",sans-serif;color:#eef2fa}
    #og .sub{top:312px}
    #og .verse{top:368px;font-size:23px;line-height:1.4;color:#a3aec3;max-width:540px;text-wrap:balance}
    #og .verse span{display:block;white-space:nowrap}
    #og .url{top:520px;font-size:22px;color:#ffc46b}` });
  await page.evaluate(() => {
    const d = document.createElement('div');
    d.id = 'og';
    d.innerHTML = '<img src="/logo.svg" alt=""><h1>Worldsong</h1><p class="sub">An instrument declaring His&nbsp;handiwork</p>'
      + '<p class="verse">“The heavens declare the glory of God; and the firmament sheweth his&nbsp;handywork.”<span>— Psalm&nbsp;19:1</span></p>'
      + '<p class="url">worldsong.si</p>';
    document.body.appendChild(d);
  });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(ROOT, 'og.png') });
  console.log('wrote public/og.png');
} finally {
  await browser.close();
  server.close();
}
