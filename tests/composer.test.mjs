import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import * as C from '../src/composer.js';
import { DawnDetector } from '../src/dawn.js';
import { subsolar, moonState, toXYZ } from '../src/astro.js';
import { IssSource } from '../src/feeds.js';

const cities = JSON.parse(fs.readFileSync('public/data/cities.json', 'utf8')).rows;
const quakes = JSON.parse(fs.readFileSync('public/data/quakes.json', 'utf8')).rows;
const iss = JSON.parse(fs.readFileSync('public/data/iss.json', 'utf8'));
const hash = x => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);

test('the Moon walks the circle of fifths', () => {
  assert.equal(C.keyFromMoonPhase(0).name, 'C');
  assert.equal(C.keyFromMoonPhase(30).name, 'G');
  assert.equal(C.keyFromMoonPhase(359.9).name, 'F');
  assert.equal(C.keyFromMoonPhase(-1).name, 'F');
  const names = new Set(Array.from({ length: 12 }, (_, i) => C.keyFromMoonPhase(i * 30 + 1).rootPc));
  assert.equal(names.size, 12);
});

test('scale degrees land in key, including negative degrees', () => {
  const key = C.keyFromMoonPhase(0);
  assert.equal(C.degreeToMidi(key, 0, 60), 60);
  assert.equal(C.degreeToMidi(key, 5, 60), 72);
  assert.equal(C.degreeToMidi(key, -1, 60), 57);
  for (let p = 0; p < 360; p += 7) {
    const k = C.keyFromMoonPhase(p);
    for (let d = -6; d < 14; d++) {
      const pc = ((C.degreeToMidi(k, d, 48) - k.rootPc) % 12 + 12) % 12;
      assert.ok(k.scale.includes(pc), `degree ${d} out of key`);
    }
  }
});

test('every quake note from the real snapshot is in key, in range, and deterministic', () => {
  const key = C.keyFromMoonPhase(260);
  const notes = quakes.map(r => C.quakeNote({ id: r[0], mag: r[2], depth: r[6] }, key));
  for (const n of notes) {
    const pc = ((n.midi - key.rootPc) % 12 + 12) % 12;
    assert.ok(key.scale.includes(pc));
    assert.ok(n.midi >= 48 && n.midi <= 110, `midi ${n.midi}`);
    assert.ok(n.vel > 0 && n.vel <= 0.95);
  }
  const again = quakes.map(r => C.quakeNote({ id: r[0], mag: r[2], depth: r[6] }, key));
  assert.equal(hash(notes), hash(again));
  assert.equal(notes.filter(n => n.kind === 'gong').length, 1, 'one M6+ (M6.8 Chiapas)');
});

function runDawn(startMs, minutes, stepMs) {
  const d = new DawnDetector(cities);
  const picks = [];
  for (let t = startMs; t <= startMs + minutes * 60000; t += stepMs) picks.push(...d.update(t, subsolar(t)));
  return picks.map(p => [p.window, p.id]);
}

test('dawn chorus picks are the same whatever the step cadence', () => {
  const start = Date.UTC(2026, 11, 1, 4, 30);   // dawn over East Africa and the Gulf
  const a = runDawn(start, 12, 250), b = runDawn(start, 12, 500), c = runDawn(start, 12, 250);
  assert.ok(a.length > 10, `expected sunrises, got ${a.length}`);
  assert.deepEqual(a, c);
  // closing windows can differ only at the very end of the run; compare all but the last
  assert.deepEqual(a.slice(0, -1), b.slice(0, a.length - 1));
});

test('subsolar point is right at the December solstice', () => {
  const s = subsolar(Date.UTC(2026, 11, 21, 12, 0));
  assert.ok(Math.abs(s.lat + 23.44) < 0.05, `lat ${s.lat}`);
  assert.ok(Math.abs(s.lon) < 1.5, `lon ${s.lon}`);
});

test('moon state is sane', () => {
  const m = moonState(Date.UTC(2026, 11, 1, 4, 0));
  assert.ok(m.distKm > 356000 && m.distKm < 407000, `dist ${m.distKm}`);
  assert.ok(m.illum >= 0 && m.illum <= 1);
});

test('ISS sees about one sunrise per orbit', async () => {
  const src = new IssSource(iss);
  src.satrec = null;
  const { json2satrec } = await import('satellite.js');
  src.satrec = json2satrec(iss.omm);
  let last = null, rises = 0, alts = [];
  const start = Date.UTC(2026, 11, 1, 0, 0);
  for (let t = start; t < start + 6 * 3600000; t += 10000) {
    const sun = subsolar(t);
    const s = src.state(t, toXYZ(sun.lat, sun.lon, 1));
    alts.push(s.alt);
    if (last === false && s.sunlit) rises++;
    last = s.sunlit;
  }
  assert.ok(rises >= 3 && rises <= 4, `rises in 6 h: ${rises}`);
  assert.ok(Math.min(...alts) > 400 && Math.max(...alts) < 450, `alt ${Math.min(...alts)}–${Math.max(...alts)}`);
});

test('event spacing keeps swarms musical', () => {
  assert.deepEqual(C.spaceEvents([0, 100, 200, 5000], 1200), [0, 1200, 2400, 5000]);
});
