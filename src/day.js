// Day of Earth player: /day/ (the archive and the Time Machine) and /day/YYYY-MM-DD.
// A day's score comes from public/archive/ (composed by the hourly GitHub Action) or,
// for any other past date, is composed here from historical sources (Phase 4).
import * as Tone from 'tone';
import { GlobeView } from './globe.js';
import { Performer } from './performer.js';
import { subsolar, moonState, toXYZ } from './astro.js';
import { issAtTrack } from './iss-track.js';
import * as C from './composer.js';
import { composeDay, padFromRow, scoreKeyAt, SECONDS, SPEED } from './day-compose.js';
import { loadDayData } from './day-sources.js';
import * as H from './history.js';
import { encodeWav } from './wav.js';
import { drawCard } from './card.js';
import { loadMix } from './ui.js';
import { seismoForQuake } from './seismo.js';
import { setNowPlaying } from './now-playing.js';

// Tips keep Worldsong free (Ko-fi, one-time tips without a platform fee).
const SUPPORT_URL = 'https://ko-fi.com/worldsong';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fmt = n => Number(n).toLocaleString('en-US');
const status = msg => { $('status').textContent = msg || ''; };
const TAIL = 7;                                    // let the last gong ring out
const LAYER_NAMES = { dawn: ['Dawn', '--dawn'], quake: ['Quakes', '--quake'], iss: ['Space station', '--iss'], moon: ['Moon', '--moon'], solarwind: ['Solar wind', '--sun'], aurora: ['Aurora', '--aurora'], asteroid: ['Asteroids', '--rock'], humanity: ['Wikipedia', '--wiki'] };

async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status}`);
  return r.json();
}
const today = () => H.utcDate(Date.now());
// "Tuesday, December 1, 2026", wrapping only after the weekday, never leaving the year alone.
const longDate = d => new Date(H.dayStart(d)).toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })
  .replace(/ (\d{1,2}), (\d{4})$/, '\u00a0$1,\u00a0$2');
const clock = s => { const m = Math.max(0, Math.min(1439, Math.floor(s * SPEED / 60))); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}\u00a0UTC`; };

// ---------------------------------------------------------------- archive / Time Machine index
async function showIndex() {
  document.body.className = 'index';
  document.title = 'Worldsong · Day of Earth';
  const max = H.utcDate(Date.now() - H.DAY_MS);
  let days = [];
  try { days = (await getJSON('/archive/index.json')).days || []; } catch (e) { /* none yet */ }
  const list = days.length
    ? `<ul class="days">${days.map(d => `<li><a href="/day/${d.date}"><b>${esc(longDate(d.date))}</b><span>${esc(d.key)}${d.quakes != null ? ` · ${fmt(d.quakes)}\u00a0quakes` : ''}${d.largest != null ? `, largest\u00a0M${d.largest.toFixed(1)}` : ''}${d.peakWind ? ` · wind\u00a0${d.peakWind}\u00a0km/s` : ''}</span></a></li>`).join('')}</ul>`
    : '<p class="sub">The first archived day appears a little after midnight UTC, once a full day has been recorded.</p>';
  $('view').innerHTML = `
    <h1>Day of Earth</h1>
    <p class="sub">A whole day of the planet in three minutes: every sunrise, earthquake, orbit of the space station, change in the solar wind and passing asteroid, in order. One second is eight minutes.</p>
    <h2 class="sub" style="color:var(--ink);font-size:16px;margin:18px 0 0">Recorded days</h2>
    ${list}
    <h2 class="sub" style="color:var(--ink);font-size:16px;margin:22px 0 0">Time Machine</h2>
    <p class="sub">Any date back to 1900, rebuilt from the records: earthquakes from USGS, the Kp index from GFZ (from 1932), the solar wind from NASA’s OMNI data (from late 1963). Dawn and the Moon are computed for any&nbsp;date.</p>
    <form class="pick" id="pick"><label for="when">Date</label><input type="date" id="when" min="1900-01-01" max="${max}" value="${max}" required><button class="btn primary" type="submit">Play this day</button></form>
    <div class="quick"><a class="btn" href="/day/1969-07-20">Apollo 11 landing · 1969-07-20</a><a class="btn" href="/day/2011-03-11">Tōhoku earthquake · 2011-03-11</a><a class="btn" href="/day/2003-10-29">Halloween solar storm · 2003-10-29</a><a class="btn" href="/">Live</a></div>
    <p class="sub" style="margin-top:22px;font-size:13px"><a href="/licenses.txt">Credits&nbsp;and&nbsp;licenses</a> · <a href="/privacy">Privacy</a> · <a href="${SUPPORT_URL}" target="_blank" rel="noopener">Support&nbsp;Worldsong</a></p>`;
  $('pick').addEventListener('submit', e => {
    e.preventDefault();
    const d = $('when').value;
    if (H.isDate(d)) location.href = `/day/${d}`;
  });
  status('');
}

// ---------------------------------------------------------------- one day
async function showDay(date) {
  document.title = `Worldsong · ${date}`;
  $('title').textContent = longDate(date);
  if (date >= today()) {
    $('sub').innerHTML = `This day isn’t over yet in UTC. <a href="/">Listen live</a> or pick <a href="/day/">another day</a>.`;
    return;
  }
  status('Loading cities and coastlines…');
  const [cities, coast] = await Promise.all([getJSON('/data/cities.json'), getJSON('/data/coast.json')]);
  let score, origin = 'archive';
  try {
    score = await getJSON(`/archive/${date}.json`);
  } catch (e) {
    origin = 'history';
    status('Gathering this day from the records: USGS, GFZ, NASA…');
    // Current elements (through the relay) only help within a few days of today.
    const near = Math.abs(H.dayStart(date) - Date.now()) < 4 * H.DAY_MS;
    const live = near ? await getJSON('/api/iss').catch(() => null) : null;
    const onRetry = ms => status(`A source is busy. Trying again in ${Math.round(ms / 1000)}\u00a0seconds…`);
    const data = await loadDayData(date, { issElements: live && live.omm ? [live.omm] : [], onRetry });
    status('Composing the day…');
    await new Promise(r => setTimeout(r, 30));
    score = composeDay(data, cities.rows);
  }
  status('');
  renderDay(score, origin);
  startGlobe(score, cities.rows, coast.lines);
  wireTransport(score, coast.lines);
}

function renderDay(score, origin) {
  const n = score.notes, a = score.availability;
  const bits = [];
  if (n.quakes) bits.push(n.quakes.count ? `${fmt(n.quakes.count)} earthquakes` : 'no catalogued earthquakes');
  if (n.solarWind && n.solarWind.peak) bits.push(`solar wind up to ${n.solarWind.peak.speed}\u00a0km/s`);
  if (n.kp) bits.push(`Kp ${n.kp.max}`);
  bits.push(`${n.moon.name} Moon`);
  const dl = [];
  dl.push(['Key', `${n.key.start}${n.key.changes ? `, ${n.key.changes} change${n.key.changes > 1 ? 's' : ''} through the\u00a0day` : ''}`]);
  dl.push(['Dawn', `${fmt(n.dawn.places)} of ${fmt(n.dawn.of)} places saw sunrise (${(n.dawn.people / 1e9).toFixed(2)} billion\u00a0people)`]);
  if (n.quakes) {
    const l = n.quakes.largest;
    dl.push(['Earthquakes', `${fmt(n.quakes.count)} recorded, ${fmt(n.quakes.m25)} of M2.5 or more${l ? `. Largest: <a href="${esc(l.url)}" target="_blank" rel="noopener">M${l.mag.toFixed(1)} ${esc(C.nearPlace(l.place))}</a>, ${clock((l.t - H.dayStart(score.date)) / 1000 / SPEED)}` : ''}`]);
  }
  if (n.solarWind && (n.solarWind.peak || n.solarWind.minBz != null)) {
    const sw = n.solarWind, south = sw.minBz != null && sw.minBz < 0 ? `field turned as far south as ${sw.minBz}\u00a0nT` : 'field stayed north';
    dl.push(['Solar wind', sw.peak ? `peaked at ${sw.peak.speed}\u00a0km/s${sw.minBz != null ? `; ${south}` : ''}` : `speed not recorded; the magnetic ${south}`]);
  }
  if (n.kp) dl.push(['Geomagnetic', `Kp reached ${n.kp.max}${n.aurora ? `; the aurora oval reached\u00a0${n.aurora.southmostNorthEdge}°N` : ''}`]);
  if (n.iss) dl.push(['Space station', `${n.iss.orbits} orbits`]);
  if (n.asteroids) dl.push(['Asteroids', n.asteroids.count ? `${n.asteroids.count} passed within 97 lunar distances; closest ${esc(n.asteroids.closest.name)} at ${n.asteroids.closest.missLunar}\u00a0LD` : 'none within 97 lunar distances']);
  // A busy source (rate limit, or the source didn't answer) isn't the same as no data for the date.
  const busy = new Set(score.busy || []);
  const chips = Object.entries(LAYER_NAMES).map(([k, [label, c]]) => {
    const v = a[k], b = !v && busy.has(k);
    const title = v ? (typeof v === 'string' ? v : 'available') : b ? 'the source was busy; try again in a moment' : 'not available for this date';
    return `<li class="${v ? 'on' : b ? 'busy' : 'off'}" style="--c:var(${c})" title="${esc(title)}">${label}${v ? '' : b ? ' · busy, try again' : ' · not available'}</li>`;
  }).join('');
  const busyNames = Object.entries(LAYER_NAMES).filter(([k]) => busy.has(k)).map(([, [label]]) => label.toLowerCase().replace(/ /g, '\u00a0'));
  const andList = xs => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
  const retry = busyNames.length
    ? `<p class="retry" role="status">${busyNames.length > 1 ? 'Some sources were' : 'A source was'} busy, so the ${esc(andList(busyNames))} layer${busyNames.length > 1 ? 's are' : ' is'} silent. <a class="btn" href="/day/${score.date}">Try again</a></p>`
    : '';
  const sources = Object.values(a).filter((x, i, arr) => typeof x === 'string' && x !== 'from Kp' && arr.indexOf(x) === i).map(esc).join(' · ');
  const prev = H.utcDate(H.dayStart(score.date) - H.DAY_MS), next = H.nextDay(score.date);
  $('view').innerHTML = `
    <h1>${esc(longDate(score.date))}</h1>
    <p class="sub">${esc(bits.join(' · '))}. Three minutes; one second is eight minutes of the day.</p>
    ${retry}
    <div class="transport">
      <button class="btn primary" id="play" type="button">Play the day</button>
      <input type="range" id="scrub" min="0" max="${SECONDS}" step="0.1" value="0" aria-label="Time of day">
      <span id="clock">00:00 UTC</span>
    </div>
    <div class="row">
      <button class="btn" id="wav" type="button">Download audio</button>
      <button class="btn" id="card" type="button">Share card</button>
      <a class="btn" href="/day/${prev}" aria-label="Previous day">‹</a>
      ${next < today() ? `<a class="btn" href="/day/${next}" aria-label="Next day">›</a>` : ''}
      <a class="btn" href="/day/">All days</a>
      <a class="btn" href="/">Live</a>
    </div>
    <details><summary>Liner notes${origin === 'history' ? ' · rebuilt from the records' : ''}</summary>
      <dl class="notes">${dl.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
      <ul class="chips">${chips}</ul>
      <p class="sub" style="margin-top:8px;font-size:13px">Sources: ${sources}. Wikipedia isn’t replayed: there’s no per-edit history. ${origin === 'archive' ? 'Recorded hourly as it happened.' : 'Rebuilt today from historical records.'} <a href="/licenses.txt">Credits&nbsp;and&nbsp;licenses</a> · <a href="/privacy">Privacy</a> · <a href="${SUPPORT_URL}" target="_blank" rel="noopener">Support&nbsp;Worldsong</a>.</p>
    </details>`;
}

// ---------------------------------------------------------------- globe
let globe = null;
const view = { pos: 0 };                 // play head, score seconds (read by the globe loop)
function startGlobe(score, cities, coast) {
  try { globe = new GlobeView($('globe'), { cities, coast }); } catch (e) { globe = null; return; }
  const t0 = H.dayStart(score.date);
  globe.base = t0 - 3600000;
  const quakes = score.events.filter(e => e[0] === 'q').map(e => ({ lat: e[8], lon: e[9], mag: e[10], depth: e[11], t: t0 + e[1] * SPEED * 1000 }));
  globe.setQuakes(quakes);
  const sun0 = subsolar(t0);
  globe.lookAt(18, sun0.lon - 88);
  // The station follows the path stored in the score (one point per score-second).
  const issAt = ms => {
    const at = issAtTrack(score.iss, t0, SPEED * 1000, ms);
    if (!at) return null;
    const { lat, lon, alt } = at;
    const sv = globe.sunVec(), p = toXYZ(lat, lon, 1 + alt / 6371);
    const d = p[0] * sv[0] + p[1] * sv[1] + p[2] * sv[2];
    return { lat, lon, alt, sunlit: !(d < 0 && p[0] ** 2 + p[1] ** 2 + p[2] ** 2 - d * d < 1) };
  };
  let lastPos = 0, last = performance.now(), trackAt = -1e9, moonAt = -1;
  const fx = score.events.filter(e => e[0] === 'q' || e[0] === 'r' || e[0] === 'd');
  function frame() {
    const nowWall = performance.now(), dt = Math.min(0.1, (nowWall - last) / 1000);
    last = nowWall;
    const pos = Math.max(0, Math.min(SECONDS, view.pos));
    const vMs = t0 + pos * SPEED * 1000;
    globe.setSun(subsolar(vMs));
    if (Math.abs(pos - moonAt) > 0.5) { globe.setMoon(moonState(vMs)); moonAt = pos; }
    const row = score.curves.pad && score.curves.pad[Math.min(SECONDS - 1, Math.floor(pos))];
    globe.setWind(row ? row[8] : 0, row ? row[7] : 0);
    // Rings for what the play head just passed (forwards only, a few seconds at most).
    if (pos > lastPos && pos - lastPos < 3) {
      for (const e of fx) {
        if (e[1] <= lastPos || e[1] > pos) continue;
        const start = t0 + e[1] * SPEED * 1000;
        if (e[0] === 'q' && e[10] >= 3.5) {
          const r = C.quakeRing(e[10]);
          globe.addRing({ lat: e[8], lon: e[9], startMs: start, speed: r.trueSpeed ? r.speed : r.speed * SPEED / 8, maxAngle: r.maxAngle, color: [1, 0.62, 0.45], opacity: 0.85 });
        } else if (e[0] === 'd' && e[3] > 0.3) {
          globe.addRing({ lat: e[6], lon: e[7], startMs: start, speed: 0.009 * SPEED / 3, maxAngle: 1.6 * Math.PI / 180, color: [1, 0.8, 0.45], opacity: 0.8 });
        } else if (e[0] === 'r') globe.pulse();
      }
    }
    lastPos = pos;
    const s = issAt(vMs);
    let track = null;
    if (s && nowWall - trackAt > 1500) {
      track = [];
      for (let k = -90; k <= 90; k++) { const st = issAt(vMs + k * 30000); if (st) track.push(st); }
      if (track.length !== 181) track = null;
      trackAt = nowWall;
    }
    globe.setIss(s, track);
    globe.frame(vMs, dt, Date.now());
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- sound
// Every change and note is scheduled ahead on the audio clock: T0 is where fromS lands.
export function scheduleScore(perf, score, fromS, T0) {
  const at = s => T0 + Math.max(0, s - fromS);
  const keyAt = s => scoreKeyAt(score, s)[1];
  for (const [s, key, voice] of score.keys) if (s > fromS) perf.setKey(key, voice, 8, at(s));
  const first = Math.floor(fromS);
  let lastKey = null;
  for (let s = first; s < SECONDS; s++) {
    const k = keyAt(s), when = s === first ? T0 : at(s);
    const ramp = s === first ? 0.4 : 1.2;
    if (score.curves.dawn) perf.setDawnLevel(score.curves.dawn[s], when);
    const al = score.curves.aurora ? score.curves.aurora[s] : null;
    perf.setAurora(al, k !== lastKey ? C.shimmerNotes(k) : null, ramp, when);
    perf.setPad(score.curves.pad ? padFromRow(score.curves.pad[s], k) : null, ramp, when);
    lastKey = k;
  }
  for (const e of score.events) {
    if (e[1] < fromS) continue;
    const t = at(e[1]);
    switch (e[0]) {
      case 'd': perf.playDawn({ midi: e[2], vel: e[3], dur: e[4] }, { pan: e[5], gain: 0.8 }, t); break;
      case 'q': perf.playQuake(e[2] === 'tick' ? { kind: 'tick', midi: e[3], vel: e[4] } : { kind: e[2], midi: e[3], vel: e[4], decay: e[5], gongMidi: e[6] }, { pan: e[7], gain: 0.85 }, t); break;
      case 'i': perf.playIss({ midi: e[2], vel: e[3], dur: e[4] }, { pan: e[5], gain: 0.8 }, t); break;
      case 'c': perf.chime([e[2], e[3]], { pan: e[4], gain: 0.8 }, t); break;
      case 'r': perf.playAsteroid({ midi: e[2], vel: e[3], decay: e[4] }, t); break;
      default: break;
    }
  }
}

function wireTransport(score, coast) {
  const T = { ctx: null, perf: null, T0: 0, fromS: 0, playing: false, pos: 0 };
  const position = () => (T.ctx && T.playing ? T.fromS + Math.max(0, T.ctx.rawContext.currentTime - T.T0) : T.pos);
  const play = $('play'), scrub = $('scrub'), clk = $('clock');
  let dragging = false;
  const setButton = () => { play.textContent = T.playing ? 'Pause' : T.pos > 0 && T.pos < SECONDS ? 'Resume' : 'Play the day'; };
  const showPos = p => {
    view.pos = p;
    if (!dragging) scrub.value = String(Math.min(SECONDS, p));
    clk.textContent = clock(Math.min(SECONDS - 0.01, p));
    const k = scoreKeyAt(score, Math.min(SECONDS - 1, p));
    // Phones hide .long (visually only): the transport already shows the clock.
    $('key').innerHTML = `<b>${esc(k[1].name)} ${esc(k[1].modeName)}</b><span><span class="long">${clock(Math.min(SECONDS - 0.01, p))}${k[3] != null ? ' · ' : ''}</span>${k[3] != null ? `Kp ${k[3]}` : ''}</span>`;
  };
  async function close() {
    const c = T.ctx;
    T.ctx = null; T.perf = null; T.playing = false;
    if (c) { try { await c.close(); } catch (e) { /* already closed */ } }
  }
  async function startAt(fromS) {
    await close();
    const ctx = new Tone.Context({ latencyHint: 'playback' });
    Tone.setContext(ctx);
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* not supported */ }
    setNowPlaying(`Worldsong · ${new Date(H.dayStart(score.date)).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })}`);
    await Tone.start();
    const perf = new Performer();
    const k = scoreKeyAt(score, fromS);
    perf.build(k[1], k[2]);
    perf.startSources();
    perf.out.gain.rampTo(1.25, 1.2);
    perf.started = true;
    perf.setMix(loadMix());
    const T0 = Tone.now() + 0.3;
    scheduleScore(perf, score, fromS, T0);
    Object.assign(T, { ctx, perf, T0, fromS, playing: true, pos: fromS });
    seismograms(score, perf, fromS, T0).catch(() => {});
    setButton();
  }
  play.addEventListener('click', async () => {
    if (T.playing) {
      T.pos = position(); T.playing = false;
      try { await T.ctx.rawContext.suspend(); } catch (e) { /* ignore */ }
    } else if (T.ctx && T.pos < SECONDS + TAIL) {
      await T.ctx.rawContext.resume();
      T.playing = true;
    } else {
      await startAt(T.pos >= SECONDS ? 0 : T.pos);
    }
    setButton();
  });
  scrub.addEventListener('input', () => { dragging = true; const p = Number(scrub.value); if (!T.playing) T.pos = p; showPos(p); });
  scrub.addEventListener('change', async () => {
    dragging = false;
    const p = Number(scrub.value);
    if (T.playing) await startAt(p); else { await close(); T.pos = p; showPos(p); setButton(); }
  });
  (function tick() {
    if (T.playing) {
      const p = position();
      if (p >= SECONDS + TAIL) { close(); T.pos = 0; setButton(); showPos(0); status('That was the day. Play it again, or try another.'); }
      else showPos(Math.min(SECONDS, p));
    }
    requestAnimationFrame(tick);
  })();
  showPos(0);

  $('wav').addEventListener('click', async () => {
    const btn = $('wav');
    btn.disabled = true;
    if (T.playing) { T.pos = position(); T.playing = false; try { await T.ctx.rawContext.suspend(); } catch (e) { /* ignore */ } setButton(); }
    status('Rendering three minutes of audio… this takes a little while.');
    try {
      const buf = await Tone.Offline(async () => {
        const p = new Performer();
        const k = score.keys[0];
        p.build(k[1], k[2]);
        p.startSources();
        p.out.gain.value = 1.25;
        p.started = true;
        p.setMix({});
        scheduleScore(p, score, 0, 0.05);
      }, SECONDS + TAIL, 2, 44100);
      const blob = encodeWav(buf.toArray(), buf.sampleRate);
      download(blob, `worldsong-${score.date}.wav`);
      status(`Saved worldsong-${score.date}.wav (${(blob.size / 1048576).toFixed(0)} MB).`);
    } catch (e) {
      status('Couldn’t render the audio on this device.');
    } finally { btn.disabled = false; }
  });

  $('card').addEventListener('click', async () => {
    status('Drawing the card…');
    const blob = await drawCard(score, { coast, origin: location.host || 'worldsong.si' });
    const file = new File([blob], `worldsong-${score.date}.png`, { type: 'image/png' });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: `Worldsong · ${score.date}` });
        status('');
        return;
      }
    } catch (e) { /* cancelled or not allowed: fall back to a download */ }
    download(blob, file.name);
    status(`Saved ${file.name}.`);
  });
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

// Hear the Earth ring (Phase 5): under each M6.5+ gong, the real seismogram from the
// nearest broadband station, sped up about 1000× into hearing.
async function seismograms(score, perf, fromS, T0) {
  const t0 = H.dayStart(score.date);
  const big = score.events.filter(e => e[0] === 'q' && e[10] >= 6.5 && e[1] >= fromS).slice(0, 4);
  for (const e of big) {
    const res = await seismoForQuake({ lat: e[8], lon: e[9], t: t0 + e[1] * SPEED * 1000, mag: e[10] }, { realTime: false }).catch(() => null);
    if (!res || !perf.started) continue;
    const when = T0 + (e[1] - fromS) + 0.15;
    perf.playSeismo(res, when);
    status(`Under the gong: the seismogram from ${res.station.net}.${res.station.sta}${res.station.site ? ` (${res.station.site})` : ''}, ${Math.round(res.station.deg)}° away, sped up ${res.speedup}×. EarthScope.`);
  }
}

// ---------------------------------------------------------------- route
const m = /^\/day\/(\d{4}-\d{2}-\d{2})\/?$/.exec(location.pathname) || /[?&]d=(\d{4}-\d{2}-\d{2})/.exec(location.search);
if (m && H.isDate(m[1])) showDay(m[1]).catch(err => { status(`Couldn’t load this day: ${err && err.message ? err.message : err}`); });
else showIndex();
