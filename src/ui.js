// DOM: start screen, key line, layer chips, Now playing line, mixer, and the "What was that?" log.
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

export const LAYER_INFO = [
  { key: 'dawn', name: 'Dawn' },
  { key: 'quake', name: 'Quakes' },
  { key: 'iss', name: 'ISS' },
  { key: 'moon', name: 'Moon' },
  { key: 'solarwind', name: 'Solar wind' },
  { key: 'aurora', name: 'Aurora' },
  { key: 'humanity', name: 'Wikipedia', note: 'Streams about 150 MB an hour while on. Mute it to\u00a0disconnect.' },
  { key: 'asteroid', name: 'Asteroids' },
];

const MIX_KEY = 'worldsong.mix.v1';
const cleanMix = j => Object.fromEntries(LAYER_INFO.map(({ key }) => {
  const m = (j && j[key]) || {};
  const vol = typeof m.vol === 'number' && m.vol >= 0 && m.vol <= 1 ? m.vol : 1;
  return [key, { vol, mute: !!m.mute, solo: !!m.solo }];
}));
export function loadMix() {
  try { return cleanMix(JSON.parse(localStorage.getItem(MIX_KEY) || '{}')); } catch (e) { return cleanMix({}); }
}
function saveMix(mix) {
  try { localStorage.setItem(MIX_KEY, JSON.stringify(mix)); } catch (e) { /* storage unavailable: levels last for this visit */ }
}

export class UI {
  constructor() {
    this.listen = $('listen');
    this.loadmsg = $('loadmsg');
    this.events = $('events');
    this.nowEl = $('now');
    this.srEl = $('sr');
    this.chips = {};
    for (const el of document.querySelectorAll('.chip[data-layer]')) this.chips[el.dataset.layer] = el;
    this.rows = {};
    const drawers = { log: [$('log'), $('logbtn')], mixer: [$('mixer'), $('mixbtn')] };
    const open = name => {
      for (const [k, [panel, btn]] of Object.entries(drawers)) {
        const on = k === name && panel.hidden;
        panel.hidden = !on;
        btn.setAttribute('aria-expanded', String(on));
      }
    };
    $('logbtn').addEventListener('click', () => open('log'));
    $('mixbtn').addEventListener('click', () => open('mixer'));
    $('closelog').addEventListener('click', () => open(null));
    $('closemix').addEventListener('click', () => open(null));
    document.addEventListener('keydown', e => { if (e.key === 'Escape') open(null); });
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
    this.loadmsg.classList.add('fail');   // phones hide the footnote except to say what went wrong
  }

  started() {
    document.body.classList.add('playing');
    // Phones show the headphones tip once, for a few seconds, under the live lines.
    const tip = $('tip');
    if (tip) {
      tip.hidden = false;
      setTimeout(() => { tip.classList.add('out'); setTimeout(() => { tip.hidden = true; }, 900); }, 7000);
    }
  }

  // Phones, once listening: one short line when a feed can't be reached, nothing otherwise.
  setFeedNote(text) {
    const el = $('feednote');
    if (!el) return;
    if (el.textContent !== (text || '')) el.textContent = text || '';
    el.hidden = !text;
  }

  // The same live data in three places: the readout at the top right (wide screens), and on phones
  // the line under the wordmark ("Playing in E♭ major · Kp 0.6") and the Moon's line above the headline.
  setKey(key, moon, phaseText, moodText, kp = null) {
    $('keyname').textContent = `Key of ${key.name} ${key.modeName}`;
    // Lines break only between the parts, never inside "waning crescent" or "Sun calm (Kp 0.6)".
    const keep = t => String(t).replace(/ /g, '\u00a0');
    $('keywhy').textContent = [keep(`Moon ${Math.round(moon.illum * 100)}%`), keep(phaseText), moodText ? keep(`Sun ${moodText}`) : null].filter(Boolean).join('\u00a0· ');
    const keyline = $('keyline');
    if (keyline) keyline.textContent = `Playing in ${key.name}\u00a0${key.modeName}${kp == null ? '' : `\u00a0· Kp\u00a0${kp.toFixed(1)}`}`;
    const k = moon.illum, r = 11, c = 12, rx = (Math.abs(1 - 2 * k) * r).toFixed(2);
    const waxing = ((moon.phase % 360) + 360) % 360 < 180;
    const d = waxing
      ? `M${c} ${c - r}A${r} ${r} 0 0 1 ${c} ${c + r}A${rx} ${r} 0 0 ${k < 0.5 ? 0 : 1} ${c} ${c - r}Z`
      : `M${c} ${c - r}A${r} ${r} 0 0 0 ${c} ${c + r}A${rx} ${r} 0 0 ${k < 0.5 ? 1 : 0} ${c} ${c - r}Z`;
    $('moonlit').setAttribute('d', d);
    // The status line above the headline (phones): the same glyph, then "Waning crescent · 34%".
    const line = $('moonline');
    if (line) {
      line.querySelector('path').setAttribute('d', d);
      $('moontext').textContent = `${phaseText[0].toUpperCase()}${phaseText.slice(1)}\u00a0· ${Math.round(moon.illum * 100)}%`;
      line.hidden = false;
    }
  }

  // A layer that can't run here at all (Asteroids without the NASA key) leaves the chips and the mixer.
  hideLayer(layer, hidden) {
    const chip = this.chips[layer], row = this.rows[layer];
    if (chip && chip.hidden !== hidden) chip.hidden = hidden;
    if (row && row.el.hidden !== hidden) row.el.hidden = hidden;
  }

  setStatus(layer, text, state) {
    const el = this.chips[layer];
    if (el) { el.querySelector('.st').textContent = text; el.dataset.state = state; }
    const row = this.rows[layer];
    if (row) { row.st.textContent = text; row.el.dataset.state = state; }
  }

  // Mixer: one row per layer (volume, mute, solo); chips double as quick mute toggles.
  setupMixer(mix, onChange) {
    const wrap = $('mixrows');
    const commit = () => { saveMix(mix); this.syncMix(mix); onChange(mix); };
    for (const { key, name, note } of LAYER_INFO) {
      const el = document.createElement('div');
      el.className = 'mixrow';
      el.dataset.layer = key;
      const label = document.createElement('div');
      label.className = 'mixname';
      const dot = document.createElement('i');
      const b = document.createElement('b');
      b.textContent = name;
      const st = document.createElement('span');
      st.className = 'st';
      label.append(dot, b, st);
      if (note) { const nt = document.createElement('small'); nt.className = 'note'; nt.textContent = note; label.append(nt); }
      const vol = document.createElement('input');
      vol.type = 'range'; vol.min = '0'; vol.max = '100'; vol.step = '1';
      vol.id = `vol-${key}`;
      vol.setAttribute('aria-label', `${name} volume`);
      const pct = document.createElement('output');
      pct.htmlFor = vol.id;
      const mute = document.createElement('button');
      mute.className = 'tog'; mute.textContent = 'Mute'; mute.id = `mute-${key}`;
      mute.setAttribute('aria-label', `Mute ${name}`);
      const solo = document.createElement('button');
      solo.className = 'tog solo'; solo.textContent = 'Solo'; solo.id = `solo-${key}`;
      solo.setAttribute('aria-label', `Solo ${name}`);
      vol.addEventListener('input', () => { mix[key].vol = +vol.value / 100; commit(); });
      mute.addEventListener('click', () => { mix[key].mute = !mix[key].mute; commit(); });
      solo.addEventListener('click', () => { mix[key].solo = !mix[key].solo; commit(); });
      el.append(label, vol, pct, mute, solo);
      wrap.append(el);
      this.rows[key] = { el, st, vol, pct, mute, solo };
      const chip = this.chips[key];
      if (chip) chip.addEventListener('click', () => { mix[key].mute = !mix[key].mute; commit(); });
    }
    $('mixreset').addEventListener('click', () => {
      for (const { key } of LAYER_INFO) mix[key] = { vol: 1, mute: false, solo: false };
      commit();
    });
    this.syncMix(mix);
  }

  syncMix(mix) {
    const anySolo = LAYER_INFO.some(({ key }) => mix[key].solo);
    for (const { key } of LAYER_INFO) {
      const m = mix[key], r = this.rows[key], chip = this.chips[key];
      const audible = anySolo ? m.solo : !m.mute;
      if (r) {
        r.vol.value = String(Math.round(m.vol * 100));
        r.pct.textContent = `${Math.round(m.vol * 100)}%`;
        r.mute.setAttribute('aria-pressed', String(m.mute));
        r.solo.setAttribute('aria-pressed', String(m.solo));
        r.el.classList.toggle('silent', !audible);
      }
      if (chip) {
        chip.setAttribute('aria-pressed', String(!audible));
        chip.classList.toggle('soloed', m.solo);
      }
    }
  }

  setNow(text) { if (this.nowEl.textContent !== text) this.nowEl.textContent = text; }

  announce(text) { this.srEl.textContent = text; }

  // entry: { cls, label, detail, url }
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
  }
}
