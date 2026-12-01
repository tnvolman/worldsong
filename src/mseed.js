// Minimal miniSEED 2 reader for seismograms from EarthScope's FDSN dataselect service:
// fixed header + blockette 1000, Steim-1, Steim-2, 16/32-bit integers and floats.
// Records are concatenated in order; small gaps are ignored (this is for listening).

const sext = (x, bits) => (x << (32 - bits)) >> (32 - bits);

function steim(dv, start, end, nsamp, level) {
  const diffs = [];
  let x0 = 0;
  for (let f = start; f + 64 <= end && diffs.length < nsamp + 1; f += 64) {
    const w0 = dv.getUint32(f, false);
    for (let k = 1; k < 16; k++) {
      const c = (w0 >>> (30 - 2 * k)) & 3;
      const w = dv.getUint32(f + 4 * k, false);
      if (f === start && k === 1) { x0 = w | 0; continue; }       // forward integration constant
      if (f === start && k === 2) continue;                          // reverse integration constant
      if (c === 0) continue;
      const take = (n, b) => { for (let i = 0; i < n; i++) diffs.push(sext(w >>> (b * (n - 1 - i)), b)); };
      if (level === 1) {
        if (c === 1) take(4, 8); else if (c === 2) take(2, 16); else diffs.push(w | 0);
      } else {
        const d = w >>> 30;
        if (c === 1) take(4, 8);
        else if (c === 2) { if (d === 1) take(1, 30); else if (d === 2) take(2, 15); else if (d === 3) take(3, 10); }
        else if (c === 3) { if (d === 0) take(5, 6); else if (d === 1) take(6, 5); else if (d === 2) take(7, 4); }
      }
    }
  }
  const out = new Float64Array(nsamp);
  let x = x0;
  for (let i = 0; i < nsamp; i++) { if (i > 0) x += diffs[i] || 0; out[i] = x; }
  return out;
}

export function decodeMiniseed(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks = [];
  let rate = null, startMs = null, total = 0, off = 0, station = null;
  while (off + 64 <= bytes.length) {
    const yBE = dv.getUint16(off + 20, false);
    const le = !(yBE >= 1900 && yBE <= 2100);
    const u16 = o => dv.getUint16(off + o, le), i16 = o => dv.getInt16(off + o, le);
    const nsamp = u16(30), f = i16(32), m = i16(34), begin = u16(44);
    let b = u16(46), enc = 11, reclen = 512, wordLE = false;
    for (let guard = 0; b && b + 8 <= 4096 && guard < 8; guard++) {
      const type = u16(b), next = u16(b + 2);
      if (type === 1000) { enc = dv.getUint8(off + b + 4); wordLE = dv.getUint8(off + b + 5) === 0; reclen = 2 ** dv.getUint8(off + b + 6); }
      b = next;
    }
    if (reclen < 128 || off + reclen > bytes.length + 1) break;
    const r = f > 0 && m > 0 ? f * m : f > 0 && m < 0 ? -f / m : f < 0 && m > 0 ? -m / f : f < 0 && m < 0 ? 1 / (f * m) : 0;
    if (rate == null && r > 0) rate = r;
    if (startMs == null) {
      const doy = u16(22);
      startMs = Date.UTC(u16(20), 0, 1, dv.getUint8(off + 24), dv.getUint8(off + 25), dv.getUint8(off + 26)) + (doy - 1) * 86400000 + u16(28) / 10;
      station = String.fromCharCode(...bytes.slice(off + 18, off + 20), 46, ...bytes.slice(off + 8, off + 13)).replace(/\s/g, '');
    }
    const ds = off + begin, de = off + reclen;
    let s = null;
    if (enc === 10 || enc === 11) s = steim(dv, ds, de, nsamp, enc === 10 ? 1 : 2);
    else if (enc === 1) { s = new Float64Array(nsamp); for (let i = 0; i < nsamp; i++) s[i] = dv.getInt16(ds + 2 * i, wordLE); }
    else if (enc === 3) { s = new Float64Array(nsamp); for (let i = 0; i < nsamp; i++) s[i] = dv.getInt32(ds + 4 * i, wordLE); }
    else if (enc === 4) { s = new Float64Array(nsamp); for (let i = 0; i < nsamp; i++) s[i] = dv.getFloat32(ds + 4 * i, wordLE); }
    if (s) { chunks.push(s); total += s.length; }
    off += reclen;
  }
  if (!total || !rate) return null;
  const samples = new Float64Array(total);
  let k = 0;
  for (const c of chunks) { samples.set(c, k); k += c.length; }
  return { samples, rate, startMs, station };
}
