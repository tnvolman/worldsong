// WORLDSONG composer — PURE and deterministic.
// No Tone, no DOM, no Date.now(), no Math.random(). Same inputs → same notes.

export const CIRCLE_OF_FIFTHS = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5];
export const NOTE_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
// The Sun picks the mood from the Kp index. Each mood is a five-note colour of its mode,
// chosen so overlapping bells never grind (except storms, which should).
export const MOODS = {
  calm: { name: 'major', scale: [0, 2, 4, 7, 9], padThird: 16, label: 'calm' },          // major pentatonic
  unsettled: { name: 'Dorian', scale: [0, 3, 5, 7, 9], padThird: 15, label: 'unsettled' }, // minor 3rd + major 6th
  storm: { name: 'Phrygian', scale: [0, 1, 5, 7, 8], padThird: 13, label: 'storm' },       // flat 2nd, flat 6th
};
export const SCALES = { calm: MOODS.calm.scale };

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const norm = (x, a, b) => clamp((x - a) / (b - a), 0, 1);
export const mtof = m => 440 * 2 ** ((m - 69) / 12);

export function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

export function mulberry32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The Moon sets the key: 12 keys per lunation, stepping around the circle of fifths.
export function keyFromMoonPhase(phaseDeg, mood = 'calm') {
  const p = ((phaseDeg % 360) + 360) % 360;
  const index = Math.floor(p / 30);
  const rootPc = CIRCLE_OF_FIFTHS[index];
  const m = MOODS[mood] || MOODS.calm;
  return { index, rootPc, name: NOTE_NAMES[rootPc], mode: MOODS[mood] ? mood : 'calm', modeName: m.name, scale: m.scale };
}

// Kp 0–3 calm, 3–5 unsettled, 5+ storm, with a little hysteresis so a Kp hovering
// on a boundary doesn't flip the mood back and forth.
export function moodFromKp(kp, prev = 'calm') {
  if (typeof kp !== 'number' || Number.isNaN(kp)) return prev;
  if (kp >= 5 || (prev === 'storm' && kp >= 4.5)) return 'storm';
  if (kp >= 3 || (prev === 'unsettled' && kp >= 2.6) || (prev === 'storm' && kp >= 2.6)) return 'unsettled';
  return 'calm';
}

// Mean of the last 30 one-minute estimates (rows: [t, kp]); falls back to the 3-hour Kp.
export function kpNow(estimated, kp3h) {
  const recent = (estimated || []).slice(-30).map(r => r[1]).filter(v => typeof v === 'number');
  if (recent.length) return recent.reduce((a, b) => a + b, 0) / recent.length;
  return kp3h ? kp3h[1] : null;
}

// ---------- Solar wind ----------
const median = xs => { const v = xs.filter(x => typeof x === 'number').sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; };

// rows: [t, speed, density, bz, bt], newest first. Median of the latest 10 smooths spikes.
export function windNow(rows) {
  const r = (rows || []).slice(0, 10);
  if (!r.length) return null;
  return { t: r[0][0], speed: median(r.map(x => x[1])), density: median(r.map(x => x[2])), bz: median(r.map(x => x[3])), bt: median(r.map(x => x[4])) };
}

// Speed → brightness, density → thickness, southward Bz → tension.
export function solarPad(w, key) {
  const b = norm(Math.log(w.speed || 400), Math.log(280), Math.log(750));
  const thick = norm(Math.log10(Math.max(w.density ?? 3, 0.1)), Math.log10(0.7), Math.log10(15));
  const tension = norm(-(w.bz ?? 0), 0, 10);
  const third = (MOODS[key.mode] || MOODS.calm).padThird;
  return {
    brightness: b, thickness: thick, tension,
    cutoff: 420 * 2 ** (b * 3),
    spread: 8 + 32 * thick,
    voices: [
      { midi: 48 + key.rootPc, gain: 0.5 },
      { midi: 55 + key.rootPc, gain: 0.36 },
      { midi: 60 + key.rootPc, gain: 0.12 + 0.24 * thick },
      { midi: 48 + key.rootPc + third, gain: 0.05 + 0.25 * thick },
    ],
    tensionVoice: { midi: 54 + key.rootPc, gain: 0.3 * tension },
    wobble: tension,
  };
}

// "279 km ESE of Attu Station, Alaska" → "near Attu Station, Alaska"
export function nearPlace(place) {
  const p = (place || 'an unnamed place').trim();
  // USGS renames the famous ones: "2011 Great Tohoku Earthquake, Japan".
  if (/^\d{4}\s.*\bearthquake/i.test(p)) return `— the ${p}`;
  const m = /^\d+\s*km\s+[NSEW]{1,3}\s+of\s+(.+)$/.exec(p);
  if (m) return `near ${m[1]}`;
  if (/^(north|south|east|west|northeast|northwest|southeast|southwest)\s+of\b|^(off|near) the\b/i.test(p)) return p;
  if (/^(northern|southern|eastern|western|central)\b/.test(p)) return `in the ${p.replace(/ region$/, '')}`;
  return `in ${p.replace(/ region$/, '')}`;
}

export function degreeToMidi(key, degree, base) {
  const s = key.scale, n = s.length;
  const oct = Math.floor(degree / n), d = ((degree % n) + n) % n;
  return base + key.rootPc + 12 * oct + s[d];
}

// ---------- Dawn chorus ----------
export const DAWN_WINDOW_MS = 2500;

export function dawnNote(city, key) {
  const deg = Math.round(norm(city.lat, -45, 65) * 8);
  return {
    midi: degreeToMidi(key, deg, 60),
    vel: 0.14 + 0.36 * norm(Math.log10(city.pop), 4.6, 7.3),
    dur: 2.2,
  };
}

// Deterministic selection: time is cut into absolute 2.5 s windows; each window
// sounds its most populous sunrise (ties → lower GeoNames id).
export function pickDawnWindows(crossings) {
  const best = new Map();
  for (const c of crossings) {
    const w = Math.floor(c.t / DAWN_WINDOW_MS);
    const b = best.get(w);
    if (!b || c.pop > b.pop || (c.pop === b.pop && c.id < b.id)) best.set(w, c);
  }
  return [...best.entries()].sort((a, b) => a[0] - b[0]).map(([w, c]) => ({ window: w, ...c }));
}

// How much of humanity the sunrise line is touching right now → 0..1
export function dawnLevel(popAtDawn) {
  return clamp(Math.log10(1 + popAtDawn / 1e5) / 2.6, 0, 1);
}

// ---------- Earthquakes ----------
export function quakeNote(q, key) {
  if (q.mag < 2.5) {
    return {
      kind: 'tick',
      midi: degreeToMidi(key, fnv1a(q.id) % 5, 84),
      vel: 0.035 + 0.045 * norm(q.mag, -0.5, 2.5),
      dur: 0.15,
    };
  }
  const deg = Math.round((1 - norm(q.depth, 0, 300)) * 7);
  const out = {
    kind: q.mag >= 6 ? 'gong' : 'bell',
    midi: degreeToMidi(key, deg, 48),
    vel: clamp(0.32 + 0.13 * (q.mag - 2.5), 0.32, 0.95),
    decay: clamp(1.2 + 1.5 * (q.mag - 2.5), 1.2, 9),
  };
  if (out.kind === 'gong') out.gongMidi = degreeToMidi(key, 0, 36);
  return out;
}

// Spacing so bursts (aftershock swarms) stay musical; deterministic given order.
export function spaceEvents(times, minGapMs) {
  const out = [];
  let last = -Infinity;
  for (const t of times) { const p = Math.max(t, last + minGapMs); out.push(p); last = p; }
  return out;
}

// Surface (Rayleigh) waves travel ~3.5 km/s. Earth radius 6371 km.
export const SURFACE_WAVE_RAD_PER_S = 3.5 / 6371;
export function quakeRing(mag) {
  if (mag >= 5) {
    return { speed: SURFACE_WAVE_RAD_PER_S, maxAngle: (mag >= 7 ? 100 : mag >= 6 ? 30 : 10) * Math.PI / 180, trueSpeed: true };
  }
  return { speed: 0.012, maxAngle: (0.6 + Math.max(0, mag) * 0.35) * Math.PI / 180, trueSpeed: false };
}

// ---------- ISS ----------
export const ISS_WINDOW_MS = 20000;
export function issNote(lat, key) {
  const deg = Math.round(norm(lat, -51.6, 51.6) * 9);
  return { midi: degreeToMidi(key, deg, 72), vel: 0.2, dur: 5.5 };
}
export function issChime(kind, key) {
  const a = degreeToMidi(key, 5, 84), b = degreeToMidi(key, 7, 84);
  return kind === 'sunrise' ? [a, b] : [b, a];
}

// ---------- Moon ----------
export function moonVoice(key, illum, distKm) {
  return {
    midi: 36 + key.rootPc,
    richness: clamp(illum, 0, 1),
    level: 0.8 + 0.2 * norm(406000 - distKm, 0, 50000),
  };
}

export function phaseName(phaseDeg, illum) {
  const p = ((phaseDeg % 360) + 360) % 360;
  if (illum < 0.03) return 'new';
  if (illum > 0.97) return 'full';
  const waxing = p < 180;
  if (Math.abs(illum - 0.5) < 0.04) return waxing ? 'first quarter' : 'last quarter';
  return (waxing ? 'waxing ' : 'waning ') + (illum < 0.5 ? 'crescent' : 'gibbous');
}

// ---------- Aurora ----------
// Shimmer level: mostly Kp, partly how bright OVATION's oval is (max probability, %).
export function auroraLevel(kp, maxProb) {
  return clamp(0.75 * norm(kp ?? 0, 0.3, 7) + 0.25 * norm(maxProb ?? 0, 5, 60), 0, 1);
}
export function shimmerNotes(key) {
  return [0, 2, 4, 7].map(d => degreeToMidi(key, d, 72));
}

// ---------- Wikipedia (human edits only) ----------
export const WIKI_MAX_PER_SEC = 3;
export function isHumanWikipediaEdit(e) {
  return !!e && e.bot === false && (e.type === 'edit' || e.type === 'new')
    && !!e.meta && typeof e.meta.domain === 'string' && e.meta.domain.endsWith('.wikipedia.org');
}
// Bigger edits are a little louder and longer; new pages sound an octave up.
export function wikiPluck(e, key) {
  const h = fnv1a(`${e.wiki}:${e.id}`);
  const size = Math.abs(((e.length && e.length.new) || 0) - ((e.length && e.length.old) || 0));
  const s = norm(Math.log10(1 + size), 0, 4);
  return {
    midi: degreeToMidi(key, h % 8, e.type === 'new' ? 84 : 72),
    vel: 0.05 + 0.09 * s,
    dur: 0.35 + 0.5 * s,
    pan: ((fnv1a(e.wiki || '') % 1000) / 1000 * 2 - 1) * 0.8,   // by language, not location
  };
}
// Token bucket: at most `perSec` a second, deterministic given arrival times.
export class RateCap {
  constructor(perSec) { this.per = perSec; this.tokens = perSec; this.last = null; }
  take(t) {
    if (this.last !== null) this.tokens = Math.min(this.per, this.tokens + Math.max(0, t - this.last) / 1000 * this.per);
    this.last = t;
    if (this.tokens >= 1) { this.tokens -= 1; return true; }
    return false;
  }
}

// ---------- Asteroids ----------
// One low gong per close approach: bigger rocks sound lower and longer, closer ones louder.
export function asteroidGong(a, key) {
  const size = norm(Math.log10(Math.max(a.diameterM || 20, 1)), 1, 3);      // 10 m … 1 km
  const close = 1 - norm(Math.log10(Math.max(a.missLunar || 50, 0.01)), -1, 2); // 0.1 … 100 lunar distances
  return {
    midi: degreeToMidi(key, size > 0.6 ? 0 : 3, 36),
    vel: 0.35 + 0.5 * close,
    decay: 8 + 10 * size,
  };
}
