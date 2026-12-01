// WORLDSONG — Phase 2 (steps 1–2): solar wind, the Sun picking the scale, mixer, Now playing.
// Wires sources (feeds, Sun, Moon, ISS, solar wind) → composer → performer + globe + log.
import { UI, ago, loadMix } from './ui.js';
import { GlobeView } from './globe.js';
import { Performer } from './performer.js';
import { DawnDetector } from './dawn.js';
import { QuakeSource, IssSource, loadJSON, tryJSON } from './feeds.js';
import { subsolar, moonState, toXYZ, D2R } from './astro.js';
import * as C from './composer.js';

const SWPC_WIND = 'https://www.swpc.noaa.gov/products/real-time-solar-wind';
const SWPC_KP = 'https://www.swpc.noaa.gov/products/planetary-k-index';

// Solar wind + Kp come through the site's own relay (/api/…), which trims NOAA's large files.
class SunSource {
  constructor() { this.mode = 'loading'; this.kpMode = 'loading'; this.windAt = 0; this.kpAt = 0; this.busy = false; this.wind = null; this.kp = null; }
  async poll(now) {
    if (this.busy) return;
    const jobs = [];
    if (now - this.windAt >= 60000) jobs.push(this.fetchWind(now));
    if (now - this.kpAt >= 300000) jobs.push(this.fetchKp(now));
    if (!jobs.length) return;
    this.busy = true;
    try { await Promise.all(jobs); } finally { this.busy = false; }
  }
  async fetchWind(now) {
    this.windAt = now;
    const j = await tryJSON('api/solarwind', 8000);
    if (j && Array.isArray(j.rows) && j.rows.length) {
      this.wind = C.windNow(j.rows);
      this.spacecraft = j.spacecraft;
      this.mode = Date.now() - this.wind.t > 15 * 60000 ? 'stale' : 'live';
      this.fresh = true;
    } else this.mode = this.wind ? 'stale' : 'down';
  }
  async fetchKp(now) {
    this.kpAt = now;
    const j = await tryJSON('api/kp', 8000);
    const k = j ? C.kpNow(j.estimated, j.kp3h) : null;
    if (typeof k === 'number') { this.kp = k; this.kpMode = 'live'; this.kpFresh = true; }
    else this.kpMode = this.kp == null ? 'down' : 'stale';
  }
}

{
  const ui = new UI();
  const perf = new Performer();
  const mix = loadMix();
  perf.setMix(mix);
  let globe = null;
  const ctx = {
    listening: false, key: null, voice: null, moon: null, mood: 'calm', pad: null,
    lastIssWindow: null, lastSunlit: null, quakeNext: 0, lastDawn: null, lastQuake: null,
    issTrackAt: 0, moonAt: 0, statusAt: 0, nowAt: 0, windLogAt: 0, lastFrame: 0,
    sun: new SunSource(),
  };

  const fmtPop = p => p >= 1e6 ? (p / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : Math.round(p / 1000) + 'k';
  const latLon = (lat, lon) => `${Math.abs(lat).toFixed(1)}°${lat >= 0 ? 'N' : 'S'} ${Math.abs(lon).toFixed(1)}°${lon >= 0 ? 'E' : 'W'}`;
  const dayTime = ms => new Date(ms).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  const signed = x => (x > 0 ? '+' : '') + x.toFixed(1);
  const spatial = (lat, lon) => globe ? globe.spatial(lat, lon)
    : { pan: Math.max(-1, Math.min(1, lon / 120)) * 0.6, gain: 0.8 };
  const quakeColor = depth => depth > 150 ? [0.7, 0.56, 1.0] : depth > 50 ? [1.0, 0.55, 0.6] : [1.0, 0.66, 0.45];
  const moodText = () => ctx.sun.kp == null ? '' : `${C.MOODS[ctx.mood].label} (Kp ${ctx.sun.kp.toFixed(1)})`;

  function addQuakeRing(q, startMs) {
    if (!globe) return;
    const r = C.quakeRing(q.mag);
    globe.addRing({ lat: q.lat, lon: q.lon, startMs, speed: r.speed, maxAngle: r.maxAngle,
      color: quakeColor(q.depth), opacity: r.trueSpeed ? 0.9 : 0.7 });
  }

  function applyPad(rampSec) {
    if (!ctx.sun.wind) { perf.setPad(null); if (globe) globe.setWind(0, 0); return; }
    ctx.pad = C.solarPad(ctx.sun.wind, ctx.key);
    if (globe) globe.setWind(ctx.pad.brightness, ctx.pad.tension);
    if (perf.started) perf.setPad(ctx.pad, rampSec);
  }

  // Key and mood change together, only on 20 s phrase boundaries.
  function rekey(now, first) {
    const key = C.keyFromMoonPhase(ctx.moon.phase, ctx.mood);
    const voice = C.moonVoice(key, ctx.moon.illum, ctx.moon.distKm);
    const changed = !first && ctx.key && (key.index !== ctx.key.index || key.mode !== ctx.key.mode);
    const moodChanged = changed && key.mode !== ctx.key.mode;
    ctx.key = key; ctx.voice = voice;
    ui.setKey(key, ctx.moon, C.phaseName(ctx.moon.phase, ctx.moon.illum), moodText());
    if (perf.started) perf.setKey(key, voice, changed ? 8 : 20);
    if (changed) applyPad(8);
    if (changed && ctx.listening) {
      if (moodChanged) {
        ui.log({ cls: 'sun', label: `The Sun moved the mood to ${key.modeName}`,
          detail: `Kp ${ctx.sun.kp.toFixed(1)} · NOAA Space Weather Prediction Center`, url: SWPC_KP }, now);
        ui.announce(`Geomagnetic activity changed the mood to ${key.modeName}.`);
      } else {
        ui.log({ cls: 'moon', label: `Key → ${key.name} ${key.modeName}`,
          detail: `the Moon reached ${Math.round(ctx.moon.illum * 100)}% ${C.phaseName(ctx.moon.phase, ctx.moon.illum)}` }, now);
        ui.announce(`The Moon moved the key to ${key.name}.`);
      }
    }
  }

  function updateMoon(now) {
    ctx.moon = moonState(now);
    ctx.moonAt = now;
    if (globe) globe.setMoon(ctx.moon);
  }

  function updateStatuses(now) {
    ctx.statusAt = now;
    ui.setStatus('dawn', 'live', 'live');
    ui.setStatus('moon', 'live', 'live');
    const q = ctx.quakes;
    const qs = q.mode === 'live' ? (q.stale ? ['stale', 'stale'] : ['live', 'live'])
      : q.mode === 'delayed' ? ['24 h delay', 'delayed']
      : q.mode === 'ended' ? ['replay ended', 'down'] : ['down', 'down'];
    ui.setStatus('quake', ...qs);
    const i = ctx.iss, old = i.ageDays(now) > 10;
    ui.setStatus('iss', i.mode === 'down' ? 'down' : old ? 'orbit stale' : 'live', i.mode === 'down' || old ? 'down' : 'live');
    const s = ctx.sun.mode;
    ui.setStatus('solarwind', s === 'loading' ? '…' : s, s === 'live' ? 'live' : s === 'stale' ? 'stale' : s === 'loading' ? 'loading' : 'down');
  }

  function nowLine(now) {
    const parts = [];
    if (ctx.lastDawn && now - ctx.lastDawn.at < 180000) parts.push(`Dawn over ${ctx.lastDawn.name}`);
    const q = ctx.lastQuake;
    if (q) parts.push(`M${q.mag.toFixed(1)} ${C.nearPlace(q.place)}, ${ago(q.tReal, now)}`);
    if (ctx.sun.wind && ctx.sun.mode !== 'down') parts.push(`Solar wind ${Math.round(ctx.sun.wind.speed)} km/s`);
    parts.push(`${ctx.key.name} ${ctx.key.modeName}`);
    return parts.join(' · ');
  }

  function handleQuake(q, now, audioT) {
    addQuakeRing(q, now);
    if (!ctx.listening) return;
    const note = C.quakeNote(q, ctx.key);
    let t = audioT;
    if (note.kind !== 'tick') { t = Math.max(audioT, ctx.quakeNext); ctx.quakeNext = t + 1.2; }
    perf.playQuake(note, spatial(q.lat, q.lon), t);
    const when = ctx.quakes.mode === 'live' ? ago(q.tReal, now) : `happened ${dayTime(q.tReal)}, replayed 24 h later`;
    ui.log({ cls: 'quake', label: `M${q.mag.toFixed(1)} · ${q.place}`, detail: `${Math.round(q.depth)} km deep · ${when} · USGS`, url: q.url }, now);
    if (q.mag >= 2.5) {
      ctx.lastQuake = q;
      ui.announce(`Magnitude ${q.mag.toFixed(1)} earthquake ${C.nearPlace(q.place)}.`);
    }
  }

  function step() {
    const now = Date.now();
    const sun = subsolar(now);
    if (globe) globe.setSun(sun);
    const audioT = ctx.listening ? perf.now() + 0.08 : 0;

    // Solar wind + Kp (relay)
    ctx.sun.poll(now);
    if (ctx.sun.fresh) {
      ctx.sun.fresh = false;
      applyPad(20);
      if (ctx.listening && now - ctx.windLogAt > 600000) {
        ctx.windLogAt = now;
        const w = ctx.sun.wind;
        ui.log({ cls: 'sun', label: `Solar wind · ${Math.round(w.speed)} km/s`,
          detail: `${w.density != null ? w.density.toFixed(1) + ' protons/cm³ · ' : ''}${w.bz != null ? 'Bz ' + signed(w.bz) + ' nT · ' : ''}${ctx.sun.spacecraft || 'NOAA'} via NOAA SWPC`,
          url: SWPC_WIND }, now);
      }
    }
    if (ctx.sun.kpFresh) { ctx.sun.kpFresh = false; ctx.mood = C.moodFromKp(ctx.sun.kp, ctx.mood); }

    // Dawn chorus
    for (const p of ctx.dawn.update(now, sun)) {
      const row = ctx.cities[p.i];
      const city = { lat: row[3], lon: row[4], pop: row[5] };
      if (globe) globe.addRing({ lat: city.lat, lon: city.lon, startMs: now, speed: 0.009, maxAngle: 1.3 * D2R, color: [1, 0.8, 0.45], opacity: 0.85 });
      if (!ctx.listening) continue;
      perf.playDawn(C.dawnNote(city, ctx.key), spatial(city.lat, city.lon), audioT);
      ctx.lastDawn = { name: row[1], at: now };
      ui.log({ cls: 'dawn', label: `Dawn · ${row[1]}, ${row[2]}`,
        detail: `population ${fmtPop(city.pop)} · sunrise computed from the Sun’s position`, url: `https://www.geonames.org/${row[0]}` }, now);
    }
    if (ctx.listening) perf.setDawnLevel(C.dawnLevel(ctx.dawn.popAtDawn));

    // Earthquakes
    ctx.quakes.poll(now);
    const due = ctx.quakes.due(now);
    if (due.length && ctx.quakes.mode === 'live' && globe) globe.setQuakes(ctx.quakes.events);
    for (const q of due) handleQuake(q, now, audioT);

    // ISS, and the 20 s phrase boundary where key and mood may change
    const sv = globe ? globe.sunVec() : toXYZ(sun.lat, sun.lon, 1);
    const s = ctx.iss.state(now, sv);
    const w = Math.floor(now / C.ISS_WINDOW_MS);
    if (ctx.lastIssWindow !== null && w !== ctx.lastIssWindow) rekey(now, false);
    if (s) {
      if (ctx.lastSunlit !== null && s.sunlit !== ctx.lastSunlit && ctx.listening) {
        const kind = s.sunlit ? 'sunrise' : 'sunset';
        perf.chime(C.issChime(kind, ctx.key), spatial(s.lat, s.lon), audioT);
        ui.log({ cls: 'iss', label: `ISS · orbital ${kind}`, detail: `over ${latLon(s.lat, s.lon)} · the crew sees about 16 a day`, url: ctx.iss.source }, now);
        ui.announce(`The space station passed into ${s.sunlit ? 'sunlight' : 'Earth’s shadow'}.`);
      }
      ctx.lastSunlit = s.sunlit;
      if (ctx.lastIssWindow !== null && w !== ctx.lastIssWindow && ctx.listening) {
        perf.playIss(C.issNote(s.lat, ctx.key), spatial(s.lat, s.lon), audioT);
        ui.log({ cls: 'iss', label: `ISS · ${latLon(s.lat, s.lon)}`,
          detail: `${Math.round(s.alt)} km up · ${s.sunlit ? 'in sunlight' : 'in Earth’s shadow'}`, url: ctx.iss.source }, now);
      }
      if (ctx.listening) perf.issFollow(spatial(s.lat, s.lon).pan);
    }
    ctx.lastIssWindow = w;

    if (now - ctx.moonAt > 60000) updateMoon(now);
    if (now - ctx.statusAt > 5000) updateStatuses(now);
    if (ctx.listening && now - ctx.nowAt > 1000) { ctx.nowAt = now; ui.setNow(nowLine(now)); }
  }

  function frame(tp) {
    const dt = ctx.lastFrame ? Math.min(0.1, (tp - ctx.lastFrame) / 1000) : 0.016;
    ctx.lastFrame = tp;
    const now = Date.now();
    if (globe) {
      const s = ctx.iss.state(now, globe.sunVec());
      let track = null;
      if (now - ctx.issTrackAt > 30000) {
        track = [];
        for (let k = -90; k <= 90; k++) { const st = ctx.iss.state(now + k * 30000); if (st) track.push(st); }
        if (track.length !== 181) track = null;
        ctx.issTrackAt = now;
      }
      globe.setIss(s, track);
      globe.frame(now, dt);
    }
    requestAnimationFrame(frame);
  }

  function onListen() {
    ui.listen.disabled = true;
    ui.listen.textContent = 'Starting…';
    perf.unlock()
      .then(() => perf.start(ctx.key, ctx.voice))
      .then(() => {
        ctx.listening = true;
        perf.setMix(mix);
        applyPad(6);
        ui.started();
        ui.setNow(nowLine(Date.now()));
      })
      .catch(err => ui.fail(`Sound couldn’t start here (${err && err.message ? err.message : 'unknown error'}).`));
  }

  async function boot() {
    const onP = b => ui.loading(`Loading cities, coastlines and orbits · ${Math.round(b / 1024)} KB`);
    const [cities, coast, issData] = await Promise.all([
      loadJSON('data/cities.json', onP), loadJSON('data/coast.json', onP), loadJSON('data/iss.json', onP)]);
    ctx.cities = cities.rows;
    try {
      globe = new GlobeView(document.getElementById('globe'), { cities: cities.rows, coast: coast.lines });
    } catch (e) {
      globe = null;
      document.body.classList.add('noglobe');
    }
    ui.setupMixer(mix, m => perf.setMix(m));
    ui.loading('Checking the live feeds');
    const now = Date.now();
    ctx.quakes = new QuakeSource();
    ctx.iss = new IssSource(issData);
    await Promise.all([ctx.quakes.init(now, 'data/quakes.json'), ctx.iss.init(), ctx.sun.poll(now)]);
    if (ctx.sun.kpFresh) { ctx.sun.kpFresh = false; ctx.mood = C.moodFromKp(ctx.sun.kp, 'calm'); }
    ctx.sun.fresh = false;
    ctx.dawn = new DawnDetector(cities.rows);
    const sun = subsolar(now);
    if (globe) {
      globe.setSun(sun);
      globe.lookAt(18, sun.lon - 88);
      globe.setQuakes(ctx.quakes.events);
      for (const q of ctx.quakes.events) {            // waves still travelling at load time
        if (q.t > now) break;
        const r = C.quakeRing(q.mag);
        if (r.trueSpeed && now - q.t < r.maxAngle / r.speed * 1000) addQuakeRing(q, q.t);
      }
    }
    updateMoon(now);
    rekey(now, true);
    applyPad(0);
    updateStatuses(now);
    const snap = document.getElementById('snapinfo');
    if (snap && ctx.quakes.generated) snap.textContent = new Date(ctx.quakes.generated).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    const epoch = document.getElementById('issepoch');
    if (epoch && ctx.iss.epochMs) epoch.textContent = new Date(ctx.iss.epochMs).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    step();
    setInterval(step, 250);
    requestAnimationFrame(frame);
    const live = ctx.quakes.mode === 'live' && ctx.sun.mode === 'live';
    const note = live ? 'Every layer is live. Headphones bring out the low notes.'
      : ctx.quakes.mode === 'delayed'
        ? 'This viewer can’t reach live feeds, so earthquakes replay USGS’s past 24 hours, one day late, and the solar wind is off. Dawn, the space station and the Moon are live.'
        : 'Some feeds are unreachable right now; their layers show it below. Headphones bring out the low notes.';
    ui.ready(onListen, note);
    window.__worldsong = { ctx, perf, mix, get globe() { return globe; } };
  }

  boot().catch(err => ui.fail(`Couldn’t load: ${err && err.message ? err.message : err}`));
}
