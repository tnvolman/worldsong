// Day of Earth: one UTC day of planet data → a 3-minute score (24 h → 180 s, 480×).
// Pure and deterministic. Runs in Node (the hourly GitHub Action writes public/archive/)
// and in the browser (the Time Machine, any date). A score holds notes, not audio, so
// every browser performs a day the same way.
//
// Dense layers merge: dawn plays the most populous sunrise in each score second over a
// swell that follows how many people the sunrise line is touching; small earthquakes are
// thinned to the largest two a second; the space station sounds every 2.5 score seconds.
// Humanity (Wikipedia) is left out: there is no per-edit history to replay.
import * as C from './composer.js';
import { subsolar, moonState, toXYZ, D2R, R2D, SUNRISE_SIN } from './astro.js';
import { json2satrec, propagate, gstime, eciToGeodetic } from 'satellite.js';

export const SCORE_VERSION = 1;
export const SECONDS = 180;
export const SPEED = 86400 / SECONDS;          // 480
export const PHRASE = 20;                       // key and mood may change every 20 score s
const DAY = 86400000;
const SCORE_MS = SPEED * 1000;                  // real ms per score second

const r1 = x => Math.round(x * 10) / 10, r2 = x => Math.round(x * 100) / 100, r3 = x => Math.round(x * 1000) / 1000;
export const panOf = lon => r2(Math.max(-1, Math.min(1, lon / 120)) * 0.6);
const median = xs => { const v = xs.filter(x => typeof x === 'number').sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; };

// Latest row at or before t in rows sorted by [0]; null if none or older than maxAge.
export function latest(rows, t, maxAge = Infinity) {
  if (!rows || !rows.length) return null;
  let lo = 0, hi = rows.length - 1, best = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (rows[m][0] <= t) { best = m; lo = m + 1; } else hi = m - 1; }
  if (best < 0 || t - rows[best][0] > maxAge) return null;
  return rows[best];
}

/**
 * data = { date, quakes:[{id,t,lat,lon,depth,mag,place,url}], wind:[[t,speed,density,bz,bt]],
 *          kp:[[t,kp]], aurora:[[t,max,northEdge,southEdge]], iss:[omm], rocks:[{t,name,diameterM,missLunar,speedKms}],
 *          sources:{layer:label}, busy:['quakes'|'kp'|'wind'|'rocks'] }
 *        (any part may be missing → that layer is "not available"; listed in busy → "busy, try again")
 * cities = rows [geonameId, name, country, lat, lon, population]
 */
export function composeDay(data, cities) {
  const date = data.date;
  const t0 = Date.parse(date + 'T00:00:00Z');
  const realAt = s => t0 + s * SCORE_MS;
  const toS = t => (t - t0) / SCORE_MS;
  const src = data.sources || {};
  const avail = { dawn: 'computed from the Sun’s position', moon: 'computed (astronomy-engine)', humanity: false };
  const events = [];

  // Kp: 1-minute estimates where we have them, else the 3-hour index (valid for 3 h).
  const kpRows = (data.kp || []).slice().sort((a, b) => a[0] - b[0]);
  const kpAt = t => { const r = latest(kpRows, t, 3 * 3600000); return r ? r[1] : null; };

  // ---- Key and mood, on phrase boundaries ----
  const keys = [];
  let mood = 'calm';
  for (let s = 0; s < SECONDS; s += PHRASE) {
    const tr = realAt(s);
    const kp = kpAt(tr);
    if (kp != null) mood = C.moodFromKp(kp, mood);
    const moon = moonState(tr);
    const key = C.keyFromMoonPhase(moon.phase, mood);
    keys.push({ s, key, voice: C.moonVoice(key, moon.illum, moon.distKm), kp: kp == null ? null : r2(kp), illum: r3(moon.illum), phase: r1(moon.phase) });
  }
  const keyAt = s => keys[Math.max(0, Math.min(keys.length - 1, Math.floor(s / PHRASE)))].key;

  // ---- Dawn chorus ----
  const n = cities.length;
  const sinLat = new Float64Array(n), cosLat = new Float64Array(n), lonR = new Float64Array(n);
  for (let i = 0; i < n; i++) { sinLat[i] = Math.sin(cities[i][3] * D2R); cosLat[i] = Math.cos(cities[i][3] * D2R); lonR[i] = cities[i][4] * D2R; }
  const prev = new Float64Array(n).fill(NaN);
  const STEP = 30000, band = Math.sin(4 * D2R);
  const best = new Array(SECONDS).fill(null);
  const popSum = new Float64Array(SECONDS), popCnt = new Float64Array(SECONDS);
  const saw = new Uint8Array(n);
  let tPrev = NaN;
  for (let t = t0 - STEP; t <= t0 + DAY; t += STEP) {
    const sun = subsolar(t);
    const sd = Math.sin(sun.lat * D2R), cd = Math.cos(sun.lat * D2R), sl = sun.lon * D2R;
    let pop = 0;
    for (let i = 0; i < n; i++) {
      const h = lonR[i] - sl;
      const v = sinLat[i] * sd + cosLat[i] * cd * Math.cos(h);
      const p = prev[i];
      if (!Number.isNaN(tPrev) && p < SUNRISE_SIN && v >= SUNRISE_SIN) {
        const tc = tPrev + (SUNRISE_SIN - p) / (v - p) * (t - tPrev);
        if (tc >= t0 && tc < t0 + DAY) {
          saw[i] = 1;
          const b = Math.floor(toS(tc));
          const c = best[b], r = cities[i];
          if (!c || r[5] > c.pop || (r[5] === c.pop && r[0] < c.id)) best[b] = { t: tc, i, id: r[0], pop: r[5] };
        }
      }
      if (v >= SUNRISE_SIN && v < band && Math.sin(h) < 0) pop += cities[i][5];
      prev[i] = v;
    }
    tPrev = t;
    if (t >= t0 && t < t0 + DAY) { const b = Math.floor(toS(t)); popSum[b] += pop; popCnt[b]++; }
  }
  const dawnCurve = Array.from(popSum, (p, i) => r2(C.dawnLevel(popCnt[i] ? p / popCnt[i] : 0)));
  let dawnPlaces = 0, dawnPeople = 0;
  for (let i = 0; i < n; i++) if (saw[i]) { dawnPlaces++; dawnPeople += cities[i][5]; }
  for (const c of best) {
    if (!c) continue;
    const r = cities[c.i], s = r3(toS(c.t));
    const note = C.dawnNote({ lat: r[3], lon: r[4], pop: r[5] }, keyAt(s));
    events.push(['d', s, note.midi, r3(note.vel), note.dur, panOf(r[4]), r[3], r[4], r[1], r[2]]);
  }

  // ---- Earthquakes ----
  let quakeNotes = null;
  if (Array.isArray(data.quakes)) {
    avail.quake = src.quakes || 'USGS';
    const qs = data.quakes.filter(q => q.t >= t0 && q.t < t0 + DAY).sort((a, b) => a.t - b.t);
    const big = qs.filter(q => q.mag >= 2.5);
    const placed = C.spaceEvents(big.map(q => toS(q.t)), 0.5);
    let merged = 0;
    big.forEach((q, k) => {
      const s = placed[k];
      if (s - toS(q.t) > 3 || s >= SECONDS + 2) { merged++; return; }
      const note = C.quakeNote(q, keyAt(s));
      events.push(['q', r3(s), note.kind, note.midi, r3(note.vel), r2(note.decay), note.gongMidi ?? null, panOf(q.lon), r2(q.lat), r2(q.lon), r2(q.mag), Math.round(q.depth)]);
    });
    const small = new Map();
    for (const q of qs) {
      if (q.mag >= 2.5) continue;
      const b = Math.floor(toS(q.t));
      const list = small.get(b) || [];
      list.push(q); small.set(b, list);
    }
    for (const [, list] of small) {
      list.sort((a, b) => b.mag - a.mag || a.t - b.t);
      for (const q of list.slice(0, 2)) {
        const s = r3(toS(q.t)), note = C.quakeNote(q, keyAt(s));
        events.push(['q', s, note.kind, note.midi, r3(note.vel), 0.15, null, panOf(q.lon), r2(q.lat), r2(q.lon), r2(q.mag), Math.round(q.depth)]);
      }
    }
    const largest = qs.reduce((m, q) => (!m || q.mag > m.mag ? q : m), null);
    quakeNotes = {
      count: qs.length, m25: big.length, merged,
      largest: largest ? { mag: largest.mag, place: largest.place, t: largest.t, url: largest.url, lat: r2(largest.lat), lon: r2(largest.lon), depth: Math.round(largest.depth) } : null,
    };
  } else avail.quake = false;

  // ---- Solar wind pad (one setting per score second) ----
  let pad = null, windNotes = null;
  const wind = (data.wind || []).slice().sort((a, b) => a[0] - b[0]);
  if (wind.length) {
    avail.solarwind = src.wind || 'NOAA SWPC';
    pad = [];
    let peak = null;
    let j = 0;
    for (let s = 0; s < SECONDS; s++) {
      const a = realAt(s), b = a + SCORE_MS;
      while (j < wind.length && wind[j][0] < a - 30 * 60000) j++;
      let win = [];
      for (let k = j; k < wind.length && wind[k][0] < b; k++) if (wind[k][0] >= a) win.push(wind[k]);
      if (!win.length) { const l = latest(wind, b, 90 * 60000); if (l) win = [l]; }
      if (!win.length) { pad.push(null); continue; }
      const w = { speed: median(win.map(x => x[1])), density: median(win.map(x => x[2])), bz: median(win.map(x => x[3])), bt: median(win.map(x => x[4])) };
      // Without a speed the pad keeps its middle brightness and Bz alone sets the tension.
      if (w.speed == null && w.bz == null) { pad.push(null); continue; }
      const p = C.solarPad(w, keyAt(s));
      pad.push([Math.round(p.cutoff), r1(p.spread), ...p.voices.map(v => r3(v.gain)), r3(p.tensionVoice.gain), r3(p.wobble), r3(p.brightness)]);
      for (const x of win) if (typeof x[1] === 'number' && (!peak || x[1] > peak.speed)) peak = { speed: Math.round(x[1]), t: x[0] };
    }
    const bzs = wind.filter(x => x[0] >= t0 && x[0] < t0 + DAY && typeof x[3] === 'number').map(x => x[3]);
    windNotes = { peak, minBz: bzs.length ? r1(Math.min(...bzs)) : null };
  } else avail.solarwind = false;

  // ---- Aurora shimmer level ----
  const auroraRows = (data.aurora || []).slice().sort((a, b) => a[0] - b[0]);
  let auroraCurve = null;
  if (kpRows.length || auroraRows.length) {
    avail.aurora = auroraRows.length ? (src.aurora || 'NOAA OVATION') : 'from Kp';
    auroraCurve = [];
    for (let s = 0; s < SECONDS; s++) {
      const t = realAt(s + 0.5);
      const kp = kpAt(t), a = latest(auroraRows, t, 2 * 3600000);
      auroraCurve.push(kp == null && !a ? null : r3(C.auroraLevel(kp, a ? a[1] : null)));
    }
  } else avail.aurora = false;
  const kpIn = kpRows.filter(r => r[0] >= t0 - 3 * 3600000 && r[0] < t0 + DAY);
  const kpMax = kpIn.length ? kpIn.reduce((m, r) => (r[1] > m[1] ? r : m)) : null;
  const edge = auroraRows.filter(r => r[0] >= t0 && r[0] < t0 + DAY && r[2] != null);

  // ---- International Space Station ----
  let issTrack = null, issNotes = null;
  const sats = (data.iss || []).map(o => ({ epoch: Date.parse(String(o.EPOCH).replace(/Z?$/, 'Z')), rec: json2satrec(o) }))
    .filter(x => !Number.isNaN(x.epoch)).sort((a, b) => a.epoch - b.epoch);
  const usable = sats.length && sats.some(x => Math.abs(x.epoch - (t0 + DAY / 2)) < 4 * DAY);
  if (usable) {
    avail.iss = src.iss || 'CelesTrak orbital elements';
    const recAt = t => sats.reduce((b, x) => (Math.abs(x.epoch - t) < Math.abs(b.epoch - t) ? x : b)).rec;
    const state = t => {
      const pv = propagate(recAt(t), new Date(t));
      if (!pv || !pv.position) return null;
      const g = eciToGeodetic(pv.position, gstime(new Date(t)));
      const lat = g.latitude * R2D, lon = g.longitude * R2D, alt = g.height;
      const sun = subsolar(t), sv = toXYZ(sun.lat, sun.lon, 1);
      const p = toXYZ(lat, lon, 1 + alt / 6371);
      const d = p[0] * sv[0] + p[1] * sv[1] + p[2] * sv[2];
      return { lat, lon, alt, sunlit: !(d < 0 && p[0] ** 2 + p[1] ** 2 + p[2] ** 2 - d * d < 1) };
    };
    issTrack = [];
    let last = null, orbits = 0;
    for (let t = t0; t < t0 + DAY; t += 20000) {
      const st = state(t);
      if (!st) continue;
      if (last) {
        if (st.sunlit !== last.sunlit) {
          const s = r3(toS(t));
          const m = C.issChime(st.sunlit ? 'sunrise' : 'sunset', keyAt(s));
          events.push(['c', s, m[0], m[1], panOf(st.lon)]);
        }
        if (last.lat < 0 && st.lat >= 0) orbits++;
      }
      const sPrev = last ? toS(t - 20000) : -1, sNow = toS(t);
      if (Math.floor(sNow / 2.5) !== Math.floor(sPrev / 2.5)) {
        const note = C.issNote(st.lat, keyAt(sNow));
        events.push(['i', r3(sNow), note.midi, note.vel, note.dur, panOf(st.lon)]);
      }
      if (Math.floor(sNow) !== Math.floor(sPrev)) issTrack.push([r2(st.lat), r2(st.lon), Math.round(st.alt), st.sunlit ? 1 : 0]);
      last = st;
    }
    issNotes = { orbits };
  } else avail.iss = false;

  // ---- Asteroids ----
  let rockNotes = null;
  if (Array.isArray(data.rocks)) {
    avail.asteroid = src.rocks || 'NASA/JPL close-approach data';
    const rs = data.rocks.filter(a => a.t >= t0 && a.t < t0 + DAY).sort((a, b) => a.t - b.t);
    for (const a of rs) {
      const s = r3(toS(a.t)), g = C.asteroidGong(a, keyAt(s));
      events.push(['r', s, g.midi, r3(g.vel), r2(g.decay), a.name, a.missLunar, a.diameterM]);
    }
    const closest = rs.reduce((m, a) => (!m || a.missLunar < m.missLunar ? a : m), null);
    rockNotes = { count: rs.length, closest: closest ? { name: closest.name, missLunar: closest.missLunar, diameterM: closest.diameterM, t: closest.t } : null };
  } else avail.asteroid = false;

  events.sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  // Layers missing only because their source was busy (Time Machine): the page says "try again".
  const busyLayer = { quakes: 'quake', kp: 'aurora', wind: 'solarwind', rocks: 'asteroid' };
  const busy = [...new Set((data.busy || []).map(k => busyLayer[k]).filter(l => l && avail[l] === false))];
  const noon = moonState(t0 + DAY / 2);
  return {
    v: SCORE_VERSION, date, seconds: SECONDS, speed: SPEED,
    composedAt: data.composedAt || null,
    sources: src, availability: avail, ...(busy.length ? { busy } : {}),
    notes: {
      dawn: { places: dawnPlaces, of: n, people: dawnPeople },
      quakes: quakeNotes,
      solarWind: windNotes,
      kp: kpMax ? { max: r2(kpMax[1]), t: kpMax[0] } : null,
      aurora: edge.length ? { southmostNorthEdge: Math.min(...edge.map(r => r[2])) } : null,
      iss: issNotes,
      asteroids: rockNotes,
      moon: { phase: r1(noon.phase), illum: r3(noon.illum), name: C.phaseName(noon.phase, noon.illum) },
      key: { start: `${keys[0].key.name} ${keys[0].key.modeName}`, changes: keys.filter((k, i) => i && (k.key.index !== keys[i - 1].key.index || k.key.mode !== keys[i - 1].key.mode)).length },
    },
    keys: keys.map(k => [k.s, k.key, k.voice, k.kp]),
    curves: { dawn: dawnCurve, aurora: auroraCurve, pad },
    // Only the computed path is kept; the orbital elements themselves are never republished.
    iss: issTrack,
    events,
  };
}

// The pad row stored in a score → the object Performer.setPad() takes.
export function padFromRow(row, key) {
  if (!row) return null;
  const [cutoff, spread, g0, g1, g2, g3, gt, wobble] = row;
  const third = (C.MOODS[key.mode] || C.MOODS.calm).padThird;
  return {
    cutoff, spread, wobble,
    voices: [
      { midi: 48 + key.rootPc, gain: g0 }, { midi: 55 + key.rootPc, gain: g1 },
      { midi: 60 + key.rootPc, gain: g2 }, { midi: 48 + key.rootPc + third, gain: g3 },
    ],
    tensionVoice: { midi: 54 + key.rootPc, gain: gt },
  };
}

export const scoreKeyAt = (score, s) => {
  const ks = score.keys;
  let k = ks[0];
  for (const x of ks) if (x[0] <= s) k = x;
  return k;
};
