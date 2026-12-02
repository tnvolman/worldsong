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
const iss = JSON.parse(fs.readFileSync('tests/fixtures/iss.json', 'utf8'));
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

test('the Sun picks the mood from Kp, with hysteresis at the edges', () => {
  assert.equal(C.moodFromKp(0.4), 'calm');
  assert.equal(C.moodFromKp(2.99), 'calm');
  assert.equal(C.moodFromKp(3), 'unsettled');
  assert.equal(C.moodFromKp(4.9), 'unsettled');
  assert.equal(C.moodFromKp(5), 'storm');
  assert.equal(C.moodFromKp(4.6, 'storm'), 'storm');      // stays stormy until it really drops
  assert.equal(C.moodFromKp(4.4, 'storm'), 'unsettled');
  assert.equal(C.moodFromKp(2.7, 'unsettled'), 'unsettled');
  assert.equal(C.moodFromKp(2.5, 'unsettled'), 'calm');
  assert.equal(C.moodFromKp(NaN, 'storm'), 'storm');       // no data: keep the mood
});

test('every mood keeps every note in its scale', () => {
  for (const mood of Object.keys(C.MOODS)) {
    for (let p = 0; p < 360; p += 30) {
      const k = C.keyFromMoonPhase(p + 1, mood);
      assert.equal(k.mode, mood);
      for (let d = -5; d < 12; d++) {
        const pc = ((C.degreeToMidi(k, d, 60) - k.rootPc) % 12 + 12) % 12;
        assert.ok(C.MOODS[mood].scale.includes(pc));
      }
    }
  }
  assert.equal(C.keyFromMoonPhase(10, 'nonsense').mode, 'calm');
});

test('Kp now = mean of the last 30 one-minute estimates', () => {
  const est = Array.from({ length: 60 }, (_, i) => [i, i < 30 ? 9 : 2]);
  assert.equal(C.kpNow(est, null), 2);
  assert.equal(C.kpNow([], [0, 4.33]), 4.33);
  assert.equal(C.kpNow(null, null), null);
});

test('solar wind maps to the pad within range', () => {
  const key = C.keyFromMoonPhase(250, 'calm');
  const slow = C.solarPad({ speed: 300, density: 1, bz: 3 }, key);
  const storm = C.solarPad({ speed: 850, density: 30, bz: -15 }, C.keyFromMoonPhase(250, 'storm'));
  assert.ok(slow.cutoff >= 420 && slow.cutoff < 650, `slow cutoff ${slow.cutoff}`);
  assert.ok(storm.cutoff > 3000 && storm.cutoff <= 420 * 2 ** 3 + 1);
  assert.equal(slow.tension, 0);
  assert.equal(storm.tension, 1);
  assert.ok(storm.voices[2].gain > slow.voices[2].gain);
  const median = C.windNow([[5, 300, 1, -2, 4], [4, 900, 1, -2, 4], [3, 310, 2, -1, 4], [2, 320, 1, 0, 4], [1, 305, 1, -3, 4]]);
  assert.equal(median.speed, 310);   // one spike doesn't move the pad
  assert.equal(median.t, 5);
});

test('places read naturally in the Now line', () => {
  assert.equal(C.nearPlace('279 km ESE of Attu Station, Alaska'), 'near Attu Station, Alaska');
  assert.equal(C.nearPlace('Kermadec Islands region'), 'in Kermadec Islands');
  assert.equal(C.nearPlace('northern Mid-Atlantic Ridge'), 'in the northern Mid-Atlantic Ridge');
  assert.equal(C.nearPlace('south of the Fiji Islands'), 'south of the Fiji Islands');
  assert.equal(C.nearPlace('off the coast of Oregon'), 'off the coast of Oregon');
  assert.equal(C.nearPlace('2011 Great Tohoku Earthquake, Japan'), '— the 2011 Great Tohoku Earthquake, Japan');
});

test('Wikipedia filter keeps human edits on Wikipedias only', () => {
  const base = { bot: false, type: 'edit', meta: { domain: 'en.wikipedia.org' } };
  assert.equal(C.isHumanWikipediaEdit(base), true);
  assert.equal(C.isHumanWikipediaEdit({ ...base, type: 'new' }), true);
  assert.equal(C.isHumanWikipediaEdit({ ...base, bot: true }), false);
  assert.equal(C.isHumanWikipediaEdit({ ...base, bot: undefined }), false);
  assert.equal(C.isHumanWikipediaEdit({ ...base, type: 'log' }), false);
  assert.equal(C.isHumanWikipediaEdit({ ...base, type: 'categorize' }), false);
  assert.equal(C.isHumanWikipediaEdit({ ...base, meta: { domain: 'www.wikidata.org' } }), false);
  assert.equal(C.isHumanWikipediaEdit({ ...base, meta: { domain: 'commons.wikimedia.org' } }), false);
  assert.equal(C.isHumanWikipediaEdit(null), false);
});

test('plucks are in key, quiet, deterministic, and capped at 3 a second', () => {
  const key = C.keyFromMoonPhase(250, 'unsettled');
  const e = { id: 2096285174, wiki: 'enwiki', type: 'edit', length: { new: 6248, old: 6266 } };
  const a = C.wikiPluck(e, key), b = C.wikiPluck({ ...e }, key);
  assert.deepEqual(a, b);
  assert.ok(key.scale.includes(((a.midi - key.rootPc) % 12 + 12) % 12));
  assert.ok(a.vel > 0 && a.vel <= 0.14 && Math.abs(a.pan) <= 0.8);
  const big = C.wikiPluck({ ...e, type: 'new', length: { new: 40000, old: 0 } }, key);
  assert.ok(big.vel > a.vel && big.dur > a.dur && big.midi >= 84);
  const cap = new C.RateCap(C.WIKI_MAX_PER_SEC);
  let played = 0;
  for (let t = 0; t < 60000; t += 50) if (cap.take(t)) played++;      // a 20-a-second flood for a minute
  assert.ok(played <= 3 * 60 + 3, `played ${played}`);
  assert.ok(played >= 3 * 60 - 3);
});

test('asteroid gongs and aurora shimmer stay in range and in key', () => {
  const key = C.keyFromMoonPhase(100);
  const small = C.asteroidGong({ diameterM: 15, missLunar: 80 }, key), big = C.asteroidGong({ diameterM: 900, missLunar: 0.5 }, key);
  assert.ok(big.midi < small.midi && big.vel > small.vel && big.decay > small.decay);
  for (const g of [small, big]) assert.ok(key.scale.includes(((g.midi - key.rootPc) % 12 + 12) % 12));
  assert.ok(C.auroraLevel(0.3, 0) === 0 && C.auroraLevel(9, 100) === 1);
  for (const m of C.shimmerNotes(key)) assert.ok(key.scale.includes(((m - key.rootPc) % 12 + 12) % 12));
});
