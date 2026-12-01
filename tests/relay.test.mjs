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
  const out = await solarwind('https://x', f);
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
  const out = await kp('https://x', f);
  assert.equal(out.estimated.length, 60);
  assert.deepEqual(out.kp3h, [Date.UTC(2026, 11, 1, 0, 0), 0.67]);
});

test('relay refuses anything outside its allowlist', async () => {
  for (const source of ['constructor', '__proto__', 'https://evil.example', 'aurora']) {
    const res = await onRequestGet({ params: { source }, env: {}, request: new Request('https://worldsong.pages.dev/api/x'), waitUntil() {} });
    assert.equal(res.status, 404, source);
  }
});

test('relay answers 502, not a crash, when NOAA is down', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('down', { status: 503 });
  try {
    const res = await onRequestGet({ params: { source: 'solarwind' }, env: {}, request: new Request('https://worldsong.pages.dev/api/solarwind'), waitUntil() {} });
    assert.equal(res.status, 502);
  } finally { globalThis.fetch = realFetch; }
});
