// Relay tests: NOAA-format rows (same keys, order and spacing as the live files on 2026-12-01),
// streamed in awkward chunk sizes, newest first, with inactive spacecraft interleaved.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { headRows, solarwind, kp, onRequestGet } from '../functions/api/[source].js';

const WIND_KEYS = ['proton_vx_gse', 'proton_vy_gse', 'proton_vz_gse', 'proton_vx_gsm', 'proton_vy_gsm', 'proton_vz_gsm'];
const ALPHA = ['alpha_speed', 'alpha_temperature', 'alpha_density', 'alpha_vx_gse', 'alpha_vy_gse', 'alpha_vz_gse', 'alpha_vx_gsm', 'alpha_vy_gsm', 'alpha_vz_gsm', 'alpha_sample_size'];
const FLAGS = ['max_convergence_flag', 'max_data_flag', 'max_error_count_flag', 'max_processing_flag', 'max_range_flag', 'max_sample_count_flag', 'max_telemetry_flag', 'overall_quality'];
const v = x => x === null ? 'null' : typeof x === 'string' ? `"${x}"` : String(x);
const obj = pairs => '{' + pairs.map(([k, x]) => `"${k}": ${v(x)}`).join(', ') + '}';

function windRow(tag, source, active, speed, density) {
  return obj([['time_tag', tag], ['active', active], ['source', source], ['proton_speed', speed], ['proton_temperature', 42828],
    ['proton_density', density], ...WIND_KEYS.map(k => [k, -318.5]), ['proton_sample_size', 1], ...ALPHA.map(k => [k, null]), ...FLAGS.map(k => [k, 0])]);
}
function magRow(tag, source, active, bz, bt) {
  return obj([['time_tag', tag], ['active', active], ['source', source], ['range', null], ['scale', null], ['sensitivity', null],
    ['manual_mode', false], ['sample_size', 60], ['bt', bt], ['bx_gse', -2.74], ['by_gse', -1.27], ['bz_gse', 2.42], ['theta_gse', 38.73],
    ['phi_gse', 204.8], ['bx_gsm', -2.74], ['by_gsm', -0.73], ['bz_gsm', bz], ['theta_gsm', 42.89], ['phi_gsm', 194.9],
    ['max_telemetry_flag', 0], ['max_data_flag', 0], ['overall_quality', 0]]);
}
const tag = (min, sec = 0) => {
  const d = new Date(Date.UTC(2026, 11, 1, 5, 52) - min * 60000 + sec * 1000);
  return d.toISOString().slice(0, 19);
};

// 24 h of minutes, three spacecraft per minute, only SOLAR1 active (as observed)
const minutes = 1440;
const windText = '[' + Array.from({ length: minutes }, (_, i) => [
  windRow(tag(i), 'SOLAR1', true, 319.7 + i * 0.01, 0.87),
  windRow(tag(i), 'ACE', false, 999, 99),
  ...(i % 2 ? [windRow(tag(i), 'IMAP', false, 888, 88)] : []),
].join(', ')).join(', ') + ']';
const magText = '[' + Array.from({ length: minutes }, (_, i) => [
  magRow(tag(i), 'SOLAR1', true, 2.63 - i * 0.1, 3.88),
  magRow(tag(i, 2), 'IMAP', false, -9, 9),
].join(', ')).join(', ') + ']';

function streamFetch(files, chunk = 997) {
  const pulled = {};
  const f = async url => {
    const key = Object.keys(files).find(k => url.endsWith(k));
    if (!key) return new Response('not found', { status: 404 });
    const bytes = new TextEncoder().encode(files[key]);
    let off = 0;
    pulled[key] = 0;
    const body = new ReadableStream({
      pull(c) {
        if (off >= bytes.length) { c.close(); return; }
        const next = bytes.slice(off, off + chunk);
        off += next.length; pulled[key] += next.length;
        c.enqueue(next);
      },
    });
    return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
  };
  f.pulled = pulled;
  return f;
}

test('headRows stops early and parses rows split across chunks', async () => {
  const f = streamFetch({ 'rtsw_wind_1m.json': windText }, 997);
  const rows = await headRows('https://x/json/rtsw/rtsw_wind_1m.json', 60, 450000, f);
  assert.ok(rows.filter(r => r.active).length >= 60);
  assert.equal(rows[0].source, 'SOLAR1');
  assert.equal(rows[0].time_tag, '2026-12-01T05:52:00');
  assert.ok(f.pulled['rtsw_wind_1m.json'] < windText.length / 10, `read ${f.pulled['rtsw_wind_1m.json']} of ${windText.length} bytes`);
});

test('solarwind keeps only the active spacecraft and joins the magnetic field by minute', async () => {
  const f = streamFetch({ 'rtsw_wind_1m.json': windText, 'rtsw_mag_1m.json': magText }, 4093);
  const out = await solarwind({ base: 'https://x', fetchImpl: f });
  assert.equal(out.spacecraft, 'SOLAR1');
  assert.equal(out.rows.length, 60);
  const [t, speed, density, bz, bt] = out.rows[0];
  assert.equal(t, Date.UTC(2026, 11, 1, 5, 52));
  assert.equal(speed, 319.7);
  assert.equal(density, 0.87);
  assert.equal(bz, 2.63);
  assert.equal(bt, 3.88);
  assert.ok(out.rows.every(r => r[1] < 900), 'no inactive ACE/IMAP rows');
  assert.ok(out.rows.every((r, i) => i === 0 || r[0] < out.rows[i - 1][0]), 'newest first');
  assert.ok(JSON.stringify(out).length < 6000, 'compact');
});

test('kp averages nothing itself but returns the last hour of estimates and the 3-hour Kp', async () => {
  const m1 = JSON.stringify(Array.from({ length: 358 }, (_, i) => ({ estimated_kp: i % 2 ? 1.33 : 0.67, kp: '1M', kp_index: 1, time_tag: tag(-i).replace('T', 'T') })));
  const h3 = JSON.stringify([{ Kp: 1, a_running: 4, station_count: 8, time_tag: '2026-11-30T21:00:00' }, { Kp: 0.67, a_running: 3, station_count: 8, time_tag: '2026-12-01T00:00:00' }]);
  const f = async url => new Response(url.endsWith('planetary_k_index_1m.json') ? m1 : h3, { status: 200 });
  const out = await kp({ base: 'https://x', fetchImpl: f });
  assert.equal(out.estimated.length, 60);
  assert.deepEqual(out.kp3h, [Date.UTC(2026, 11, 1, 0, 0), 0.67]);
});

test('relay refuses anything outside its allowlist', async () => {
  for (const source of ['constructor', '__proto__', 'https://evil.example', 'hasOwnProperty', 'toString']) {
    const res = await onRequestGet({ params: { source }, env: {}, request: new Request('https://worldsong.pages.dev/api/x'), waitUntil() {} });
    assert.equal(res.status, 404, source);
  }
});

test('relay answers 424 (not a 5xx Cloudflare would replace), not a crash, when NOAA is down', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('down', { status: 503 });
  try {
    const res = await onRequestGet({ params: { source: 'solarwind' }, env: {}, request: new Request('https://worldsong.pages.dev/api/solarwind'), waitUntil() {} });
    assert.equal(res.status, 424);
  } finally { globalThis.fetch = realFetch; }
});

// ---------- aurora ----------
import { parseOvation, aurora, asteroids } from '../functions/api/[source].js';

function ovationText(peak = 30) {
  const parts = [];
  for (let lon = 0; lon < 360; lon++) for (let lat = -90; lat <= 90; lat++) {
    const a = Math.abs(lat);
    const v = a > 55 && a < 75 ? Math.round(peak * Math.exp(-((a - 66) ** 2) / 20)) : (a > 85 ? 1 : 0);
    parts.push(`[${lon}, ${lat}, ${v}]`);
  }
  return `{"Observation Time": "2026-12-01T06:32:00Z", "Forecast Time": "2026-12-01T07:52:00Z", "Data Format": "[Longitude, Latitude, Aurora]", "coordinates": [${parts.join(', ')}], "type": "MultiPoint"}`;
}

test('OVATION parser finds the oval, its edge and its peak, from bytes or text', () => {
  const text = ovationText(30);
  for (const input of [text, new TextEncoder().encode(text)]) {
    const r = parseOvation(input);
    assert.equal(r.points, 65160);
    assert.equal(r.max, 30);
    assert.equal(r.observed, '2026-12-01T06:32:00Z');
    assert.equal(r.forecast, '2026-12-01T07:52:00Z');
    assert.ok(r.northEdge >= 58 && r.northEdge <= 62, `north ${r.northEdge}`);
    assert.equal(r.southEdge, -r.northEdge);
    assert.equal(r.cells.length % 3, 0);
    for (let k = 0; k < r.cells.length; k += 3) {
      assert.ok(Math.abs(r.cells[k + 1]) >= 40 && r.cells[k + 2] >= 3);
      assert.ok(r.cells[k] >= 1 && r.cells[k] <= 359);
    }
  }
});

test('OVATION parser is fast enough for the Workers Free CPU limit', () => {
  const bytes = new TextEncoder().encode(ovationText(30));
  parseOvation(bytes);
  const t0 = performance.now();
  for (let i = 0; i < 10; i++) parseOvation(bytes);
  const ms = (performance.now() - t0) / 10;
  assert.ok(ms < 7, `parse took ${ms.toFixed(2)} ms`);
});

test('aurora handler reads OVATION through the relay', async () => {
  const f = async url => url.endsWith('/json/ovation_aurora_latest.json') ? new Response(ovationText(12)) : new Response('', { status: 404 });
  const out = await aurora({ base: 'https://x', fetchImpl: f });
  assert.equal(out.max, 12);
  assert.ok(JSON.stringify(out).length < 40000);
});

// ---------- asteroids ----------
const neo = {
  element_count: 2,
  near_earth_objects: {
    '2026-12-01': [{
      id: '2480883', name: '480883 (2001 YE4)', nasa_jpl_url: 'https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=2480883',
      is_potentially_hazardous_asteroid: true,
      estimated_diameter: { meters: { estimated_diameter_min: 175.6123184804, estimated_diameter_max: 392.6810818086 } },
      close_approach_data: [{ close_approach_date_full: '2026-Dec-01 04:49', epoch_date_close_approach: 1796100540000,
        miss_distance: { lunar: '27.8050974444' }, relative_velocity: { kilometers_per_second: '11.582196334' }, orbiting_body: 'Earth' }],
    }],
    '2026-12-02': [{
      id: '3000001', name: '(2026 WX1)', nasa_jpl_url: 'https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=3000001',
      is_potentially_hazardous_asteroid: false,
      estimated_diameter: { meters: { estimated_diameter_min: 20, estimated_diameter_max: 44 } },
      close_approach_data: [{ epoch_date_close_approach: 1796150000000, miss_distance: { lunar: '3.1' }, relative_velocity: { kilometers_per_second: '7.2' }, orbiting_body: 'Earth' }],
    }],
  },
};

test('asteroids: the key goes only to NASA, never into the answer', async () => {
  const SECRET = 'test-key/with+chars';
  let seen = '';
  const f = async url => { seen = url; return new Response(JSON.stringify(neo), { status: 200 }); };
  const out = await asteroids({ env: { NASA_API_KEY: SECRET }, fetchImpl: f, now: Date.UTC(2026, 11, 1, 6) });
  assert.ok(seen.includes(`api_key=${encodeURIComponent(SECRET)}`));
  assert.ok(seen.includes('start_date=2026-12-01') && seen.includes('end_date=2026-12-02'));
  assert.ok(!JSON.stringify(out).includes('test-key'));
  assert.equal(out.approaches.length, 2);
  const [t, name, d, lunar, speed, haz] = out.approaches[0];
  assert.deepEqual([t, name, d, lunar, speed, haz], [1796100540000, '480883 (2001 YE4)', 284, 27.81, 11.58, true]);
});

test('asteroids: no key → 424 "no key"; NASA error → 424 without the URL', async () => {
  const r1 = await onRequestGet({ params: { source: 'asteroids' }, env: {}, request: new Request('https://w.pages.dev/api/asteroids'), waitUntil() {} });
  assert.equal(r1.status, 424);
  assert.deepEqual(await r1.json(), { error: 'no key' });
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('rate limited', { status: 429 });
  try {
    const r2 = await onRequestGet({ params: { source: 'asteroids' }, env: { NASA_API_KEY: 'k-123' }, request: new Request('https://w.pages.dev/api/asteroids'), waitUntil() {} });
    assert.equal(r2.status, 424);
    assert.ok(!(await r2.text()).includes('k-123'));
  } finally { globalThis.fetch = realFetch; }
});

import { kphist, omni, cad, historyTtl } from '../functions/api/[source].js';

const stub = map => async url => {
  for (const [k, v] of Object.entries(map)) if (url.includes(k)) return new Response(typeof v === 'string' ? v : JSON.stringify(v), { status: 200 });
  return new Response('no', { status: 404 });
};
const q = d => new URLSearchParams({ date: d });

test('Time Machine endpoints: Kp, OMNI and close approaches for one date', async () => {
  const now = Date.parse('2026-12-01T12:00:00Z');
  const k = await kphist({ query: q('1969-07-20'), now, fetchImpl: stub({ 'kp.gfz.de': { Kp: [0.667], datetime: ['1969-07-20T00:00:00Z'] } }) });
  assert.deepEqual(k.kp, [[Date.parse('1969-07-20T00:00:00Z'), 0.667]]);
  const o = await omni({ query: q('1969-07-20'), now, fetchImpl: stub({
    '/info?': { parameters: [{ name: 'V1800', fill: '9999.' }, { name: 'N1800', fill: '999.9' }] },
    '/data?': '1969-07-20T00:30:00.000Z,410,4.2\n',
  }) });
  assert.deepEqual(o.rows, [[Date.parse('1969-07-20T00:30:00Z'), 410, 4.2, null, null]]);
  const c = await cad({ query: q('2026-11-30'), now, fetchImpl: stub({ 'cad.api': { fields: ['des', 'cd', 'dist', 'v_rel', 'h'], data: [['X', '2026-Nov-30 01:02', '0.01', '5', '25']] } }) });
  assert.equal(c.approaches[0].name, 'X');
  await assert.rejects(() => kphist({ query: q('1931-12-31'), now, fetchImpl: stub({}) }), e => e.code === 'bad_request');
  await assert.rejects(() => cad({ query: q('2026-12-02'), now, fetchImpl: stub({}) }), e => e.code === 'bad_request');
  assert.equal(historyTtl('1969-07-20', now), 2592000);
  assert.equal(historyTtl('2026-11-30', now), 3600);
});

test('OMNI: HAPI errors sent with HTTP 200 fail; an empty day is kept only a day', async () => {
  const now = Date.parse('2026-12-01T12:00:00Z');
  const info = { parameters: [{ name: 'Time' }, { name: 'N1800', fill: '999.9' }, { name: 'V1800', fill: '9999.' }] };
  const asked = [];
  const order = await omni({ query: q('2003-10-29'), now, fetchImpl: async url => {
    asked.push(url);
    return new Response(url.includes('/info?') ? JSON.stringify(info) : '2003-10-29T00:30:00.000Z,4.2,1100\n', { status: 200 });
  } });
  assert.match(asked[1], /parameters=N1800,V1800&time\.min=2003-10-29T00:00:00Z&time\.max=2003-10-30T00:00:00Z/);
  assert.deepEqual(order.rows, [[Date.parse('2003-10-29T00:30:00Z'), 1100, 4.2, null, null]]);
  assert.equal(order.cacheFor, undefined);
  const bad = ',\n"status": {"code": 1411, "message": "HAPI error 1411: Parameter out of order"}\n}\n';
  await assert.rejects(() => omni({ query: q('2003-10-29'), now, fetchImpl: stub({ '/info?': info, '/data?': bad }) }), /hapi 1411/);
  const none = await omni({ query: q('2026-11-20'), now, fetchImpl: stub({ '/info?': info, '/data?': '{"HAPI":"2.0","status":{"code":1201,"message":"OK - no data for time range"}}' }) });
  assert.deepEqual(none.rows, []);
  assert.equal(none.cacheFor, 86400);

  const realFetch = globalThis.fetch;
  try {
    globalThis.fetch = stub({ '/info?': info, '/data?': bad });
    const r1 = await onRequestGet({ params: { source: 'omni' }, env: {}, request: new Request('https://x/api/omni?date=2003-10-29'), waitUntil() {} });
    assert.equal(r1.status, 424);
    globalThis.fetch = stub({ '/info?': info, '/data?': '{"HAPI":"2.0","status":{"code":1201,"message":"OK - no data for time range"}}' });
    const r2 = await onRequestGet({ params: { source: 'omni' }, env: {}, request: new Request('https://x/api/omni?date=2026-11-01'), waitUntil() {} });
    assert.equal(r2.status, 200);
    assert.equal(r2.headers.get('cache-control'), 'private, max-age=43200');
    const b2 = await r2.json();
    assert.deepEqual(b2.rows, []);
    assert.equal(b2.cacheFor, undefined);
  } finally { globalThis.fetch = realFetch; }
});

test('relay answers 400 for a malformed date', async () => {
  const res = await onRequestGet({ params: { source: 'kphist' }, env: {}, request: new Request('https://x/api/kphist?date=1969-7-20'), waitUntil() {} });
  assert.equal(res.status, 400);
});


import { iss } from '../functions/api/[source].js';
import { userAgent, pickIssOmm, UA_VERSION } from '../src/history.js';
import fsPkg from 'node:fs';

test('CelesTrak: elements through the relay, error answers kept two hours, never retried here', async () => {
  const seen = [];
  const omm = { OBJECT_NAME: 'ISS (ZARYA)', NORAD_CAT_ID: 25544, EPOCH: '2026-12-01T12:00:00.000000', MEAN_MOTION: 15.5 };
  const good = await iss({ fetchImpl: async (url, init) => { seen.push([url, init]); return new Response(JSON.stringify([omm]), { status: 200 }); } });
  assert.equal(good.omm.NORAD_CAT_ID, 25544);
  assert.match(seen[0][0], /celestrak\.org\/NORAD\/elements\/gp\.php\?CATNR=25544&FORMAT=JSON/);
  assert.deepEqual(seen[0][1].cf.cacheTtlByStatus, { '200-299': 7200, '300-599': 7200 });
  await assert.rejects(() => iss({ fetchImpl: async () => new Response('No GP data found', { status: 200 }) }), /no elements/);
  await assert.rejects(() => iss({ fetchImpl: async () => new Response('Forbidden', { status: 403 }) }), /upstream 403/);
  assert.equal(pickIssOmm({ EPOCH: 'x' }), null);
});

test('every upstream request carries the Worldsong User-Agent; contact only from the environment', async () => {
  assert.equal(userAgent(), 'Worldsong/' + UA_VERSION + ' (+https://worldsong.si) live Earth data turned into music');
  assert.match(userAgent('hello@worldsong.si'), /\(\+https:\/\/worldsong\.si; hello@worldsong\.si\)/);
  assert.doesNotMatch(userAgent('two words'), /two/);
  const pkg = JSON.parse(fsPkg.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.version.split('.').slice(0, 2).join('.'), UA_VERSION, 'UA_VERSION in src/history.js follows package.json');
  const realFetch = globalThis.fetch, agents = [];
  try {
    globalThis.fetch = async (url, init = {}) => { agents.push(init.headers && init.headers['user-agent']); return new Response('[]', { status: 200 }); };
    await onRequestGet({ params: { source: 'kp' }, env: { CONTACT: 'hello@worldsong.si' }, request: new Request('https://x/api/kp'), waitUntil() {} });
  } finally { globalThis.fetch = realFetch; }
  assert.ok(agents.length && agents.every(a => a === userAgent('hello@worldsong.si')));
  const src = fsPkg.readFileSync(new URL('../scripts/days.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /private art project/);
  assert.match(src, /H\.userAgent\(env\.WORLDSONG_CONTACT\)/);
});
