// Parsers for the Time Machine's sources (shapes checked against the real services, 2026-12-01).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as H from '../src/history.js';
import { decodeMiniseed } from '../src/mseed.js';
import { toAudio } from '../src/seismo.js';

test('dates are validated strictly', () => {
  assert.ok(H.isDate('1969-07-20'));
  for (const bad of ['1969-7-20', '2026-02-30', 'nope', '', null]) assert.equal(H.isDate(bad), false);
  assert.equal(H.nextDay('2026-12-31'), '2027-01-01');
});

test('USGS: older days ask only for M2.5+', () => {
  assert.match(H.usgsUrl('1969-07-20'), /minmagnitude=2\.5/);
  assert.doesNotMatch(H.usgsUrl('2026-11-30'), /minmagnitude/);
  const q = H.parseUsgs({ features: [
    { id: 'b', properties: { mag: 5.1, time: 20, place: 'B', url: 'u' }, geometry: { coordinates: [10, 20, 33] } },
    { id: 'a', properties: { mag: null, time: 10 }, geometry: { coordinates: [0, 0, 0] } },
    { id: 'c', properties: { mag: 2.0, time: 5, place: 'C' }, geometry: { coordinates: [1, 2] } },
  ] });
  assert.deepEqual(q.map(x => x.id), ['c', 'b']);
  assert.equal(q[0].depth, 10);
  assert.equal(q[1].lat, 20);
});

test('GFZ Kp (real response shape)', () => {
  const j = { Kp: [0.667, 1.333, -1], datetime: ['1969-07-20T00:00:00Z', '1969-07-20T03:00:00Z', '1969-07-20T06:00:00Z'], meta: { license: 'CC BY 4.0' } };
  assert.deepEqual(H.parseGfz(j), [[Date.parse('1969-07-20T00:00:00Z'), 0.667], [Date.parse('1969-07-20T03:00:00Z'), 1.333]]);
});

test('OMNI via HAPI: parameters picked from /info, fills dropped', () => {
  const info = { parameters: [{ name: 'Time' }, { name: 'ABS_B1800', fill: '999.9' }, { name: 'BZ_GSM1800', fill: '999.9' }, { name: 'N1800', fill: '999.9' }, { name: 'V1800', fill: '9999.' }] };
  const chosen = H.pickOmniParams(info);
  // Same order as /info (HAPI refuses any other order with error 1411).
  assert.deepEqual(chosen.map(c => c.name), ['ABS_B1800', 'BZ_GSM1800', 'N1800', 'V1800']);
  assert.deepEqual(chosen.map(c => c.role), ['bt', 'bz', 'density', 'speed']);
  const url = H.omniDataUrl('https://x/hapi', '1969-07-20', chosen);
  assert.match(url, /parameters=ABS_B1800,BZ_GSM1800,N1800,V1800&time\.min=1969-07-20T00:00:00Z&time\.max=1969-07-21T00:00:00Z$/);
  assert.ok(!/[?&](start|stop|format)=/.test(url));
  const rows = H.parseHapiCsv('1969-07-20T00:30:00.000Z,5,-2.5,999.9,410\r\n1969-07-20T01:30:00.000Z,5,-26.5,999.9,9999.0\r\n1969-07-20T02:30:00.000Z,999.9,999.9,999.9,9999.0\r\n', chosen);
  // An hour with only the magnetic field stays (the plasma gap of 29 Oct 2003); an empty hour goes.
  assert.deepEqual(rows, [[Date.parse('1969-07-20T00:30:00Z'), 410, null, -2.5, 5], [Date.parse('1969-07-20T01:30:00Z'), null, null, -26.5, 5]]);
  assert.equal(H.pickOmniParams({ parameters: [{ name: 'N1800' }] }), null);
});

test('HAPI status in the body (CDAWeb sends errors with HTTP 200)', () => {
  assert.equal(H.hapiStatus(',\n"status": {"code": 1411, "message": "HAPI error 1411: Parameter out of order"}\n}\n'), 1411);
  assert.equal(H.hapiStatus('{"HAPI": "2.0", "status": {"code": 1201, "message": "OK - no data for time range"}}'), 1201);
  assert.equal(H.hapiStatus('2003-10-29T00:30:00.000Z,5,-2.5,4,410\n'), 1200);
  assert.equal(H.hapiStatus(''), 1200);
});

test('JPL close approaches (real response shape)', () => {
  const j = { fields: ['des', 'orbit_id', 'jd', 'cd', 'dist', 'dist_min', 'dist_max', 'v_rel', 'v_inf', 't_sigma_f', 'h', 'diameter', 'diameter_sigma', 'fullname'],
    data: [['2026 WK4', '2', '2461376.25', '2026-Dec-01 18:05', '0.01914191405763', '0.019', '0.0192', '14.5004775191548', '14.49', '< 00:01', '26.261', null, null, '       (2026 WK4)'],
           ['433', '9', '0', '2026-Dec-02 01:00', '0.2', '0', '0', '5', '5', '', '10.4', '16.84', null, '433 Eros (A898 PA)']] };
  const a = H.parseCad(j, '2026-12-01');
  assert.equal(a.length, 1);
  assert.equal(a[0].name, '2026 WK4');
  assert.equal(a[0].t, Date.UTC(2026, 11, 1, 18, 5));
  assert.equal(a[0].missLunar, 7.45);
  assert.equal(a[0].estimated, true);
  assert.ok(a[0].diameterM > 10 && a[0].diameterM < 40, `${a[0].diameterM} m`);
  assert.equal(H.parseCad(j, '2026-12-02')[0].diameterM, 16840);
});

test('stations: nearest first', () => {
  const txt = '#Network | Station | Latitude | Longitude | Elevation | SiteName | StartTime | EndTime\nIU|TUC|32.3|-110.78|910|Tucson|1992|\nIU|ANMO|34.946|-106.457|1820|Albuquerque|2002|\n';
  const s = H.parseStations(txt, 35, -106.5);
  assert.deepEqual(s.map(x => x.sta), ['ANMO', 'TUC']);
  assert.ok(s[0].deg < 0.1);
  assert.match(H.dataselectUrl(s[0], Date.UTC(2011, 2, 11, 5, 46, 24), Date.UTC(2011, 2, 11, 6, 46, 24)), /net=IU&sta=ANMO&loc=00&cha=BHZ&starttime=2011-03-11T05:46:24&endtime=2011-03-11T06:46:24/);
});

// A real Steim-2 record is checked in the browser against EarthScope; here a small encoder
// writes one so the decoder's arithmetic is pinned down.
function steim2Record(samples, rate = 40) {
  const rec = new Uint8Array(512), dv = new DataView(rec.buffer);
  rec.set(new TextEncoder().encode('000001D ANMO 00BHZIU'), 0);
  dv.setUint16(20, 2026); dv.setUint16(22, 333); dv.setUint8(24, 0); dv.setUint8(25, 0); dv.setUint8(26, 0); dv.setUint16(28, 0);
  dv.setUint16(30, samples.length); dv.setInt16(32, rate); dv.setInt16(34, 1);
  dv.setUint8(39, 1); dv.setUint16(44, 64); dv.setUint16(46, 48);
  dv.setUint16(48, 1000); dv.setUint16(50, 0); dv.setUint8(52, 11); dv.setUint8(53, 1); dv.setUint8(54, 9);
  const diffs = samples.map((x, i) => (i ? x - samples[i - 1] : 0));
  let f = 64, k = 3, nib = 0, di = 0;   // the first difference (to the previous record) is stored but not used
  dv.setInt32(f + 4, samples[0]); dv.setInt32(f + 8, samples[samples.length - 1]);
  while (di < diffs.length) {
    const chunk = diffs.slice(di, di + 4);
    let w = 0, c;
    if (chunk.length === 4 && chunk.every(d => d >= -128 && d < 128)) { c = 1; chunk.forEach((d, i) => { w |= (d & 0xff) << (24 - 8 * i); }); di += 4; }
    else { c = 2; const d = diffs[di]; w = (1 << 30) | (d & 0x3fffffff); di += 1; }   // one 30-bit difference
    dv.setUint32(f + 4 * k, w >>> 0);
    nib |= c << (30 - 2 * k);
    k++;
    if (k === 16) { dv.setUint32(f, nib >>> 0); f += 64; k = 1; nib = 0; }
  }
  dv.setUint32(f, nib >>> 0);
  return rec;
}

test('miniSEED: Steim-2 decodes back to the samples', () => {
  const s = [969, 975, 980, 996, 996, 1002, 1017, 1016, 2000, -5000, -4990, -4985, 30, 31, 33, 40, 41];
  const t = decodeMiniseed(steim2Record(s));
  assert.deepEqual(Array.from(t.samples), s);
  assert.equal(t.rate, 40);
  assert.equal(t.station, 'IU.ANMO');
  assert.equal(new Date(t.startMs).toISOString(), '2026-11-29T00:00:00.000Z');
  const a = toAudio({ samples: Float64Array.from({ length: 4000 }, (_, i) => 500 + 300 * Math.sin(i / 5)), rate: 40 });
  assert.equal(a.sampleRate, 40000);
  assert.equal(a.speedup, 1000);
  assert.ok(Math.max(...a.samples.map(Math.abs)) <= 0.9001);
});
