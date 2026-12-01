// Detects sunrise crossings for every city between steps. Deterministic given step times.
import { D2R, SUNRISE_SIN } from './astro.js';
import { DAWN_WINDOW_MS, pickDawnWindows } from './composer.js';

export class DawnDetector {
  constructor(rows) {
    const n = rows.length;
    this.n = n;
    this.rows = rows;
    this.sinLat = new Float64Array(n);
    this.cosLat = new Float64Array(n);
    this.lonR = new Float64Array(n);
    this.prev = new Float64Array(n).fill(NaN);
    this.prevT = NaN;
    this.pending = [];          // crossings not yet in a closed window
    this.popAtDawn = 0;
    for (let i = 0; i < n; i++) {
      const [, , , lat, lon] = rows[i];
      this.sinLat[i] = Math.sin(lat * D2R);
      this.cosLat[i] = Math.cos(lat * D2R);
      this.lonR[i] = lon * D2R;
    }
  }

  // Returns closed dawn windows (each with its chosen city) up to `ms`.
  update(ms, sun) {
    const sd = Math.sin(sun.lat * D2R), cd = Math.cos(sun.lat * D2R), sl = sun.lon * D2R;
    const band = Math.sin(4 * D2R);
    const t0 = this.prevT, have = !Number.isNaN(t0);
    let pop = 0;
    for (let i = 0; i < this.n; i++) {
      const h = this.lonR[i] - sl;
      const s = this.sinLat[i] * sd + this.cosLat[i] * cd * Math.cos(h);
      const p = this.prev[i];
      if (have && p < SUNRISE_SIN && s >= SUNRISE_SIN) {
        const t = t0 + (SUNRISE_SIN - p) / (s - p) * (ms - t0);
        const r = this.rows[i];
        this.pending.push({ t, i, id: r[0], pop: r[5] });
      }
      // morning side (hour angle negative) and within ~4° above the horizon
      if (s >= SUNRISE_SIN && s < band && Math.sin(h) < 0) pop += this.rows[i][5];
      this.prev[i] = s;
    }
    this.prevT = ms;
    this.popAtDawn = pop;
    // close every window that ended before `ms`
    const openFrom = Math.floor(ms / DAWN_WINDOW_MS);
    const closed = this.pending.filter(c => Math.floor(c.t / DAWN_WINDOW_MS) < openFrom);
    if (!closed.length) return [];
    this.pending = this.pending.filter(c => Math.floor(c.t / DAWN_WINDOW_MS) >= openFrom);
    return pickDawnWindows(closed);
  }
}
