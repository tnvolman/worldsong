// WORLDSONG — Phase 1: the instrument.
// Wires sources (feeds, Sun, Moon, ISS) → composer → performer + globe + log.
import { UI, ago } from './ui.js';
import { GlobeView } from './globe.js';
import { Performer } from './performer.js';
import { DawnDetector } from './dawn.js';
import { QuakeSource, IssSource, loadJSON } from './feeds.js';
import { subsolar, moonState, toXYZ, D2R } from './astro.js';
import * as C from './composer.js';

{
  const ui = new UI();
  const perf = new Performer();
  let globe = null;
  const ctx = {
    listening: false, key: null, voice: null, moon: null,
    lastIssWindow: null, lastSunlit: null, quakeNext: 0,
    issTrackAt: 0, moonAt: 0, statusAt: 0, lastFrame: 0,
  };

  const fmtPop = p => p >= 1e6 ? (p / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : Math.round(p / 1000) + 'k';
  const latLon = (lat, lon) => `${Math.abs(lat).toFixed(1)}°${lat >= 0 ? 'N' : 'S'} ${Math.abs(lon).toFixed(1)}°${lon >= 0 ? 'E' : 'W'}`;
  const dayTime = ms => new Date(ms).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  const spatial = (lat, lon) => globe ? globe.spatial(lat, lon)
    : { pan: Math.max(-1, Math.min(1, lon / 120)) * 0.6, gain: 0.8 };
  const quakeColor = depth => depth > 150 ? [0.7, 0.56, 1.0] : depth > 50 ? [1.0, 0.55, 0.6] : [1.0, 0.66, 0.45];

  function addQuakeRing(q, startMs) {
    if (!globe) return;
    const r = C.quakeRing(q.mag);
    globe.addRing({ lat: q.lat, lon: q.lon, startMs, speed: r.speed, maxAngle: r.maxAngle,
      color: quakeColor(q.depth), opacity: r.trueSpeed ? 0.9 : 0.7 });
  }

  function updateMoon(now) {
    const m = moonState(now);
    const key = C.keyFromMoonPhase(m.phase);
    const voice = C.moonVoice(key, m.illum, m.distKm);
    const changed = ctx.key && key.index !== ctx.key.index;
    ctx.moon = m; ctx.key = key; ctx.voice = voice; ctx.moonAt = now;
    const phase = C.phaseName(m.phase, m.illum);
    ui.setKey(key, m, phase);
    if (globe) globe.setMoon(m);
    if (perf.started) perf.setKey(key, voice, changed ? 8 : 20);
    if (changed && ctx.listening) {
      ui.log({ kind: 'key', cls: 'moon', label: `Key → ${key.name}`,
        detail: `the Moon reached ${Math.round(m.illum * 100)}% ${phase}`, ticker: `The Moon moved the key to ${key.name}` }, now);
    }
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
  }

  function handleQuake(q, now, audioT) {
    addQuakeRing(q, now);
    if (!ctx.listening) return;
    const note = C.quakeNote(q, ctx.key);
    let t = audioT;
    if (note.kind !== 'tick') { t = Math.max(audioT, ctx.quakeNext); ctx.quakeNext = t + 1.2; }
    perf.playQuake(note, spatial(q.lat, q.lon), t);
    const when = ctx.quakes.mode === 'live' ? ago(q.tReal, now) : `happened ${dayTime(q.tReal)}, replayed 24 h later`;
    const depth = `${Math.round(q.depth)} km deep`;
    ui.log({ kind: q.mag >= 2.5 ? 'quake' : 'tick', cls: 'quake',
      label: `M${q.mag.toFixed(1)} · ${q.place}`, detail: `${depth} · ${when} · USGS`, url: q.url,
      ticker: `M${q.mag.toFixed(1)} earthquake · ${q.place}` }, now);
  }

  function step() {
    const now = Date.now();
    const sun = subsolar(now);
    if (globe) globe.setSun(sun);
    const audioT = ctx.listening ? perf.now() + 0.08 : 0;

    // Dawn chorus
    for (const p of ctx.dawn.update(now, sun)) {
      const row = ctx.cities[p.i];
      const city = { lat: row[3], lon: row[4], pop: row[5] };
      if (globe) globe.addRing({ lat: city.lat, lon: city.lon, startMs: now, speed: 0.009, maxAngle: 1.3 * D2R, color: [1, 0.8, 0.45], opacity: 0.85 });
      if (!ctx.listening) continue;
      perf.playDawn(C.dawnNote(city, ctx.key), spatial(city.lat, city.lon), audioT);
      ui.log({ kind: city.pop >= 1e6 ? 'dawnBig' : 'dawn', cls: 'dawn', label: `Dawn · ${row[1]}, ${row[2]}`,
        detail: `population ${fmtPop(city.pop)} · sunrise computed from the Sun’s position`,
        url: `https://www.geonames.org/${row[0]}`, ticker: `Dawn reaches ${row[1]}` }, now);
    }
    if (ctx.listening) perf.setDawnLevel(C.dawnLevel(ctx.dawn.popAtDawn));

    // Earthquakes
    ctx.quakes.poll(now);
    const due = ctx.quakes.due(now);
    if (due.length && ctx.quakes.mode === 'live' && globe) globe.setQuakes(ctx.quakes.events);
    for (const q of due) handleQuake(q, now, audioT);

    // ISS
    const sv = globe ? globe.sunVec() : toXYZ(sun.lat, sun.lon, 1);
    const s = ctx.iss.state(now, sv);
    if (s) {
      if (ctx.lastSunlit !== null && s.sunlit !== ctx.lastSunlit && ctx.listening) {
        const kind = s.sunlit ? 'sunrise' : 'sunset';
        perf.chime(C.issChime(kind, ctx.key), spatial(s.lat, s.lon), audioT);
        ui.log({ kind: 'chime', cls: 'iss', label: `ISS · orbital ${kind}`,
          detail: `over ${latLon(s.lat, s.lon)} · the crew sees about 16 a day`, url: ctx.iss.source,
          ticker: `The space station just passed into ${s.sunlit ? 'sunlight' : 'Earth’s shadow'}` }, now);
      }
      ctx.lastSunlit = s.sunlit;
      const w = Math.floor(now / C.ISS_WINDOW_MS);
      if (ctx.lastIssWindow !== null && w !== ctx.lastIssWindow && ctx.listening) {
        perf.playIss(C.issNote(s.lat, ctx.key), spatial(s.lat, s.lon), audioT);
        ui.log({ kind: 'iss', cls: 'iss', label: `ISS · ${latLon(s.lat, s.lon)}`,
          detail: `${Math.round(s.alt)} km up · ${s.sunlit ? 'in sunlight' : 'in Earth’s shadow'}`, url: ctx.iss.source }, now);
      }
      ctx.lastIssWindow = w;
      if (ctx.listening) perf.issFollow(spatial(s.lat, s.lon).pan);
    }

    if (now - ctx.moonAt > 60000) updateMoon(now);
    if (now - ctx.statusAt > 5000) updateStatuses(now);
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
      .then(() => { ctx.listening = true; ui.started(); })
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
    ui.loading('Checking the live feeds');
    const now = Date.now();
    ctx.quakes = new QuakeSource();
    ctx.iss = new IssSource(issData);
    await Promise.all([ctx.quakes.init(now, 'data/quakes.json'), ctx.iss.init()]);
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
    updateStatuses(now);
    const snap = document.getElementById('snapinfo');
    if (snap && ctx.quakes.generated) snap.textContent = new Date(ctx.quakes.generated).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    const epoch = document.getElementById('issepoch');
    if (epoch && ctx.iss.epochMs) epoch.textContent = new Date(ctx.iss.epochMs).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    document.body.dataset.quakes = ctx.quakes.mode;
    step();
    setInterval(step, 250);
    requestAnimationFrame(frame);
    ui.onMute((layer, muted) => perf.setMuted(layer, muted));
    const note = ctx.quakes.mode === 'delayed'
      ? 'This viewer can’t reach live feeds, so earthquakes replay USGS’s past 24 hours, one day late. Dawn, the space station and the Moon are live.'
      : ctx.quakes.mode === 'live' ? 'Every layer is live. Headphones bring out the low notes.'
      : 'Dawn, the space station and the Moon are live. Headphones bring out the low notes.';
    ui.ready(onListen, note);
    window.__worldsong = { ctx, perf, get globe() { return globe; } };
  }

  boot().catch(err => ui.fail(`Couldn’t load: ${err && err.message ? err.message : err}`));
}
