// The space station on a replayed day. Scores keep its path as one point per score-second
// (lat, lon, altitude, sunlit), not orbital elements, so nothing raw is republished.
// Between two points eight minutes apart the station flies (very nearly) a great circle,
// so positions in between follow that arc.
const D2R = Math.PI / 180, R2D = 180 / Math.PI;
const unit = (lat, lon) => [Math.cos(lat * D2R) * Math.cos(lon * D2R), Math.cos(lat * D2R) * Math.sin(lon * D2R), Math.sin(lat * D2R)];

// rows: [[lat, lon, altKm, sunlit], ...] at t0, t0 + stepMs, ...; times outside are held at the ends.
export function issAtTrack(rows, t0, stepMs, ms) {
  if (!Array.isArray(rows) || !rows.length) return null;
  if (rows.length === 1) return { lat: rows[0][0], lon: rows[0][1], alt: rows[0][2] };
  const f = Math.max(0, Math.min(rows.length - 1, (ms - t0) / stepMs));
  const i = Math.min(rows.length - 2, Math.floor(f)), u = f - i;
  const a = rows[i], b = rows[i + 1];
  const va = unit(a[0], a[1]), vb = unit(b[0], b[1]);
  const th = Math.acos(Math.max(-1, Math.min(1, va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2])));
  let v = va;
  if (th > 1e-9) {
    const s = Math.sin(th), wa = Math.sin((1 - u) * th) / s, wb = Math.sin(u * th) / s;
    v = [wa * va[0] + wb * vb[0], wa * va[1] + wb * vb[1], wa * va[2] + wb * vb[2]];
  }
  return {
    lat: Math.asin(Math.max(-1, Math.min(1, v[2]))) * R2D,
    lon: Math.atan2(v[1], v[0]) * R2D,
    alt: a[2] + (b[2] - a[2]) * u,
  };
}
