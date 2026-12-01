// WORLDSONG composer — PURE and deterministic.
// No Tone, no DOM, no Date.now(), no Math.random(). Same inputs → same notes.

export const CIRCLE_OF_FIFTHS = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5];
export const NOTE_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
// Phase 1 mood: major pentatonic (a subset of Lydian). Phase 2 lets Kp choose the mood.
export const SCALES = { calm: [0, 2, 4, 7, 9] };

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
export function keyFromMoonPhase(phaseDeg) {
  const p = ((phaseDeg % 360) + 360) % 360;
  const index = Math.floor(p / 30);
  const rootPc = CIRCLE_OF_FIFTHS[index];
  return { index, rootPc, name: NOTE_NAMES[rootPc], mode: 'calm', scale: SCALES.calm };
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
