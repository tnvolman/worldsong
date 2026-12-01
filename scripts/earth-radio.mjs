// Earth Radio (Phase 5): Worldsong as a 24/7 stream. Plays the audio-only kiosk page in
// headless Chromium, records the finished mix with MediaRecorder, and hands it to ffmpeg.
//
// Needs, on an always-on machine: Node 20+, ffmpeg, `npm i` (for playwright) and a Chrome or
// `npx playwright install chromium`. Settings come from the environment:
//   STREAM_URL   where ffmpeg sends the sound. Examples:
//                icecast://source:PASSWORD@127.0.0.1:8000/worldsong   (your own Icecast)
//                rtmp://a.rtmp.youtube.com/live2/STREAM_KEY            (YouTube Live, with a still picture)
//                /path/to/file.mp3                                     (a test recording)
//   PAGE_URL     default http://127.0.0.1:8788/?kiosk=audio (`npx wrangler pages dev public` on the same machine)
//   CF_ACCESS_CLIENT_ID / CF_ACCESS_CLIENT_SECRET   an Access service token, if PAGE_URL is behind Access
//   CHROME_PATH  a Chrome to use instead of Playwright's
//   RADIO_SECONDS  stop after this long (for tests); default: run forever
// Nothing here is a secret by itself; keep STREAM_URL and the service token out of the repo.
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const env = process.env;
const PAGE_URL = env.PAGE_URL || 'http://127.0.0.1:8788/?kiosk=audio';
const OUT = env.STREAM_URL;
if (!OUT) { console.error('Set STREAM_URL (see the top of this file).'); process.exit(2); }
const LIMIT = env.RADIO_SECONDS ? Number(env.RADIO_SECONDS) * 1000 : Infinity;
const log = (...a) => console.log(new Date().toISOString(), '[radio]', ...a);

function ffmpegArgs(out) {
  const input = ['-hide_banner', '-loglevel', 'warning', '-f', 'webm', '-i', 'pipe:0'];
  if (out.startsWith('rtmp')) {
    // YouTube needs video: a dark frame at 2 fps keeps it tiny.
    return ['-hide_banner', '-loglevel', 'warning', '-f', 'lavfi', '-i', 'color=c=0x03050b:s=1280x720:r=2', '-f', 'webm', '-i', 'pipe:0',
      '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'stillimage', '-pix_fmt', 'yuv420p', '-g', '4',
      '-c:a', 'aac', '-b:a', '160k', '-ar', '44100', '-f', 'flv', out];
  }
  if (out.startsWith('icecast')) return [...input, '-c:a', 'libmp3lame', '-b:a', '128k', '-content_type', 'audio/mpeg', '-f', 'mp3', out];
  return [...input, '-c:a', 'libmp3lame', '-b:a', '128k', '-y', out];
}

async function runOnce() {
  const ff = spawn('ffmpeg', ffmpegArgs(OUT), { stdio: ['pipe', 'inherit', 'inherit'] });
  const browser = await chromium.launch({
    headless: true, executablePath: env.CHROME_PATH || undefined,
    args: ['--autoplay-policy=no-user-gesture-required', '--disable-features=MediaSessionService'],
  });
  const headers = env.CF_ACCESS_CLIENT_ID ? { 'CF-Access-Client-Id': env.CF_ACCESS_CLIENT_ID, 'CF-Access-Client-Secret': env.CF_ACCESS_CLIENT_SECRET || '' } : {};
  const ctx = await browser.newContext({ extraHTTPHeaders: headers });
  const page = await ctx.newPage();
  let lastChunk = Date.now(), bytes = 0;
  await page.exposeFunction('__radioChunk', b64 => {
    const buf = Buffer.from(b64, 'base64');
    bytes += buf.length; lastChunk = Date.now();
    if (!ff.stdin.destroyed) ff.stdin.write(buf);
  });
  page.on('pageerror', e => log('page error:', e.message));
  await page.goto(PAGE_URL, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__worldsong && window.__worldsong.ctx.listening, null, { timeout: 60000 });
  await page.evaluate(() => {
    const stream = window.__worldsong.perf.captureStream();
    const rec = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 128000 });
    rec.ondataavailable = async e => {
      if (!e.data || !e.data.size) return;
      const b = new Uint8Array(await e.data.arrayBuffer());
      let s = '';
      for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
      window.__radioChunk(btoa(s));
    };
    rec.start(1000);
  });
  log('on air:', PAGE_URL, '→', OUT.replace(/\/\/[^@/]*@/, '//***@').replace(/(live2\/).+$/, '$1***'));
  const started = Date.now();
  await new Promise(resolve => {
    const timer = setInterval(() => {
      if (Date.now() - started > LIMIT) { clearInterval(timer); resolve('limit'); }
      else if (Date.now() - lastChunk > 30000) { log('no sound for 30 s, restarting'); clearInterval(timer); resolve('stall'); }
    }, 2000);
    ff.on('exit', code => { log('ffmpeg exited', code); clearInterval(timer); resolve('ffmpeg'); });
  });
  await browser.close().catch(() => {});
  ff.stdin.end();
  await new Promise(r => (ff.exitCode !== null ? r() : ff.on('exit', r)));
  log(`sent ${(bytes / 1048576).toFixed(1)} MB`);
  return Date.now() - started > LIMIT;
}

for (;;) {
  const done = await runOnce().catch(e => { log('error:', e.message); return false; });
  if (done || LIMIT !== Infinity) break;
  await new Promise(r => setTimeout(r, 5000));
}
