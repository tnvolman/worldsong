// WORLDSONG — Phase 2: solar wind, the Sun picking the scale, mixer, Now playing,
// aurora shimmer, Wikipedia plucks, asteroid gong.
// Wires sources (feeds, Sun, Moon, ISS, solar wind) → composer → performer + globe + log.
import { UI, ago, loadMix } from './ui.js';
import { GlobeView } from './globe.js';
import { Performer } from './performer.js';
import { DawnDetector } from './dawn.js';
import { QuakeSource, IssSource, loadJSON, tryJSON } from './feeds.js';
import { subsolar, moonState, toXYZ, D2R } from './astro.js';
import * as C from './composer.js';
import { setNowPlaying, keyTitle } from './now-playing.js';
import { feedNote, outageNote } from './feed-note.js';
import { seismoForQuake, SEISMO_MIN_MAG } from './seismo.js';

const KIOSK = new URLSearchParams(location.search).get('kiosk');

const SWPC_WIND = 'https://www.swpc.noaa.gov/products/real-time-solar-wind';
const SWPC_KP = 'https://www.swpc.noaa.gov/products/planetary-k-index';
const SWPC_AURORA = 'https://www.swpc.noaa.gov/products/aurora-30-minute-forecast';
const WIKI_STREAM = 'https://stream.wikimedia.org/v2/stream/recentchange';
const safeWikiUrl = u => typeof u === 'string' && /^https:\/\/[a-z0-9-]+(\.m)?\.wikipedia\.org\//.test(u) ? u : null;

// OVATION aurora map through the relay, every 5 minutes.
class AuroraSource {
  constructor() { this.mode = 'loading'; this.at = 0; this.busy = false; this.data = null; this.notBefore = 0; }
  async poll(now) {
    if (this.busy || now < this.notBefore || now - this.at < 300000) return;
    this.at = now; this.busy = true;
    try {
      const j = await tryJSON('api/aurora', 10000);
      if (j && Array.isArray(j.cells)) { this.data = j; this.mode = 'live'; this.fresh = true; }
      else this.mode = this.data ? 'stale' : 'down';
    } finally { this.busy = false; }
  }
}

// NASA close approaches through the relay (the key stays on the server), hourly.
class AsteroidSource {
  constructor(now) { this.mode = 'loading'; this.at = 0; this.busy = false; this.list = []; this.cursor = now; this.notBefore = 0; }
  async poll(now) {
    if (this.busy || now < this.notBefore || now - this.at < 3600000) return;
    this.at = now; this.busy = true;
    try {
      let j = null, noKey = false;
      try {
        const r = await fetch('api/asteroids', { cache: 'no-store' });
        if (r.ok) j = await r.json();
        else { const e = await r.json().catch(() => null); noKey = !!(e && e.error === 'no key'); }
      } catch (e) { /* unreachable: status shows it */ }
      if (j && Array.isArray(j.approaches)) {
        this.list = j.approaches.map(a => ({ t: a[0], name: a[1], diameterM: a[2], missLunar: a[3], speedKms: a[4], hazardous: a[5], url: a[6], id: a[7] }));
        this.mode = 'live'; this.fresh = true;
      } else if (noKey && !this.list.length) {
        // No NASA key on this deployment (previews have none): the layer leaves quietly, and only the
        // console says why, so a lost key can still be spotted.
        if (this.mode !== 'off') console.info('Worldsong: the asteroid layer is hidden because the relay has no NASA key.');
        this.mode = 'off';
      } else this.mode = this.list.length ? 'stale' : 'down';
    } finally { this.busy = false; }
  }
  due(now) { const out = this.list.filter(a => a.t > this.cursor && a.t <= now); this.cursor = Math.max(this.cursor, now); return out; }
  next(now) { return this.list.find(a => a.t > now) || null; }
}

// Wikimedia's live stream, straight from the browser. Connected only while the layer is audible.
class WikiSource {
  constructor() { this.mode = 'off'; this.es = null; this.queue = []; this.lastMsg = 0; this.wanted = false; this.timer = null; this.retryMs = 5000; }
  connect() {
    this.wanted = true;
    if (!this.es && !this.timer) this.open();
  }
  open() {
    this.timer = null;
    if (!this.wanted) return;
    if (this.mode === 'off') this.mode = 'connecting';
    try {
      const es = new EventSource(WIKI_STREAM);
      es.onopen = () => { this.retryMs = 5000; };
      es.onmessage = m => {
        this.lastMsg = Date.now();
        this.mode = 'live';
        let d;
        try { d = JSON.parse(m.data); } catch (e) { return; }
        if (C.isHumanWikipediaEdit(d) && this.queue.length < 300) this.queue.push({ e: d, at: Date.now() });
      };
      es.onerror = () => {
        if (!this.lastMsg || Date.now() - this.lastMsg > 30000) this.mode = 'down';
        // The browser reconnects dropped streams itself. A refused one (error status, blocked) stays closed,
        // so try again later, waiting longer each time (5 s, doubling, at most 5 min).
        if (es.readyState === EventSource.CLOSED) {
          if (this.es === es) this.es = null;
          this.mode = 'down';
          this.retryLater();
        }
      };
      this.es = es;
    } catch (e) { this.mode = 'down'; this.retryLater(); }
  }
  retryLater() {
    if (!this.wanted || this.timer) return;
    this.timer = setTimeout(() => this.open(), this.retryMs);
    this.retryMs = Math.min(this.retryMs * 2, 300000);
  }
  disconnect() {
    this.wanted = false;
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    if (this.es) { this.es.close(); this.es = null; }
    this.queue.length = 0; this.mode = 'off'; this.retryMs = 5000;
  }
  drain() { const q = this.queue; this.queue = []; return q; }
}

// Solar wind + Kp come through the site's own relay (/api/…), which trims NOAA's large files.
class SunSource {
  constructor() { this.mode = 'loading'; this.kpMode = 'loading'; this.windAt = 0; this.kpAt = 0; this.busy = false; this.wind = null; this.kp = null; this.windNotBefore = 0; }
  async poll(now) {
    if (this.busy) return;
    const jobs = [];
    if (now >= this.windNotBefore && now - this.windAt >= 60000) jobs.push(this.fetchWind(now));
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
    issTrackAt: 0, moonAt: 0, statusAt: 0, nowAt: 0, windLogAt: 0, auroraLogAt: 0, lastFrame: 0,
    sun: new SunSource(), aurora: new AuroraSource(), rocks: new AsteroidSource(Date.now()), wiki: new WikiSource(),
    wikiCap: new C.RateCap(C.WIKI_MAX_PER_SEC), wikiWin: { since: Date.now(), human: 0, played: 0, latest: null },
    rocksSummarised: false, seismoAsked: new Set(), noted: false,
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

  function applyAurora(rampSec) {
    const a = ctx.aurora.data;
    if (ctx.sun.kp == null && !a) { perf.setAurora(null); return; }
    if (perf.started) perf.setAurora(C.auroraLevel(ctx.sun.kp, a ? a.max : null), C.shimmerNotes(ctx.key), rampSec);
  }

  const audible = layer => {
    const anySolo = Object.values(mix).some(m => m.solo);
    return anySolo ? mix[layer].solo : !mix[layer].mute;
  };
  function updateWikiConnection() {
    if (ctx.listening && audible('humanity')) ctx.wiki.connect();
    else ctx.wiki.disconnect();
  }

  // Key and mood change together, only on 20 s phrase boundaries.
  function rekey(now, first) {
    const key = C.keyFromMoonPhase(ctx.moon.phase, ctx.mood);
    const voice = C.moonVoice(key, ctx.moon.illum, ctx.moon.distKm);
    const changed = !first && ctx.key && (key.index !== ctx.key.index || key.mode !== ctx.key.mode);
    const moodChanged = changed && key.mode !== ctx.key.mode;
    ctx.key = key; ctx.voice = voice;
    setNowPlaying(keyTitle(key));   // the lock-screen player's title follows the key
    ui.setKey(key, ctx.moon, C.phaseName(ctx.moon.phase, ctx.moon.illum), moodText(), ctx.sun.kp);
    if (perf.started) perf.setKey(key, voice, changed ? 8 : 20);
    if (changed) { applyPad(8); applyAurora(8); }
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
    if (i.mode === 'loading') ui.setStatus('iss', '…', 'loading');
    else ui.setStatus('iss', i.mode === 'down' ? 'down' : old ? 'orbit stale' : 'live', i.mode === 'down' || old ? 'down' : 'live');
    const s = ctx.sun.mode;
    ui.setStatus('solarwind', s === 'loading' ? '…' : s, s === 'live' ? 'live' : s === 'stale' ? 'stale' : s === 'loading' ? 'loading' : 'down');
    const a = ctx.aurora.mode;
    ui.setStatus('aurora', a === 'loading' ? '…' : a, a === 'live' ? 'live' : a === 'stale' ? 'stale' : a === 'loading' ? 'loading' : 'down');
    const w = ctx.wiki.mode;
    ui.setStatus('humanity', w, w === 'live' ? 'live' : w === 'connecting' ? 'loading' : w === 'off' ? 'stale' : 'down');
    const r = ctx.rocks.mode;
    ui.hideLayer('asteroid', r === 'off');
    ui.setStatus('asteroid', r === 'loading' ? '…' : r, r === 'live' ? 'live' : r === 'stale' ? 'stale' : r === 'loading' ? 'loading' : 'down');
    ui.setFeedNote(outageNote({ quakes: q.mode, sun: s, aurora: a, iss: i.mode, wiki: w, rocks: r }));
  }

  function nowLine(now) {
    const parts = [];
    if (ctx.lastDawn && now - ctx.lastDawn.at < 180000) parts.push(`Dawn over ${ctx.lastDawn.name}`);
    const q = ctx.lastQuake;
    if (q) parts.push(`M${q.mag.toFixed(1)} ${C.nearPlace(q.place)}, ${ago(q.tReal, now)}`);
    if (ctx.sun.wind && ctx.sun.mode !== 'down') parts.push(`Solar wind ${Math.round(ctx.sun.wind.speed)} km/s`);
    const a = ctx.aurora.data;
    if (a && a.northEdge != null && a.northEdge <= 60) parts.push(`Aurora down to ${a.northEdge}°N`);
    const rock = ctx.rocks.next(now);
    if (rock && rock.t - now < 30 * 60000) parts.push(`Asteroid ${rock.name} passes in ${Math.max(1, Math.round((rock.t - now) / 60000))} min`);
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
    if (q.mag >= SEISMO_MIN_MAG && ctx.quakes.mode === 'live') ringTheEarth(q);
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
    if (ctx.sun.kpFresh) { ctx.sun.kpFresh = false; ctx.mood = C.moodFromKp(ctx.sun.kp, ctx.mood); applyAurora(20); }

    // Aurora (relay)
    ctx.aurora.poll(now);
    if (ctx.aurora.fresh) {
      ctx.aurora.fresh = false;
      const a = ctx.aurora.data;
      if (globe) globe.setAurora(a.cells);
      applyAurora(20);
      if (ctx.listening && now - ctx.auroraLogAt > 900000) {
        ctx.auroraLogAt = now;
        const edge = [a.northEdge != null ? `${a.northEdge}°N` : null, a.southEdge != null ? `${Math.abs(a.southEdge)}°S` : null].filter(Boolean).join(' and ');
        ui.log({ cls: 'aurora', label: edge ? `Aurora oval reaches ${edge}` : 'Aurora: quiet',
          detail: `where the chance of aurora is 10% or more · strongest ${a.max}% · OVATION forecast for ${a.forecast ? new Date(a.forecast).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : 'now'} · NOAA SWPC`,
          url: SWPC_AURORA }, now);
      }
    }

    // Wikipedia: human edits, at most 3 notes a second, each at its real arrival offset
    for (const { e, at } of ctx.wiki.drain()) {
      ctx.wikiWin.human++;
      if (!ctx.wikiCap.take(at)) continue;
      ctx.wikiWin.played++;
      ctx.wikiWin.latest = e;
      if (globe) globe.spark(C.fnv1a(`${e.wiki}:${e.id}`), now);
      if (ctx.listening) perf.playPluck(C.wikiPluck(e, ctx.key), audioT + Math.max(0, Math.min(0.25, (at - now + 250) / 1000)));
    }
    if (ctx.listening && now - ctx.wikiWin.since >= 15000) {
      const w = ctx.wikiWin, e = w.latest;
      if (w.human) {
        ui.log({ cls: 'wiki', label: `Wikipedia · ${w.human} human edits in 15 s`,
          // No article titles on screen: the stream is unfiltered, so a vandal's page title could show.
          // The link still opens the edit on Wikipedia for anyone who wants to see it.
          detail: `${w.played} played${e ? ` · latest on ${e.server_name}` : ''} · Wikimedia EventStreams`,
          url: e ? safeWikiUrl(e.notify_url) : null }, now);
      }
      ctx.wikiWin = { since: now, human: 0, played: 0, latest: null };
    }

    // Asteroids: one gong at each close approach's exact minute
    ctx.rocks.poll(now);
    if (ctx.rocks.fresh) {
      ctx.rocks.fresh = false;
      if (ctx.listening && !ctx.rocksSummarised) summariseRocks(now);
    }
    for (const a of ctx.rocks.due(now)) {
      if (globe) globe.pulse();
      if (!ctx.listening) continue;
      perf.playAsteroid(C.asteroidGong(a, ctx.key), audioT);
      ui.log({ cls: 'rock', label: `Asteroid ${a.name} passes Earth`,
        detail: `${a.missLunar} lunar distances${a.diameterM ? ` · about ${a.diameterM} m across` : ''} · ${a.speedKms} km/s${a.hazardous ? ' · NASA class: potentially hazardous (orbit and size)' : ''} · NASA NeoWs`,
        url: a.url }, now);
      ui.announce(`Asteroid ${a.name} is at its closest to Earth, ${a.missLunar} lunar distances away.`);
    }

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
    // The start screen's feed note, once the last staggered first call is back (not after Listen).
    if (!ctx.noted && !ui.listen.disabled) { const n = note(); if (n) { ctx.noted = true; ui.loading(n); updateStatuses(now); } }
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

  function summariseRocks(now) {
    ctx.rocksSummarised = true;
    const upcoming = ctx.rocks.list.filter(a => a.t > now);
    const next = upcoming[0];
    ui.log({ cls: 'rock', label: `Asteroids: ${upcoming.length} close approach${upcoming.length === 1 ? '' : 'es'} in the next day`,
      detail: next ? `next: ${next.name} at ${new Date(next.t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}, ${next.missLunar} lunar distances · NASA NeoWs` : 'none scheduled · NASA NeoWs',
      url: next ? next.url : null }, now);
  }

  // Hear the Earth ring (Phase 5): the real seismogram from the nearest broadband station,
  // sped up ~1000×, once enough of it has been recorded (tried again 10 minutes later).
  function ringTheEarth(q, attempt = 0) {
    if (attempt === 0 && ctx.seismoAsked.has(q.id)) return;
    ctx.seismoAsked.add(q.id);
    seismoForQuake({ lat: q.lat, lon: q.lon, t: q.tReal, mag: q.mag }).then(res => {
      if (!res) { if (attempt < 2) setTimeout(() => ringTheEarth(q, attempt + 1), 10 * 60000); return; }
      if (!ctx.listening) return;
      perf.playSeismo(res, perf.now() + 0.3);
      ui.log({ cls: 'quake', label: `The Earth ringing after the M${q.mag.toFixed(1)}`,
        detail: `${res.station.net}.${res.station.sta}${res.station.site ? `, ${res.station.site}` : ''}, ${Math.round(res.station.deg)}° away · ${Math.round(res.seconds * res.speedup / 60)} min of ground motion, ${res.speedup}× faster · EarthScope`,
        url: `https://ds.iris.edu/mda/${res.station.net}/${res.station.sta}` }, Date.now());
    }).catch(() => {});
  }

  // Listening Stone (Phase 5): ?kiosk plays the globe full screen with no controls;
  // ?kiosk=audio skips the globe for small computers. Starts on its own where the browser
  // allows sound without a tap (kiosk browsers do); otherwise the first tap starts it.
  function startKiosk() {
    document.body.classList.add('kiosk');
    const go = () => { if (!ctx.listening && !ui.listen.disabled) onListen(); };
    document.addEventListener('pointerdown', go, { once: true });
    document.addEventListener('keydown', go, { once: true });
    setTimeout(go, 600);
    const lock = () => { try { if (navigator.wakeLock && document.visibilityState === 'visible') navigator.wakeLock.request('screen').catch(() => {}); } catch (e) { /* not supported */ } };
    lock();
    document.addEventListener('visibilitychange', lock);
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
        applyAurora(6);
        if (ctx.aurora.data) ctx.aurora.fresh = true;   // log the aurora state right away
        updateWikiConnection();
        if (ctx.rocks.mode === 'live') summariseRocks(Date.now());
        ui.started();
        ui.setNow(nowLine(Date.now()));
      })
      .catch(err => ui.fail(`Sound couldn’t start here (${err && err.message ? err.message : 'unknown error'}).`));
  }

  // What the start screen says about the feeds (src/feed-note.js); null while a first call is still out.
  const note = () => feedNote({ quakes: ctx.quakes.mode, sun: ctx.sun.mode, aurora: ctx.aurora.mode, rocks: ctx.rocks.mode });

  async function boot() {
    const onP = b => ui.loading(`Loading cities and coastlines · ${Math.round(b / 1024)} KB`);
    const [cities, coast] = await Promise.all([loadJSON('data/cities.json', onP), loadJSON('data/coast.json', onP)]);
    ctx.cities = cities.rows;
    try {
      if (KIOSK === 'audio') throw new Error('audio-only kiosk');
      globe = new GlobeView(document.getElementById('globe'), { cities: cities.rows, coast: coast.lines });
      // On phones the Moon moves from beside the globe into the status line above the headline.
      const phone = matchMedia('(max-width: 600px)');
      const syncMoon = () => { if (globe) globe.showMoon(!phone.matches); };
      if (phone.addEventListener) phone.addEventListener('change', syncMoon); else phone.addListener(syncMoon);
      syncMoon();
    } catch (e) {
      globe = null;
      document.body.classList.add('noglobe');
    }
    ui.setupMixer(mix, m => { perf.setMix(m); updateWikiConnection(); });
    ui.loading('Checking the live feeds');
    const now = Date.now();
    ctx.quakes = new QuakeSource();
    ctx.iss = new IssSource();
    // The five relay calls go out about a second apart instead of all at once, easing the /api
    // rate limit (10 per 10 s per IP) for listeners who share one address. Kp goes first and is
    // awaited (it sets the mood, and so the key); the space station, solar wind, aurora and
    // asteroids follow while the Listen button is already up. Later polls keep the spacing.
    const GAP = 1000;
    setTimeout(() => ctx.iss.init().catch(() => { ctx.iss.mode = 'down'; }).then(() => {
      const epoch = document.getElementById('issepoch');
      if (epoch && ctx.iss.epochMs) epoch.textContent = new Date(ctx.iss.epochMs).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
      updateStatuses(Date.now());
    }), GAP);
    ctx.sun.windNotBefore = now + 2 * GAP;
    ctx.aurora.notBefore = now + 3 * GAP;
    ctx.rocks.notBefore = now + 4 * GAP;
    await Promise.all([ctx.quakes.init(now, 'data/quakes.json'), ctx.sun.poll(now)]);
    if (ctx.sun.kpFresh) { ctx.sun.kpFresh = false; ctx.mood = C.moodFromKp(ctx.sun.kp, 'calm'); }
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
    step();
    setInterval(step, 250);
    requestAnimationFrame(frame);
    ui.ready(onListen, note() || 'Still checking a few feeds. Headphones bring out the low\u00a0notes.');
    if (KIOSK !== null) startKiosk();
    window.__worldsong = { ctx, perf, mix, get globe() { return globe; } };
  }

  boot().catch(err => ui.fail(`Couldn’t load: ${err && err.message ? err.message : err}`));
}
