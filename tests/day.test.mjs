// Day of Earth composer: deterministic, complete, honest about missing layers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { composeDay, padFromRow, scoreKeyAt, SECONDS, SPEED, PHRASE } from '../src/day-compose.js';

const cities = JSON.parse(fs.readFileSync(new URL('../public/data/cities.json', import.meta.url))).rows.slice(0, 2500);
const iss = JSON.parse(fs.readFileSync(new URL('./fixtures/iss.json', import.meta.url))).omm;
const date = '2026-11-30', t0 = Date.parse(date + 'T00:00:00Z');
const quakes = [
  { id: 'a', t: t0 + 3600000, lat: 38, lon: 142, depth: 20, mag: 7.1, place: '100 km E of X', url: 'u' },
  { id: 'b', t: t0 + 3600500, lat: 38.1, lon: 142.1, depth: 15, mag: 5.5, place: 'Y', url: '' },
  { id: 'c', t: t0 + 7200000, lat: 10, lon: -80, depth: 5, mag: 1.2, place: 'Z', url: '' },
];
const wind = Array.from({ length: 1440 }, (_, m) => [t0 + m * 60000, 400 + m / 10, 5, -3, 6]);
const kp = [[t0, 1], [t0 + 3 * 3600000, 5.7], [t0 + 6 * 3600000, 2]];
const full = { date, quakes, wind, kp, iss: [iss], rocks: [{ t: t0 + 43200000, name: 'R', diameterM: 300, missLunar: 2, speedKms: 10 }], sources: { quakes: 'USGS' } };

test('same day in, same score out', () => {
  const a = JSON.stringify(composeDay(full, cities)), b = JSON.stringify(composeDay(full, cities));
  assert.equal(a, b);
});

test('the score covers 180 s and every layer that has data', () => {
  const s = composeDay(full, cities);
  assert.equal(s.seconds, SECONDS);
  assert.equal(SECONDS * SPEED, 86400);
  assert.equal(s.curves.dawn.length, SECONDS);
  assert.equal(s.curves.pad.length, SECONDS);
  assert.equal(s.curves.aurora.length, SECONDS);
  assert.equal(s.iss.length, SECONDS);
  for (let i = 1; i < s.events.length; i++) assert.ok(s.events[i][1] >= s.events[i - 1][1]);
  assert.ok(s.events.every(e => e[1] >= 0 && e[1] < SECONDS + 3));
  const kinds = new Set(s.events.map(e => e[0]));
  for (const k of ['d', 'q', 'i', 'c', 'r']) assert.ok(kinds.has(k), k);
  const gong = s.events.find(e => e[0] === 'q' && e[2] === 'gong');
  assert.ok(Math.abs(gong[1] - 3600 / SPEED) < 0.01, 'the M7.1 lands at 01:00');
  assert.equal(s.notes.quakes.count, 3);
  assert.equal(s.notes.quakes.largest.mag, 7.1);
  assert.equal(s.notes.kp.max, 5.7);
  assert.ok(s.notes.iss.orbits >= 14 && s.notes.iss.orbits <= 17);
  assert.equal(s.notes.asteroids.count, 1);
});

test('key and mood change only on phrase boundaries; the storm moves the mood', () => {
  const s = composeDay(full, cities);
  assert.ok(s.keys.every(k => k[0] % PHRASE === 0));
  assert.equal(scoreKeyAt(s, 0)[1].mode, 'calm');
  assert.ok(s.keys.some(k => k[1].mode === 'storm'), 'Kp 5.7 brings the storm colour');
});

test('missing data → that layer is "not available", never invented', () => {
  const s = composeDay({ date }, cities);
  for (const k of ['quake', 'solarwind', 'aurora', 'iss', 'asteroid', 'humanity']) assert.equal(s.availability[k], false, k);
  assert.ok(s.availability.dawn && s.availability.moon);
  assert.equal(s.curves.pad, null);
  assert.ok(s.events.every(e => e[0] === 'd'));
});

test('field-only solar wind (no speed recorded) still drives the pad and the notes', async () => {
  const fieldOnly = Array.from({ length: 24 }, (_, h) => [t0 + h * 3600000 + 1800000, null, null, h < 12 ? -2 : -26.5, 30]);
  const s = composeDay({ ...full, wind: fieldOnly }, cities);
  assert.ok(s.availability.solarwind);
  assert.equal(s.notes.solarWind.peak, null);
  assert.equal(s.notes.solarWind.minBz, -26.5);
  // Hourly rows sit at :30, so only the first few score-seconds (before 00:30 UTC) are empty.
  assert.ok(s.curves.pad.slice(4).every(r => r), 'a pad setting every second after the first row');
  const wobble = s.curves.pad.slice(4).map(r => r[7]);
  assert.ok(wobble[wobble.length - 1] > wobble[0], 'southward field raises the tension');
  const { cardLines } = await import('../src/card.js');
  assert.match(cardLines(s).join(' / '), /field turned south to -26\.5 nT/);
});

test('pad rows rebuild the pad the performer expects', () => {
  const s = composeDay(full, cities);
  const p = padFromRow(s.curves.pad[10], scoreKeyAt(s, 10)[1]);
  assert.equal(p.voices.length, 4);
  assert.ok(p.cutoff > 400 && p.spread >= 8);
  assert.equal(padFromRow(null, scoreKeyAt(s, 0)[1]), null);
});

import { issAtTrack } from '../src/iss-track.js';
import fsDay from 'node:fs';

test('space station replay follows the stored path; scores and archive keep no orbital elements', () => {
  const rows = [[0, 0, 400, 1], [0, 90, 410, 1], [60, 90, 420, 0]];
  const at = ms => issAtTrack(rows, 0, 1000, ms);
  assert.deepEqual([at(0).lat, at(0).lon, at(0).alt], [0, 0, 400]);
  const mid = at(500);
  assert.ok(Math.abs(mid.lat) < 1e-9 && Math.abs(mid.lon - 45) < 1e-9 && mid.alt === 405, 'halfway along the great circle');
  assert.ok(Math.abs(at(1500).lat - 30) < 1e-9 && Math.abs(at(1500).lon - 90) < 1e-9, 'meridian arc');
  assert.ok(at(-5000).lon === 0 && Math.abs(at(9000).lat - 60) < 1e-9, 'held at the ends');
  assert.equal(issAtTrack(null, 0, 1000, 0), null);
  const s = composeDay({ ...full }, cities);
  assert.ok(!('issElements' in s));
  for (const f of fsDay.readdirSync(new URL('../public/archive/', import.meta.url))) {
    if (f === 'index.json') continue;
    const a = JSON.parse(fsDay.readFileSync(new URL('../public/archive/' + f, import.meta.url), 'utf8'));
    assert.ok(!('issElements' in a), `${f} has no raw elements`);
  }
  assert.ok(!fsDay.existsSync(new URL('../public/data/iss.json', import.meta.url)), 'no elements shipped with the page');
});

// ---- Time Machine: a busy source (rate limit 429, relay 424) is "busy, try again", not "no data".
import { loadDayData } from '../src/day-sources.js';

// Scripted answers per source; each call takes the next one (the last repeats).
function fakeFetch(script) {
  const calls = {};
  const fn = async url => {
    const key = url.includes('usgs.gov') ? 'usgs' : url.match(/\/api\/(\w+)/)[1];
    const list = script[key] || [{ status: 200, body: {} }];
    const n = (calls[key] = (calls[key] || 0) + 1);
    const a = list[Math.min(n, list.length) - 1];
    if (a.throws) throw new TypeError('Failed to fetch');
    return new Response(JSON.stringify(a.body || {}), { status: a.status, headers: a.headers || {} });
  };
  return { fn, calls };
}
const usgsDay = { features: [{ id: 'q1', properties: { time: Date.parse('2011-03-11T05:46:24Z'), mag: 9.1, place: 'near the east coast of Honshu, Japan', url: 'u' }, geometry: { coordinates: [142.4, 38.3, 29] } }] };

async function withFetch(script, f) {
  const real = globalThis.fetch, fake = fakeFetch(script);
  globalThis.fetch = fake.fn;
  try { return await f(fake.calls); } finally { globalThis.fetch = real; }
}

test('Time Machine: a 429 is retried once after the 10 s block, and the data comes through', async () => {
  const waits = [];
  await withFetch({
    usgs: [{ status: 200, body: usgsDay }],
    kphist: [{ status: 429 }, { status: 200, body: { kp: [[Date.parse('2011-03-11T00:00:00Z'), 2.3]] } }],
    omni: [{ status: 200, body: { rows: [] } }],
    cad: [{ status: 200, body: { approaches: [] } }],
  }, async calls => {
    const d = await loadDayData('2011-03-11', { relay: '/api/', wait: async ms => { waits.push(ms); }, onRetry: () => {} });
    assert.equal(calls.kphist, 2, 'one retry');
    assert.equal(waits.length, 1);
    assert.ok(waits[0] >= 10000 && waits[0] <= 11000, `waited ${waits[0]} ms`);
    assert.deepEqual(d.kp, [[Date.parse('2011-03-11T00:00:00Z'), 2.3]]);
    assert.deepEqual(d.busy, []);
    assert.equal(d.quakes.length, 1);
  });
});

test('Time Machine: a source still busy after the retry is listed as busy; real "no data" is not', async () => {
  const told = [];
  await withFetch({
    usgs: [{ throws: true }],
    kphist: [{ status: 424 }],
    omni: [{ status: 404 }],
    cad: [{ status: 429, headers: { 'Retry-After': '4' } }],
  }, async calls => {
    const d = await loadDayData('2011-03-11', { relay: '/api/', wait: async () => {}, onRetry: ms => told.push(ms) });
    assert.equal(calls.usgs, 2);
    assert.equal(calls.kphist, 2);
    assert.equal(calls.cad, 2);
    assert.equal(calls.omni, 1, 'a 404 is an answer: no retry');
    assert.deepEqual(d.busy, ['quakes', 'kp', 'rocks']);
    assert.ok(told.includes(4000), 'Retry-After is honoured');
    assert.equal(d.wind, null);
    const s = composeDay(d, cities);
    assert.deepEqual(s.busy, ['quake', 'aurora', 'asteroid']);
    assert.equal(s.availability.solarwind, false, 'OMNI said nothing: plain "not available"');
    assert.ok(!s.busy.includes('solarwind'));
  });
});

test('a day with no busy source keeps the score unchanged (no busy field)', () => {
  assert.equal('busy' in composeDay(full, cities), false);
  assert.equal('busy' in composeDay({ ...full, busy: [] }, cities), false);
  assert.equal('busy' in composeDay({ ...full, busy: ['kp'] }, cities), false, 'Kp present after all: not busy');
});
