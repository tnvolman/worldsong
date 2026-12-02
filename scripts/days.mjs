// Day of Earth — run every hour by .github/workflows/days.yml (or by hand: node scripts/days.mjs).
// 1. Snapshots the feeds whose history is short into data/days/YYYY-MM-DD/, merged by timestamp,
//    so a missed or late run loses nothing (the solar-wind files hold about a day).
// 2. For each finished UTC day that has snapshots but no score yet, composes
//    public/archive/YYYY-MM-DD.json and updates public/archive/index.json.
// Writes .days-commit-msg for the workflow: snapshot-only commits start with [CF-Pages-Skip]
// so Cloudflare doesn't rebuild 24 times a day; a new score deploys.
import fs from 'node:fs';
import path from 'node:path';
import { parseOvation } from '../functions/api/[source].js';
import { composeDay } from '../src/day-compose.js';
import * as H from '../src/history.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DAYS = path.join(ROOT, 'data', 'days');
const ARCHIVE = path.join(ROOT, 'public', 'archive');
const env = process.env;
const SWPC = env.SWPC_BASE || 'https://services.swpc.noaa.gov';
const CELESTRAK = env.CELESTRAK_URL || H.CELESTRAK_ISS;
const base = (url, key) => (env[key] ? url.replace(H.SOURCES[key.split('_')[0].toLowerCase()], env[key]) : url);
const NOW = env.DAYS_NOW ? Date.parse(env.DAYS_NOW) : Date.now();
// Contact (email or URL) from the WORLDSONG_CONTACT repository variable; none is kept in the code.
const HEADERS = { 'user-agent': H.userAgent(env.WORLDSONG_CONTACT) };
const log = (...a) => console.log('[days]', ...a);

// attempts: 1 for sources that ask clients to stop at the first error (CelesTrak).
async function get(url, as = 'json', attempts = 2) {
  let err;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const r = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(45000) });
      if (!r.ok) { err = new Error(`${r.status}`); break; }
      return as === 'json' ? await r.json() : as === 'text' ? await r.text() : new Uint8Array(await r.arrayBuffer());
    } catch (e) { err = e; }
  }
  throw new Error(`${url.split('?')[0]}: ${err && err.message}`);
}

// ---------- storage: one row per line, so git diffs stay small ----------
const dayDir = d => path.join(DAYS, d);
function readRows(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')).rows || []; } catch (e) { return []; }
}
function writeRows(file, fields, rows) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `{"fields":${JSON.stringify(fields)},"rows":[\n${rows.map(r => JSON.stringify(r)).join(',\n')}\n]}\n`);
}
// Merge rows into per-day files by their own timestamp. keyOf/dayOf work on full-resolution rows;
// store() turns a row into what's written (e.g. minute-of-day instead of ms).
function mergeByDay(name, fields, rows, { tOf, store, load }) {
  const byDay = new Map();
  for (const r of rows) {
    const d = H.utcDate(tOf(r));
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d).push(r);
  }
  let added = 0;
  for (const [d, list] of byDay) {
    const file = path.join(dayDir(d), name);
    const have = new Map(readRows(file).map(r => { const full = load(r, d); return [tOf(full), full]; }));
    for (const r of list) { if (!have.has(tOf(r))) added++; have.set(tOf(r), r); }
    const out = [...have.values()].sort((a, b) => tOf(a) - tOf(b)).map(r => store(r, d));
    writeRows(file, fields, out);
  }
  return added;
}
const minuteOf = (t, d) => Math.round((t - H.dayStart(d)) / 60000);
const fromMinute = (m, d) => H.dayStart(d) + m * 60000;
const minute = tag => Date.parse(String(tag).slice(0, 16) + ':00Z');

// ---------- 1. snapshot ----------
async function snapshot() {
  const done = {};
  // Solar wind and field, 1-minute, active spacecraft only.
  try {
    const [wind, mag] = await Promise.all([get(`${SWPC}/json/rtsw/rtsw_wind_1m.json`), get(`${SWPC}/json/rtsw/rtsw_mag_1m.json`)]);
    const field = new Map();
    for (const r of mag) if (r.active) field.set(minute(r.time_tag), r);
    const rows = wind.filter(r => r.active && typeof r.proton_speed === 'number').map(r => {
      const t = minute(r.time_tag), m = field.get(t) || {};
      const n2 = x => (typeof x === 'number' ? Math.round(x * 100) / 100 : null);
      return [t, n2(r.proton_speed), n2(r.proton_density), n2(m.bz_gsm), n2(m.bt)];
    });
    done.wind = mergeByDay('wind.json', ['minute', 'speed', 'density', 'bz', 'bt'], rows, {
      tOf: r => r[0], store: (r, d) => [minuteOf(r[0], d), ...r.slice(1)], load: (r, d) => [fromMinute(r[0], d), ...r.slice(1)],
    });
  } catch (e) { log('solar wind failed:', e.message); }
  // Kp: 1-minute estimates, and the official 3-hour index.
  try {
    const m1 = await get(`${SWPC}/json/planetary_k_index_1m.json`);
    const rows = m1.filter(r => typeof r.estimated_kp === 'number').map(r => [minute(r.time_tag), r.estimated_kp]);
    done.kp1m = mergeByDay('kp1m.json', ['minute', 'kp'], rows, {
      tOf: r => r[0], store: (r, d) => [minuteOf(r[0], d), r[1]], load: (r, d) => [fromMinute(r[0], d), r[1]],
    });
  } catch (e) { log('kp 1m failed:', e.message); }
  try {
    const h3 = await get(`${SWPC}/products/noaa-planetary-k-index.json`);
    const rows = h3.filter(r => r && typeof r.Kp === 'number').map(r => [minute(r.time_tag), r.Kp]);
    done.kp3h = mergeByDay('kp3h.json', ['t', 'kp'], rows, { tOf: r => r[0], store: r => r, load: r => r });
  } catch (e) { log('kp 3h failed:', e.message); }
  // Aurora oval summary (the full grid stays upstream).
  try {
    const o = parseOvation(await get(`${SWPC}/json/ovation_aurora_latest.json`, 'bytes'));
    const t = Date.parse(o.observed);
    if (!Number.isNaN(t)) done.aurora = mergeByDay('aurora.json', ['t', 'max', 'northEdge', 'southEdge'], [[t, o.max, o.northEdge, o.southEdge]], { tOf: r => r[0], store: r => r, load: r => r });
  } catch (e) { log('aurora failed:', e.message); }
  // Space station orbital elements, one per epoch. CelesTrak asks for at most one query an
  // hour; every second hour (even UTC hours) is plenty, since its elements change a few times a day.
  if (new Date(NOW).getUTCHours() % 2) log('iss: CelesTrak is asked on even UTC hours only');
  else try {
    const omm = await get(CELESTRAK, 'json', 1);
    if (Array.isArray(omm) && omm[0] && omm[0].EPOCH) {
      const d = H.utcDate(NOW), file = path.join(dayDir(d), 'iss.json');
      let have = [];
      try { have = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { /* new day */ }
      const byEpoch = new Map(have.map(o => [o.EPOCH, o]));
      const before = byEpoch.size;
      for (const o of omm) byEpoch.set(o.EPOCH, o);
      fs.mkdirSync(dayDir(d), { recursive: true });
      fs.writeFileSync(file, JSON.stringify([...byEpoch.values()].sort((a, b) => (a.EPOCH < b.EPOCH ? -1 : 1)), null, 0) + '\n');
      done.iss = byEpoch.size - before;
    }
  } catch (e) { log('iss failed:', e.message); }
  log('snapshot', JSON.stringify(done));
  return done;
}

// ---------- 2. compose finished days ----------
function loadDayData(d) {
  const load = (name, conv) => readRows(path.join(dayDir(d), name)).map(conv);
  const wind = load('wind.json', r => [fromMinute(r[0], d), ...r.slice(1)]);
  const kp = [];
  for (const dd of [H.utcDate(H.dayStart(d) - H.DAY_MS), d]) {
    kp.push(...readRows(path.join(dayDir(dd), 'kp3h.json')));
    kp.push(...readRows(path.join(dayDir(dd), 'kp1m.json')).map(r => [fromMinute(r[0], dd), r[1]]));
  }
  kp.sort((a, b) => a[0] - b[0]);
  const aurora = load('aurora.json', r => r);
  const iss = [];
  for (const dd of [H.utcDate(H.dayStart(d) - H.DAY_MS), d, H.nextDay(d)]) {
    try { iss.push(...JSON.parse(fs.readFileSync(path.join(dayDir(dd), 'iss.json'), 'utf8'))); } catch (e) { /* none */ }
  }
  return { wind, kp, aurora, iss };
}

function pendingDays() {
  if (!fs.existsSync(DAYS)) return [];
  const today = H.utcDate(NOW);
  return fs.readdirSync(DAYS).filter(H.isDate).sort()
    .filter(d => d < today && NOW >= H.dayStart(d) + H.DAY_MS + 30 * 60000)
    .filter(d => !fs.existsSync(path.join(ARCHIVE, `${d}.json`)));
}

async function composeFinished(cities) {
  const written = [];
  for (const d of pendingDays().slice(0, 3)) {
    const ageH = (NOW - H.dayStart(d) - H.DAY_MS) / 3600000;
    const snap = loadDayData(d);
    let quakes = null, rocks = null, kpExtra = [];
    try { quakes = H.parseUsgs(await get(base(H.usgsUrl(d), 'USGS_BASE'))); } catch (e) { log(d, 'quakes failed:', e.message); }
    try { rocks = H.parseCad(await get(H.cadUrl(env.CAD_BASE, d)), d); } catch (e) { log(d, 'asteroids failed:', e.message); }
    if (!snap.kp.length) {
      try { kpExtra = H.parseGfz(await get(base(H.gfzUrl(d), 'GFZ_BASE'))); } catch (e) { log(d, 'gfz failed:', e.message); }
    }
    // Wait for the earthquake catalogue (up to 2 days) rather than publish a day without it.
    if (!quakes && ageH < 48) { log(d, 'waiting for USGS'); continue; }
    const data = {
      date: d, composedAt: NOW, quakes, rocks,
      wind: snap.wind, kp: snap.kp.length ? snap.kp : kpExtra, aurora: snap.aurora, iss: snap.iss,
      sources: {
        quakes: 'USGS earthquake catalogue (FDSN)',
        wind: 'NOAA SWPC real-time solar wind, saved hourly',
        kp: snap.kp.length ? 'NOAA SWPC planetary K index, saved hourly' : 'GFZ Potsdam Kp (CC BY 4.0)',
        aurora: 'NOAA SWPC OVATION aurora, saved hourly',
        iss: 'CelesTrak orbital elements, saved hourly',
        rocks: 'NASA/JPL SBDB close-approach data',
      },
    };
    if (!data.wind.length) data.wind = null;
    if (!data.kp.length) data.kp = null;
    const score = composeDay(data, cities);
    fs.mkdirSync(ARCHIVE, { recursive: true });
    fs.writeFileSync(path.join(ARCHIVE, `${d}.json`), JSON.stringify(score) + '\n');
    written.push({ date: d, score });
    log('composed', d, `${score.events.length} events`);
  }
  if (written.length) updateIndex();
  return written.map(w => w.date);
}

export function updateIndex() {
  const days = fs.readdirSync(ARCHIVE).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().reverse().map(f => {
    const s = JSON.parse(fs.readFileSync(path.join(ARCHIVE, f), 'utf8'));
    const q = s.notes.quakes;
    return {
      date: s.date, key: s.notes.key.start,
      quakes: q ? q.count : null, largest: q && q.largest ? q.largest.mag : null,
      kpMax: s.notes.kp ? s.notes.kp.max : null,
      peakWind: s.notes.solarWind && s.notes.solarWind.peak ? s.notes.solarWind.peak.speed : null,
    };
  });
  fs.writeFileSync(path.join(ARCHIVE, 'index.json'), JSON.stringify({ updated: NOW, days }, null, 1) + '\n');
}

async function main() {
  const cities = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'data', 'cities.json'), 'utf8')).rows;
  if (!env.DAYS_NO_SNAPSHOT) await snapshot();
  const composed = await composeFinished(cities);
  const stamp = new Date(NOW).toISOString().slice(0, 13) + 'Z';
  const msg = composed.length ? `Day of Earth: ${composed.join(', ')}` : `[CF-Pages-Skip] Snapshot ${stamp}`;
  fs.writeFileSync(path.join(ROOT, '.days-commit-msg'), msg + '\n');
  log(msg);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch(e => { console.error(e); process.exit(1); });
