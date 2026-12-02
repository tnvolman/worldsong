// Data sources. Each tries the live feed first and says in its status when it can't reach it.
// Earthquakes fall back to real data captured at build time.
import { json2satrec, twoline2satrec, propagate, gstime, eciToGeodetic } from 'satellite.js';
import { R2D, toXYZ } from './astro.js';

export const URLS = {
  usgsDay: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson',
  usgsHour: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_hour.geojson',
  // CelesTrak is read by this site's relay (cached two hours), never from visitors' browsers.
  iss: 'api/iss',
  celestrakPage: 'https://celestrak.org/',
  // Fallback when the relay can't answer: "Where the ISS at?" (about one request a second allowed).
  wtia: 'https://api.wheretheiss.at/v1/satellites/25544/tles',
  wtiaPage: 'https://wheretheiss.at/',
};
const DAY = 86400000;

let received = 0;
export const progress = { bytes: () => received };

export async function loadJSON(url, onProgress) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  if (!r.body || !r.body.getReader) { const j = await r.json(); return j; }
  const reader = r.body.getReader();
  const chunks = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    onProgress && onProgress(received);
  }
  const blob = new Blob(chunks);
  return JSON.parse(await blob.text());
}

export async function tryJSON(url, timeoutMs = 6000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' });
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; } finally { clearTimeout(timer); }
}

const fromFeature = f => ({
  id: f.id, tReal: f.properties.time, mag: f.properties.mag, magType: f.properties.magType,
  lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], depth: f.geometry.coordinates[2],
  place: f.properties.place || 'Unnamed location', url: f.properties.url,
});

export class QuakeSource {
  constructor() {
    this.mode = 'loading';      // live | delayed | ended | down
    this.events = [];           // display order, each with .t (when it plays)
    this.cursor = 0;
    this.seen = new Set();
    this.arrivals = [];
    this.delayMs = 0;
    this.generated = null;
    this.lastPoll = 0;
  }

  async init(nowMs, snapshotUrl) {
    const live = await tryJSON(URLS.usgsDay);
    if (live && Array.isArray(live.features)) {
      this.mode = 'live';
      this.generated = live.metadata && live.metadata.generated;
      for (const f of live.features) {
        if (f.properties.type !== 'earthquake' || f.properties.mag == null) continue;
        const q = fromFeature(f); q.t = q.tReal; this.seen.add(q.id); this.events.push(q);
      }
      this.events.sort((a, b) => a.t - b.t);
      this.cursor = this.events.length;          // history shows on the globe; new arrivals sound
      this.lastPoll = nowMs;
      return;
    }
    try {
      const snap = await loadJSON(snapshotUrl);
      this.generated = snap.generated;
      this.delayMs = DAY;
      this.events = snap.rows.map(r => ({
        id: r[0], tReal: r[1], mag: r[2], magType: r[3], lon: r[4], lat: r[5], depth: r[6], place: r[7],
        url: `https://earthquake.usgs.gov/earthquakes/eventpage/${r[0]}`, t: r[1] + DAY,
      })).sort((a, b) => a.t - b.t);
      this.endsAt = snap.generated + DAY;
      this.cursor = this.events.findIndex(q => q.t > nowMs);
      if (this.cursor < 0) this.cursor = this.events.length;
      this.mode = nowMs > this.endsAt ? 'ended' : 'delayed';
    } catch { this.mode = 'down'; }
  }

  async poll(nowMs) {
    if (this.mode !== 'live' || nowMs - this.lastPoll < 60000) return;
    this.lastPoll = nowMs;
    const j = await tryJSON(URLS.usgsHour);
    if (!j || !Array.isArray(j.features)) { this.stale = true; return; }
    this.stale = false;
    const fresh = j.features
      .filter(f => f.properties.type === 'earthquake' && f.properties.mag != null && !this.seen.has(f.id))
      .map(fromFeature).sort((a, b) => a.tReal - b.tReal);
    for (const q of fresh) { q.t = Date.now(); this.seen.add(q.id); this.events.push(q); this.arrivals.push(q); }
  }

  // Events whose moment has come, since the last call.
  due(nowMs) {
    const out = [];
    if (this.mode === 'live') { out.push(...this.arrivals); this.arrivals.length = 0; return out; }
    while (this.cursor < this.events.length && this.events[this.cursor].t <= nowMs) out.push(this.events[this.cursor++]);
    if (this.mode === 'delayed' && nowMs > this.endsAt) this.mode = 'ended';
    return out;
  }
}

export class IssSource {
  constructor() { this.mode = 'loading'; this.satrec = null; this.epochMs = null; }

  // The relay's CelesTrak elements first, then "Where the ISS at?". No elements ship with the page.
  async init() {
    const j = await tryJSON(URLS.iss);
    if (j && j.omm && j.omm.MEAN_MOTION) {
      this.satrec = json2satrec(j.omm); this.epochMs = Date.parse(String(j.omm.EPOCH).replace(/Z?$/, 'Z')); this.mode = 'live'; this.source = URLS.celestrakPage; return;
    }
    const t = await tryJSON(URLS.wtia);
    if (t && t.line1 && t.line2) {
      this.satrec = twoline2satrec(t.line1, t.line2); this.epochMs = t.tle_timestamp * 1000; this.mode = 'live'; this.source = URLS.wtiaPage; return;
    }
    this.mode = 'down';
  }

  ageDays(nowMs) { return this.epochMs ? (nowMs - this.epochMs) / DAY : Infinity; }

  // lat, lon, altitude, and whether the station is in sunlight.
  state(ms, sunVec) {
    if (!this.satrec) return null;
    const pv = propagate(this.satrec, new Date(ms));
    if (!pv || !pv.position) return null;
    const g = eciToGeodetic(pv.position, gstime(new Date(ms)));
    const lat = g.latitude * R2D, lon = g.longitude * R2D, alt = g.height;
    let sunlit = true;
    if (sunVec) {
      const p = toXYZ(lat, lon, 1 + alt / 6371);
      const d = p[0] * sunVec[0] + p[1] * sunVec[1] + p[2] * sunVec[2];
      const perp2 = p[0] ** 2 + p[1] ** 2 + p[2] ** 2 - d * d;
      sunlit = !(d < 0 && perp2 < 1);
    }
    return { lat, lon, alt, sunlit };
  }
}
