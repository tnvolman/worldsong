// Hear the Earth ring (Phase 5): after an M6.5+ earthquake, the real seismogram from the
// nearest broadband station (EarthScope FDSN services, which allow browser requests),
// sped up about 1000× so hours of ground motion become seconds of sound.
import * as H from './history.js';
import { decodeMiniseed } from './mseed.js';

export const SEISMO_MIN_MAG = 6.5;
export const SPEEDUP = 1000;

// Turn raw counts into a listenable signal: remove drift, normalise, fade the edges.
export function toAudio(trace, speedup = SPEEDUP) {
  const x = trace.samples, n = x.length;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += x[i];
  mean /= n;
  const y = new Float32Array(n);
  let prev = 0, peak = 1e-9;
  for (let i = 0; i < n; i++) {                       // DC removal (one-pole high-pass)
    const v = x[i] - mean;
    prev = 0.999 * prev + v - (i ? x[i - 1] - mean : v);
    y[i] = prev;
    peak = Math.max(peak, Math.abs(prev));
  }
  const fade = Math.min(n >> 3, Math.round(trace.rate * 20));
  for (let i = 0; i < n; i++) {
    let g = 0.9 / peak;
    if (i < fade) g *= i / fade;
    if (i > n - fade) g *= (n - i) / fade;
    y[i] *= g;
  }
  const sampleRate = Math.max(8000, Math.min(96000, Math.round(trace.rate * speedup)));
  return { samples: y, sampleRate, speedup: Math.round(sampleRate / trace.rate), seconds: n / sampleRate };
}

// q = { lat, lon, t (ms), mag }. realTime: only ask for data that exists already.
export async function seismoForQuake(q, { realTime = true, minutes = 60, fetchImpl = fetch } = {}) {
  const end = realTime ? Math.min(Date.now() - 2 * 60000, q.t + minutes * 60000) : q.t + minutes * 60000;
  if (end - q.t < 8 * 60000) return null;
  const r = await fetchImpl(H.stationUrl(q.lat, q.lon, q.t, 20));
  if (!r.ok) return null;
  const stations = H.parseStations(await r.text(), q.lat, q.lon).slice(0, 4);
  for (const st of stations) {
    const d = await fetchImpl(H.dataselectUrl(st, q.t, end));
    if (d.status !== 200) continue;
    const trace = decodeMiniseed(new Uint8Array(await d.arrayBuffer()));
    if (!trace || trace.samples.length < trace.rate * 300) continue;
    return { station: st, ...toAudio(trace) };
  }
  return null;
}
