// Offline render harness: plays a dense, scripted passage through the real performer
// and reports peak / RMS, so levels can be checked without ears.
import { renderOffline } from '../src/performer.js';
import * as C from '../src/composer.js';

const stats = ch => {
  let peak = 0, sum = 0, n = 0, nan = false;
  for (const c of ch) for (let i = 0; i < c.length; i++) {
    const v = c[i];
    if (Number.isNaN(v)) nan = true;
    const a = Math.abs(v);
    if (a > peak) peak = a;
    sum += v * v; n++;
  }
  return { peakDb: +(20 * Math.log10(peak)).toFixed(2), rmsDb: +(20 * Math.log10(Math.sqrt(sum / n))).toFixed(2), nan };
};

window.__renderTest = async () => {
  const key = C.keyFromMoonPhase(260);
  const voice = C.moonVoice(key, 0.58, 390000);
  const busy = await renderOffline(24, key, voice, p => {
    const sp = { pan: 0, gain: 1 };
    for (let t = 0.5; t < 22; t += 2.5) p.playDawn(C.dawnNote({ lat: (t * 7) % 100 - 40, pop: 5e6 }, key), { pan: Math.sin(t), gain: 1 }, t);
    [1, 2.2, 3.4, 4.6].forEach((t, i) => p.playQuake(C.quakeNote({ id: 'q' + i, mag: 4.5 + i * 0.3, depth: 10 }, key), sp, t));
    p.playQuake(C.quakeNote({ id: 'big', mag: 6.8, depth: 138 }, key), sp, 6);
    for (let t = 0.3; t < 20; t += 0.7) p.playQuake(C.quakeNote({ id: 't' + t, mag: 1.2, depth: 5 }, key), { pan: -0.5, gain: 1 }, t);
    [0.2, 5.5, 11, 16.5].forEach(t => p.playIss(C.issNote(30, key), sp, t));
    p.chime(C.issChime('sunrise', key), sp, 9);
    // a geomagnetic storm: fast, dense wind with a strongly southward field, full aurora
    const storm = C.keyFromMoonPhase(260, 'storm');
    p.setPad(C.solarPad({ speed: 850, density: 30, bz: -15 }, storm), 2);
    p.setAurora(1, C.shimmerNotes(storm), 2);
    // Wikipedia at the 3-a-second cap, big edits
    for (let t = 0.1, i = 0; t < 22; t += 1 / 3, i++) p.playPluck(C.wikiPluck({ id: i, wiki: 'enwiki', type: i % 7 ? 'edit' : 'new', length: { new: 9000, old: 10 } }, key), t);
    // a big, close asteroid right on top of the M6.8 gong
    p.playAsteroid(C.asteroidGong({ diameterM: 900, missLunar: 0.3 }, key), 6.02);
  });
  const quiet = await renderOffline(8, key, voice, () => {});
  const calmPad = await renderOffline(10, key, voice, p => p.setPad(C.solarPad({ speed: 330, density: 1, bz: 2 }, key), 1));
  return { busy: stats(busy), droneOnly: stats(quiet), droneWithCalmPad: stats(calmPad) };
};
