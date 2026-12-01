# Headless check of Day of Earth (Phase 3) and the Time Machine (Phase 4), against
# `wrangler pages dev public` on :8788 with the relay pointed at local stand-ins.
# Usage: python3 tests/day_check.py [archive-date] [history-date]
import json, struct, sys, time, wave, io
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:8788'
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
        '--autoplay-policy=no-user-gesture-required', '--no-proxy-server']
ARCHIVED = sys.argv[1] if len(sys.argv) > 1 else '2026-11-30'
HISTORY = sys.argv[2] if len(sys.argv) > 2 else '1969-07-20'
USGS = open('/tmp/p3/mock/usgs.json').read()

def page_with_routes(b, vw=(1280, 800)):
    ctx = b.new_context(viewport={'width': vw[0], 'height': vw[1]}, accept_downloads=True)
    p = ctx.new_page()
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.route('https://fonts.googleapis.com/**', lambda r: r.abort())
    p.route('https://fonts.gstatic.com/**', lambda r: r.abort())
    p.route('https://earthquake.usgs.gov/**', lambda r: r.fulfill(status=200, headers={'content-type': 'application/json', 'access-control-allow-origin': '*'}, body=USGS))
    p.route('https://service.earthscope.org/**', lambda r: r.fulfill(status=204, headers={'access-control-allow-origin': '*'}, body=''))
    return ctx, p, errors

out = {}
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=ARGS)

    # 1. index
    ctx, p, errors = page_with_routes(b)
    p.goto(f'{BASE}/day/')
    p.wait_for_selector('#pick', timeout=20000)
    out['index'] = {'days': p.locator('.days a').count(), 'form': p.locator('#when').count(), 'errors': errors[:3]}
    ctx.close()

    # 2. archived day: play, seek, pause
    ctx, p, errors = page_with_routes(b)
    t = time.time()
    p.goto(f'{BASE}/day/{ARCHIVED}')
    p.wait_for_selector('#play', timeout=30000)
    p.click('#play')
    p.wait_for_timeout(5000)
    pos1 = float(p.eval_on_selector('#scrub', 'e => e.value'))
    clock1 = p.inner_text('#clock')
    p.fill('#scrub', '90'); p.dispatch_event('#scrub', 'change')
    p.wait_for_timeout(2500)
    pos2 = float(p.eval_on_selector('#scrub', 'e => e.value'))
    p.click('#play')  # pause
    p.wait_for_timeout(800)
    posA = float(p.eval_on_selector('#scrub', 'e => e.value')); p.wait_for_timeout(1200)
    posB = float(p.eval_on_selector('#scrub', 'e => e.value'))
    out['archive'] = {
        'title': p.inner_text('h1'), 'sub': p.inner_text('.sub')[:120], 'pos_after_5s': pos1, 'clock': clock1,
        'pos_after_seek': pos2, 'paused_still': posA == posB, 'button': p.inner_text('#play'),
        'notes': p.locator('.notes dt').all_inner_texts(), 'chips': p.locator('.chips li').all_inner_texts(),
        'key': p.inner_text('#key'), 'errors': errors[:3], 'load_s': round(time.time() - t, 1),
    }
    # share card
    with p.expect_download(timeout=60000) as d:
        p.click('#card')
    card = d.value.path()
    with open(card, 'rb') as f:
        head = f.read(24)
    out['card'] = {'name': d.value.suggested_filename, 'png': head[:8] == b'\x89PNG\r\n\x1a\n', 'size': struct.unpack('>II', head[16:24])}
    # audio download: render the whole day offline, then measure it
    t = time.time()
    with p.expect_download(timeout=600000) as d:
        p.click('#wav')
    path = d.value.path()
    with wave.open(str(path), 'rb') as w:
        n, ch, sr = w.getnframes(), w.getnchannels(), w.getframerate()
        raw = w.readframes(n)
    import array, math
    a = array.array('h', raw)
    peak = max(abs(x) for x in a) / 32768
    rms = math.sqrt(sum(x * x for x in a[::7]) / len(a[::7])) / 32768
    out['wav'] = {'name': d.value.suggested_filename, 'seconds': round(n / sr, 1), 'channels': ch, 'rate': sr,
                  'peakDb': round(20 * math.log10(max(peak, 1e-9)), 2), 'rmsDb': round(20 * math.log10(max(rms, 1e-9)), 2),
                  'render_s': round(time.time() - t, 1), 'status': p.inner_text('#status')}
    out['archive']['errors_after'] = errors[:3]
    ctx.close()

    # 3. Time Machine day (composed in the browser from the relay + USGS)
    ctx, p, errors = page_with_routes(b, (390, 844))
    t = time.time()
    p.goto(f'{BASE}/day/{HISTORY}')
    p.wait_for_selector('#play', timeout=60000)
    p.click('#play')
    p.wait_for_timeout(3000)
    out['history'] = {
        'title': p.inner_text('h1'), 'sub': p.inner_text('.sub')[:140], 'chips': p.locator('.chips li').all_inner_texts(),
        'notes': dict(zip(p.locator('.notes dt').all_inner_texts(), [x[:90] for x in p.locator('.notes dd').all_inner_texts()])),
        'pos': float(p.eval_on_selector('#scrub', 'e => e.value')), 'errors': errors[:3], 'load_s': round(time.time() - t, 1),
        'overflowX': p.evaluate('document.documentElement.scrollWidth > innerWidth'),
    }
    p.screenshot(path='/tmp/p3/day-phone.png')
    ctx.close()
    b.close()
print(json.dumps(out, indent=1, ensure_ascii=False))
