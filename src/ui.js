// DOM: start screen, key line, layer chips, ticker, and the "What was that?" log.
// Every value from data is written with textContent, never as markup.
const $ = id => document.getElementById(id);
const fmtTime = ms => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export function ago(ms, now) {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r} min ago` : `${h} h ago`;
}

const PRIORITY = { quake: 4, chime: 3, key: 3, dawnBig: 2, dawn: 1, iss: 0, tick: 0 };

export class UI {
  constructor() {
    this.listen = $('listen');
    this.loadmsg = $('loadmsg');
    this.events = $('events');
    this.tickerEl = $('ticker');
    this.tickerUntil = 0;
    this.tickerPri = -1;
    this.chips = {};
    for (const el of document.querySelectorAll('.chip')) this.chips[el.dataset.layer] = el;
    const log = $('log'), btn = $('logbtn');
    const setOpen = open => { log.hidden = !open; btn.setAttribute('aria-expanded', String(open)); document.body.classList.toggle('logopen', open); };
    btn.addEventListener('click', () => setOpen(log.hidden));
    $('closelog').addEventListener('click', () => setOpen(false));
    document.addEventListener('keydown', e => { if (e.key === 'Escape') setOpen(false); });
  }

  loading(text) { this.loadmsg.textContent = text; }

  ready(onListen, note) {
    this.listen.disabled = false;
    this.listen.textContent = 'Tap to listen';
    this.loadmsg.textContent = note;
    this.listen.addEventListener('click', onListen, { once: true });
  }

  fail(text) {
    this.listen.disabled = true;
    this.listen.textContent = 'Can’t start';
    this.loadmsg.textContent = text;
  }

  started() { document.body.classList.add('playing'); }

  setKey(key, moon, phaseText) {
    $('keyname').textContent = `Key of ${key.name}`;
    $('keywhy').textContent = `Moon ${Math.round(moon.illum * 100)}% · ${phaseText}`;
    // lit shape: limb semicircle + elliptical terminator
    const k = moon.illum, r = 11, c = 12, rx = (Math.abs(1 - 2 * k) * r).toFixed(2);
    const waxing = ((moon.phase % 360) + 360) % 360 < 180;
    const d = waxing
      ? `M${c} ${c - r}A${r} ${r} 0 0 1 ${c} ${c + r}A${rx} ${r} 0 0 ${k < 0.5 ? 0 : 1} ${c} ${c - r}Z`
      : `M${c} ${c - r}A${r} ${r} 0 0 0 ${c} ${c + r}A${rx} ${r} 0 0 ${k < 0.5 ? 1 : 0} ${c} ${c - r}Z`;
    $('moonlit').setAttribute('d', d);
  }

  setStatus(layer, text, state) {
    const el = this.chips[layer];
    if (!el) return;
    el.querySelector('.st').textContent = text;
    el.dataset.state = state;
  }

  onMute(fn) {
    for (const [layer, el] of Object.entries(this.chips)) {
      el.addEventListener('click', () => {
        const muted = el.getAttribute('aria-pressed') !== 'true';
        el.setAttribute('aria-pressed', String(muted));
        fn(layer, muted);
      });
    }
  }

  // entry: { t, layer, cls, label, detail, url, kind }
  log(e, now) {
    const li = document.createElement('li');
    li.className = e.cls;
    const dot = document.createElement('span');
    dot.className = 'dot';
    const body = document.createElement('div');
    const b = document.createElement('b');
    b.textContent = e.label;
    const d = document.createElement('span');
    d.textContent = `${fmtTime(now)} · ${e.detail}`;
    body.append(b, d);
    li.append(dot, body);
    if (e.url) {
      const a = document.createElement('a');
      a.href = e.url; a.target = '_blank'; a.rel = 'noopener';
      a.textContent = 'Source';
      a.setAttribute('aria-label', `Source for ${e.label}`);
      li.append(a);
    }
    this.events.prepend(li);
    while (this.events.children.length > 150) this.events.lastChild.remove();
    const pri = PRIORITY[e.kind] ?? 0;
    if (pri > 0 && (now > this.tickerUntil || pri >= this.tickerPri)) {
      this.tickerEl.textContent = e.ticker || e.label;
      this.tickerEl.className = 'ticker ' + e.cls;
      this.tickerUntil = now + (pri >= 3 ? 9000 : 3500);
      this.tickerPri = pri;
    }
  }
}
