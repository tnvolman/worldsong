"""Headless check: loads the page, verifies it boots, renders, starts audio, and logs events.
Screenshots go to tests/shots/. Run: python3 tests/browser_check.py"""
import json, os, sys, time, threading, http.server, functools, socketserver
from playwright.sync_api import sync_playwright

ROOT = os.path.join(os.path.dirname(__file__), '..', 'public')
SHOTS = os.path.join(os.path.dirname(__file__), 'shots')
os.makedirs(SHOTS, exist_ok=True)

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

def serve(port):
    handler = functools.partial(Quiet, directory=os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(('127.0.0.1', port), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd

ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
        '--autoplay-policy=no-user-gesture-required', '--no-proxy-server']

def run(page_url, viewport, name, mode):
    out = {'name': name}
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=ARGS)
        ctx = b.new_context(viewport=viewport, device_scale_factor=2 if viewport['width'] < 600 else 1)
        page = ctx.new_page()
        logs, errors = [], []
        page.on('console', lambda m: logs.append(f'{m.type}: {m.text}'))
        page.on('pageerror', lambda e: errors.append(str(e)))
        if mode in ('live', 'hosted'):
            # Pretend the live feeds answer, with the captured snapshot reshaped as USGS GeoJSON.
            snap = json.load(open(os.path.join(ROOT, 'data', 'quakes.json')))
            now_ms = int(time.time() * 1000)
            feats = [{'type': 'Feature', 'id': r[0], 'properties': {'time': now_ms - (snap['generated'] - r[1]), 'mag': r[2], 'magType': r[3], 'place': r[7], 'type': 'earthquake', 'url': 'https://earthquake.usgs.gov/earthquakes/eventpage/' + r[0]}, 'geometry': {'type': 'Point', 'coordinates': [r[4], r[5], r[6]]}} for r in snap['rows']]
            day = {'type': 'FeatureCollection', 'metadata': {'generated': now_ms}, 'features': feats}
            hour = {'type': 'FeatureCollection', 'metadata': {'generated': now_ms}, 'features': [{'type': 'Feature', 'id': 'test-new-1', 'properties': {'time': now_ms - 120000, 'mag': 4.9, 'magType': 'mb', 'place': 'Test arrival, south of Fiji', 'type': 'earthquake', 'url': 'https://earthquake.usgs.gov/'}, 'geometry': {'type': 'Point', 'coordinates': [178.0, -21.0, 560.0]}}]}
            iss = json.load(open(os.path.join(ROOT, 'data', 'iss.json')))
            page.route('**/all_day.geojson', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps(day)))
            page.route('**/all_hour.geojson', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps(hour)))
            page.route('**/gp.php*', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps([iss['omm']])))
        else:
            # The claude.ai viewer blocks other hosts: make every outside request fail.
            page.route('https://**/*', lambda r: r.abort())
        t0 = time.time()
        page.goto(page_url)
        page.wait_for_function("document.getElementById('listen') && !document.getElementById('listen').disabled", timeout=60000)
        out['boot_s'] = round(time.time() - t0, 2)
        out['loadmsg'] = page.inner_text('#loadmsg')
        page.wait_for_timeout(1500)
        page.screenshot(path=os.path.join(SHOTS, f'{name}-1-start.png'))
        page.click('#listen')
        page.wait_for_function("window.__worldsong && window.__worldsong.ctx.listening", timeout=20000)
        # tap into the master output
        page.evaluate("""() => { const p = window.__worldsong.perf; const raw = p.trim.context.rawContext;
            const an = raw.createAnalyser(); an.fftSize = 2048; p.trim.connect(an); window.__an = an; window.__peak = 0; window.__sum = 0; window.__n = 0;
            const buf = new Float32Array(an.fftSize);
            window.__meter = setInterval(() => { an.getFloatTimeDomainData(buf); for (const v of buf) { const a = Math.abs(v); if (a > window.__peak) window.__peak = a; window.__sum += v*v; window.__n++; } }, 50); }""")
        page.wait_for_timeout(9000 if mode == 'live' else 7000)
        if mode in ('live', 'hosted'):
            # force a poll so the test arrival plays
            page.evaluate("() => { window.__worldsong.ctx.quakes.lastPoll = 0; }")
            page.wait_for_timeout(4000)
        out['audio'] = page.evaluate("() => ({ state: window.__worldsong.perf.trim.context.state, peakDb: +(20*Math.log10(window.__peak||1e-9)).toFixed(1), rmsDb: +(20*Math.log10(Math.sqrt(window.__sum/Math.max(1,window.__n))||1e-9)).toFixed(1) })")
        out['state'] = page.evaluate("""() => { const c = window.__worldsong.ctx; return { quakes: c.quakes.mode, quakeEvents: c.quakes.events.length, cursor: c.quakes.cursor, iss: c.iss.mode, key: c.key.name,
            chips: [...document.querySelectorAll('.chip')].map(x => x.innerText.replace(/\\n/g,' ')), nowLine: document.getElementById('now').innerText,
            logCount: document.getElementById('events').children.length, firstLogs: [...document.querySelectorAll('#events li b')].slice(0,6).map(b => b.textContent),
            rings: window.__worldsong.globe ? window.__worldsong.globe.rings.length : -1, noglobe: document.body.classList.contains('noglobe'),
            sun: { mode: c.sun.mode, kp: c.sun.kp, mood: c.mood, wind: c.sun.wind, pad: c.pad ? { cutoff: Math.round(c.pad.cutoff), tension: c.pad.tension } : null } } }""")
        page.screenshot(path=os.path.join(SHOTS, f'{name}-2-playing.png'))
        out['now'] = page.inner_text('#now')
        out['key'] = page.inner_text('#keyname') + ' | ' + page.inner_text('#keywhy')
        page.click('#logbtn')
        page.wait_for_timeout(600)
        page.screenshot(path=os.path.join(SHOTS, f'{name}-3-log.png'))
        page.click('#closelog')
        # mixer: solo quakes, then check what the performer will play
        page.click('#mixbtn')
        page.wait_for_timeout(400)
        page.click('#solo-quake')
        page.fill('#vol-dawn', '40')
        page.dispatch_event('#vol-dawn', 'input')
        page.wait_for_timeout(400)
        page.screenshot(path=os.path.join(SHOTS, f'{name}-4-mixer.png'))
        out['mix'] = page.evaluate("() => ({ muted: window.__worldsong.perf.muted, dawnGain: +window.__worldsong.perf.gains.dawn.toFixed(3), stored: localStorage.getItem('worldsong.mix.v1') })")
        page.click('#mixreset')
        page.click('#closemix')
        # layout: nothing wider than the viewport
        out['overflowX'] = page.evaluate("() => document.documentElement.scrollWidth > window.innerWidth")
        out['errors'] = errors
        out['console_errors'] = [l for l in logs if l.startswith('error')][:8]
        b.close()
    return out

if __name__ == '__main__':
    httpd = serve(8765)
    results = []
    results.append(run('http://127.0.0.1:8765/public/index.html', {'width': 390, 'height': 844}, 'phone-viewer', 'blocked'))
    results.append(run('http://127.0.0.1:8788/', {'width': 1280, 'height': 800}, 'desktop-hosted', 'hosted'))
    print(json.dumps(results, indent=1, ensure_ascii=False))
