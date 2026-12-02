// WORLDSONG relay — a Cloudflare Pages Function at /api/<source>.
// Takes a SOURCE KEY from an allowlist (never a raw URL) and trims large upstream
// files to what the page needs, staying inside the Workers Free plan's 10 ms CPU limit:
// - NOAA real-time solar wind lists newest rows first, so the relay reads only the head.
// - NOAA OVATION aurora (~0.9 MB) is scanned with a hand-rolled integer parser.
// - NASA NeoWs is read with the NASA_API_KEY secret, which never leaves the server.
// - CelesTrak (space station elements) is asked at most once per two hours per Cloudflare
//   location, and an error answer is kept just as long, as CelesTrak's usage policy asks.
// Every upstream request carries a descriptive User-Agent (contact from the CONTACT variable).

import { isDate, nextDay, SOURCES, OMNI_ID, FIRST, gfzUrl, parseGfz, pickOmniParams, omniDataUrl, parseHapiCsv, hapiStatus, cadUrl, parseCad, CELESTRAK_ISS, pickIssOmm, userAgent } from '../../src/history.js';

const SWPC = 'https://services.swpc.noaa.gov';
// Subrequest caching by status: keep good answers, never keep an upstream error
// (a plain cacheTtl would cache a NASA outage page for as long as a good answer).
export const cfCache = ttl => ({ cacheTtlByStatus: { '200-299': ttl, '404': 1, '500-599': 0 }, cacheEverything: true });
const NASA = 'https://api.nasa.gov';
const TTL = { solarwind: 60, kp: 300, aurora: 300, asteroids: 3600, iss: 7200 };

// Rows in NOAA's real-time files are flat JSON objects (no nesting), newest first.
export async function headRows(url, wantActive, maxBytes, fetchImpl = fetch) {
  const res = await fetchImpl(url, { cf: cfCache(30) });
  if (!res.ok || !res.body) throw new Error(`upstream ${res.status}`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '', bytes = 0, active = 0;
  const rows = [];
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.length;
    buf += dec.decode(value, { stream: true });
    for (;;) {
      const s = buf.indexOf('{');
      if (s === -1) { buf = ''; break; }
      const e = buf.indexOf('}', s);
      if (e === -1) { buf = buf.slice(s); break; }
      const row = JSON.parse(buf.slice(s, e + 1));
      rows.push(row);
      if (row.active) active++;
      buf = buf.slice(e + 1);
    }
    if (active >= wantActive || bytes >= maxBytes) break;
  }
  reader.cancel().catch(() => {});
  return rows;
}

const minute = tag => Date.parse(tag.slice(0, 16) + ':00Z');

export async function solarwind({ base, fetchImpl = fetch }) {
  const [wind, mag] = await Promise.all([
    headRows(`${base}/json/rtsw/rtsw_wind_1m.json`, 60, 450000, fetchImpl),
    headRows(`${base}/json/rtsw/rtsw_mag_1m.json`, 60, 300000, fetchImpl),
  ]);
  const field = new Map();
  for (const r of mag) if (r.active) field.set(minute(r.time_tag), r);
  const rows = wind
    .filter(r => r.active && typeof r.proton_speed === 'number')
    .slice(0, 60)
    .map(r => {
      const t = minute(r.time_tag), m = field.get(t) || {};
      return [t, r.proton_speed, r.proton_density ?? null, m.bz_gsm ?? null, m.bt ?? null];
    });
  const src = wind.find(r => r.active);
  return { spacecraft: src ? src.source : null, fields: ['t', 'speed', 'density', 'bz', 'bt'], rows };
}

async function getJSON(url, ttl, fetchImpl) {
  const r = await fetchImpl(url, { cf: cfCache(ttl) });
  if (!r.ok) throw new Error(`upstream ${r.status}`);
  return r.json();
}

export async function kp({ base, fetchImpl = fetch }) {
  const [m1, h3] = await Promise.all([
    getJSON(`${base}/json/planetary_k_index_1m.json`, 60, fetchImpl),
    getJSON(`${base}/products/noaa-planetary-k-index.json`, 300, fetchImpl),
  ]);
  const estimated = m1.slice(-60)
    .filter(r => typeof r.estimated_kp === 'number')
    .map(r => [minute(r.time_tag), r.estimated_kp]);
  const last = h3[h3.length - 1];
  return { estimated, kp3h: last ? [minute(last.time_tag), last.Kp] : null };
}

// OVATION: {"coordinates": [[lon, lat, probability %], ...]} on a 1° grid (65,160 points, ~0.9 MB).
// Scanned as raw bytes (no text decoding, no JSON.parse): ~3 ms. Returns 2° cells poleward
// of 40° with probability ≥ 3, plus the equatorward edge of ≥ 10 % in each hemisphere.
export function parseOvation(input) {
  const b = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const head = new TextDecoder().decode(b.subarray(0, 400));
  const field = name => { const m = new RegExp(`"${name}":\\s*"([^"]+)"`).exec(head); return m ? m[1] : null; };
  const key = [34, 99, 111, 111, 114, 100, 105, 110, 97, 116, 101, 115, 34]; // "coordinates"
  const n = b.length;
  let i = 0;
  search: for (; i < n; i++) { for (let k = 0; k < key.length; k++) if (b[i + k] !== key[k]) continue search; break; }
  if (i >= n) throw new Error('no coordinates');
  while (i < n && b[i] !== 91) i++;
  i++;
  const grid = new Uint8Array(180 * 91);
  let max = 0, northEdge = null, southEdge = null, points = 0;
  let idx = 0, lon = 0, lat = 0, num = 0, neg = false, inNum = false, frac = false, depth = 0;
  for (; i < n; i++) {
    const c = b[i];
    if (c >= 48 && c <= 57) { if (!frac) { num = num * 10 + (c - 48); inNum = true; } continue; }
    if (c === 46 && inNum) { frac = true; continue; }
    if (c === 45) { neg = true; continue; }
    if (inNum) {
      const v = neg ? -num : num;
      num = 0; neg = false; inNum = false; frac = false;
      if (idx === 0) lon = v;
      else if (idx === 1) lat = v;
      else {
        points++;
        if (v > max) max = v;
        if (v >= 10) {
          if (lat > 0 && (northEdge === null || lat < northEdge)) northEdge = lat;
          if (lat < 0 && (southEdge === null || lat > southEdge)) southEdge = lat;
        }
        if (v >= 3 && (lat >= 40 || lat <= -40)) {
          const k = ((lat + 90) >> 1) * 180 + ((((lon % 360) + 360) % 360) >> 1);
          if (v > grid[k]) grid[k] = Math.min(255, v);
        }
      }
      idx = idx === 2 ? 0 : idx + 1;
    }
    if (c === 91) depth++;
    else if (c === 93) { if (depth === 0) break; depth--; }
  }
  const cells = [];
  for (let cy = 0; cy < 91; cy++) for (let cx = 0; cx < 180; cx++) {
    const v = grid[cy * 180 + cx];
    if (v) cells.push(cx * 2 + 1, cy * 2 - 89, v);
  }
  return { observed: field('Observation Time'), forecast: field('Forecast Time'), points, max, northEdge, southEdge, cells };
}

export async function aurora({ base, fetchImpl = fetch }) {
  const r = await fetchImpl(`${base}/json/ovation_aurora_latest.json`, { cf: cfCache(240) });
  if (!r.ok) throw new Error(`upstream ${r.status}`);
  return parseOvation(new Uint8Array(await r.arrayBuffer()));
}

export async function asteroids({ env, fetchImpl = fetch, now = Date.now() }) {
  const key = env && env.NASA_API_KEY;
  if (!key) { const e = new Error('no key'); e.code = 'no_key'; throw e; }
  const day = ms => new Date(ms).toISOString().slice(0, 10);
  const url = `${(env && env.NASA_BASE) || NASA}/neo/rest/v1/feed?start_date=${day(now)}&end_date=${day(now + 86400000)}&api_key=${encodeURIComponent(key)}`;
  const r = await fetchImpl(url, { cf: cfCache(3600) });
  if (!r.ok) throw new Error(`upstream ${r.status}`);   // never echo the URL: it holds the key
  const j = await r.json();
  const out = [];
  for (const list of Object.values(j.near_earth_objects || {})) {
    for (const o of list) {
      for (const c of o.close_approach_data || []) {
        if (c.orbiting_body !== 'Earth' || typeof c.epoch_date_close_approach !== 'number') continue;
        const m = o.estimated_diameter && o.estimated_diameter.meters;
        out.push([
          c.epoch_date_close_approach, String(o.name),
          m ? Math.round((m.estimated_diameter_min + m.estimated_diameter_max) / 2) : null,
          +(+c.miss_distance.lunar).toFixed(2), +(+c.relative_velocity.kilometers_per_second).toFixed(2),
          !!o.is_potentially_hazardous_asteroid, String(o.nasa_jpl_url || ''), String(o.id),
        ]);
      }
    }
  }
  out.sort((a, b) => a[0] - b[0]);
  return { fields: ['t', 'name', 'diameterM', 'missLunar', 'speedKms', 'hazardous', 'jplUrl', 'id'], approaches: out };
}

// ---------- Time Machine (Phase 4): one UTC day of history, ?date=YYYY-MM-DD ----------
// Past days never change, so they are cached for a month; today and yesterday for an hour.
function needDate(query, first, now) {
  const d = query && query.get('date');
  if (!isDate(d) || d < first || d > new Date(now).toISOString().slice(0, 10)) {
    const e = new Error('bad date'); e.code = 'bad_request'; throw e;
  }
  return d;
}
export const historyTtl = (d, now) => (Date.parse(nextDay(d) + 'T00:00:00Z') < now - 2 * 86400000 ? 2592000 : 3600);

export async function kphist({ query, env, fetchImpl = fetch, now = Date.now() }) {
  const d = needDate(query, FIRST.kp, now);
  const url = gfzUrl(d).replace(SOURCES.gfz, (env && env.GFZ_BASE) || SOURCES.gfz);
  return { date: d, kp: parseGfz(await getJSON(url, historyTtl(d, now), fetchImpl)), source: 'GFZ Potsdam Kp index (CC BY 4.0)' };
}

export async function omni({ query, env, fetchImpl = fetch, now = Date.now() }) {
  const d = needDate(query, FIRST.omni, now);
  const base = (env && env.HAPI_BASE) || SOURCES.hapi;
  // No edge caching of these two calls: CDAWeb sends its errors with HTTP 200.
  // The relay's own cache keeps the finished answer instead.
  const ri = await fetchImpl(`${base}/info?id=${OMNI_ID}`);
  if (!ri.ok) throw new Error(`upstream ${ri.status}`);
  const chosen = pickOmniParams(await ri.json());
  if (!chosen) throw new Error('no speed parameter');
  const r = await fetchImpl(omniDataUrl(base, d, chosen));
  if (!r.ok) throw new Error(`upstream ${r.status}`);
  const text = await r.text(), code = hapiStatus(text);
  if (code !== 1200 && code !== 1201) throw new Error(`hapi ${code}`);
  const rows = code === 1201 ? [] : parseHapiCsv(text, chosen);
  // OMNI runs weeks behind; an empty day may fill in later, so keep it only a day.
  return { date: d, fields: ['t', 'speed', 'density', 'bz', 'bt'], rows, params: chosen.map(c => c.name), source: `NASA CDAWeb ${OMNI_ID} (hourly OMNI)`, ...(rows.length ? {} : { cacheFor: 86400 }) };
}

export async function cad({ query, env, fetchImpl = fetch, now = Date.now() }) {
  const d = needDate(query, FIRST.cad, now);
  const j = await getJSON(cadUrl((env && env.CAD_BASE) || SOURCES.cad, d), historyTtl(d, now), fetchImpl);
  return { date: d, approaches: parseCad(j, d), source: 'NASA/JPL SBDB close-approach data' };
}

// Space station elements from CelesTrak. Good or bad, the answer is kept at the edge for two
// hours, so CelesTrak sees at most one query per location in that time and none right after an error.
export async function iss({ env, fetchImpl = fetch }) {
  const url = (env && env.CELESTRAK_URL) || CELESTRAK_ISS;
  const r = await fetchImpl(url, { cf: { cacheTtlByStatus: { '200-299': 7200, '300-599': 7200 }, cacheEverything: true } });
  if (!r.ok) throw new Error(`upstream ${r.status}`);
  const omm = pickIssOmm(await r.json().catch(() => null));
  if (!omm) throw new Error('no elements');
  return { omm, source: 'CelesTrak' };
}

const CACHE_V = 2;
const HANDLERS = { solarwind, kp, aurora, asteroids, kphist, omni, cad, iss };
const DATED = new Set(['kphist', 'omni', 'cad']);

const json = (body, status, maxAge = 0) => new Response(JSON.stringify(body), {
  status,
  headers: {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': maxAge ? `private, max-age=${Math.round(maxAge / 2)}` : 'no-store',
    'x-content-type-options': 'nosniff',
  },
});

export async function onRequestGet(context) {
  const { params, env, request } = context;
  const key = String(params.source || '');
  const handler = Object.prototype.hasOwnProperty.call(HANDLERS, key) ? HANDLERS[key] : null;
  if (!handler) return json({ error: 'unknown source' }, 404);

  const now = Date.now();
  const query = new URL(request.url).searchParams;
  let ttl = TTL[key], suffix = '';
  if (DATED.has(key)) {
    const d = query.get('date');
    if (!isDate(d)) return json({ error: 'date must be YYYY-MM-DD' }, 400);
    ttl = historyTtl(d, now); suffix = `?date=${d}`;
  }
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  // Bump CACHE_V when an answer's shape or content changes, so old copies are ignored.
  const cacheKey = new Request(new URL(`/__relay-cache/v${CACHE_V}/${key}${suffix}`, request.url).toString());
  if (cache) {
    const hit = await cache.match(cacheKey).catch(() => null);
    if (hit) return hit;
  }
  try {
    const ua = userAgent(env && env.CONTACT);
    const fetchUA = (url, init = {}) => fetch(url, { ...init, headers: { 'user-agent': ua, ...(init.headers || {}) } });
    const body = await handler({ base: (env && env.SWPC_BASE) || SWPC, env, query, fetchImpl: fetchUA, now });
    if (body.cacheFor) { ttl = Math.min(ttl, body.cacheFor); delete body.cacheFor; }
    body.relayedAt = now;
    const res = json(body, 200, ttl);
    if (cache) {
      const store = new Response(res.clone().body, res);
      store.headers.set('cache-control', `public, max-age=${ttl - 5}`);
      context.waitUntil(cache.put(cacheKey, store).catch(() => {}));
    }
    return res;
  } catch (e) {
    if (e && e.code === 'no_key') return json({ error: 'no key' }, 424);
    if (e && e.code === 'bad_request') return json({ error: 'date out of range' }, 400);
    return json({ error: 'upstream unavailable' }, 424);
  }
}
