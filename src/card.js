// Share card for a day: the globe at noon UTC with that day's earthquakes, the key, and
// the liner-note numbers. 1080×1080 PNG, drawn on a 2D canvas (no WebGL needed).
import { subsolar } from './astro.js';

const D2R = Math.PI / 180;
const fmt = n => n.toLocaleString('en-US');

export function cardLines(score) {
  const n = score.notes, lines = [];
  const a = [`Key of ${n.key.start}`];
  if (n.quakes && n.quakes.count) a.push(`${fmt(n.quakes.count)} earthquakes${n.quakes.largest ? `, largest M${n.quakes.largest.mag.toFixed(1)}` : ''}`);
  lines.push(a.join(' · '));
  const b = [];
  if (n.solarWind && n.solarWind.peak) b.push(`solar wind peaked at ${n.solarWind.peak.speed} km/s`);
  else if (n.solarWind && n.solarWind.minBz != null && n.solarWind.minBz < 0) b.push(`the solar wind's field turned south to ${n.solarWind.minBz} nT`);
  if (n.kp) b.push(`Kp reached ${n.kp.max}`);
  if (n.iss) b.push(`the space station circled ${n.iss.orbits} times`);
  if (b.length) lines.push(b.join(' · ').replace(/^./, c => c.toUpperCase()));
  const c = [`${fmt(n.dawn.places)} of ${fmt(n.dawn.of)} places saw sunrise`];
  if (n.asteroids && n.asteroids.count) c.push(`${n.asteroids.count} asteroid${n.asteroids.count > 1 ? 's' : ''} passed`);
  lines.push(c.join(' · '));
  return lines;
}

export async function drawCard(score, { coast, origin = 'worldsong.si' } = {}) {
  const W = 1080, Hh = 1080;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = Hh;
  const g = cv.getContext('2d');
  try {
    if (document.fonts) await Promise.all([document.fonts.load('400 60px "Instrument Serif"'), document.fonts.load('400 28px "Instrument Sans"')]);
  } catch (e) { /* system fonts */ }
  g.fillStyle = '#03050b';
  g.fillRect(0, 0, W, Hh);

  const t0 = Date.parse(score.date + 'T00:00:00Z');
  const sun = subsolar(t0 + 43200000);
  const sd = Math.sin(sun.lat * D2R), cd = Math.cos(sun.lat * D2R), sl = sun.lon * D2R;
  const lat0 = 14 * D2R, lon0 = (sun.lon - 72) * D2R;           // dawn line just left of centre
  const s0 = Math.sin(lat0), c0 = Math.cos(lat0);
  const cx = 540, cy = 455, R = 330;

  // Disk: day and night shading, per pixel.
  const img = g.createImageData(2 * R, 2 * R);
  for (let py = 0; py < 2 * R; py++) {
    for (let px = 0; px < 2 * R; px++) {
      const x = (px - R + 0.5) / R, y = (R - py - 0.5) / R, rho2 = x * x + y * y;
      if (rho2 > 1) continue;
      const rho = Math.sqrt(rho2), c = Math.asin(Math.min(1, rho)), sc = Math.sin(c), cc = Math.cos(c);
      const lat = rho ? Math.asin(cc * s0 + y * sc * c0 / rho) : lat0;
      const lon = lon0 + Math.atan2(x * sc, rho * cc * c0 - y * sc * s0);
      const alt = Math.sin(lat) * sd + Math.cos(lat) * cd * Math.cos(lon - sl);
      const day = Math.min(1, Math.max(0, (alt + 0.1) / 0.16));
      const limb = 0.75 + 0.25 * cc;
      const k = (py * 2 * R + px) * 4;
      img.data[k] = (6 + 22 * day) * limb;
      img.data[k + 1] = (10 + 40 * day) * limb;
      img.data[k + 2] = (24 + 78 * day) * limb;
      img.data[k + 3] = 255;
    }
  }
  const off = document.createElement('canvas');
  off.width = off.height = 2 * R;
  off.getContext('2d').putImageData(img, 0, 0);
  g.drawImage(off, cx - R, cy - R);          // drawImage blends; putImageData would punch a hole

  // Coastlines (Natural Earth, flat [lon, lat, ...] lines).
  const proj = (lonD, latD) => {
    const la = latD * D2R, dl = lonD * D2R - lon0;
    const cosc = s0 * Math.sin(la) + c0 * Math.cos(la) * Math.cos(dl);
    return [cx + R * Math.cos(la) * Math.sin(dl), cy - R * (c0 * Math.sin(la) - s0 * Math.cos(la) * Math.cos(dl)), cosc];
  };
  g.strokeStyle = 'rgba(205,220,245,0.55)';
  g.lineWidth = 1.4;
  for (const line of coast || []) {
    g.beginPath();
    let pen = false;
    for (let i = 0; i < line.length; i += 2) {
      const [x, y, v] = proj(line[i], line[i + 1]);
      if (v <= 0) { pen = false; continue; }
      if (pen) g.lineTo(x, y); else { g.moveTo(x, y); pen = true; }
    }
    g.stroke();
  }

  // Earthquakes of the day (M3+), sized by magnitude, coloured by depth like the globe.
  for (const e of score.events) {
    if (e[0] !== 'q' || e[10] < 3) continue;
    const [x, y, v] = proj(e[9], e[8]);
    if (v <= 0) continue;
    const r = 1.5 + Math.max(0, e[10] - 2.5) ** 1.6 * 1.6;
    g.fillStyle = e[11] > 150 ? 'rgba(178,143,255,0.85)' : e[11] > 50 ? 'rgba(255,140,153,0.85)' : 'rgba(255,168,115,0.9)';
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  g.strokeStyle = 'rgba(190,205,235,0.25)';
  g.lineWidth = 2;
  g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();

  // Text.
  const serif = '"Instrument Serif", Georgia, serif', sans = '"Instrument Sans", system-ui, sans-serif';
  g.fillStyle = '#a3aec3';
  g.font = `500 22px ${sans}`;
  g.textAlign = 'center';
  g.fillText('WORLDSONG · DAY OF EARTH', W / 2, 74);
  const when = new Date(t0).toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
  g.fillStyle = '#eef2fa';
  g.font = `400 58px ${serif}`;
  g.fillText(when, W / 2, 870);
  g.font = `400 26px ${sans}`;
  g.fillStyle = '#dfe3ec';
  let y = 918;
  for (const line of cardLines(score)) {
    const words = line.split(' ');
    let cur = '';
    for (const w of words) {
      const next = cur ? `${cur} ${w}` : w;
      if (g.measureText(next).width > W - 120 && cur) { g.fillText(cur, W / 2, y); y += 36; cur = w; } else cur = next;
    }
    if (cur) { g.fillText(cur, W / 2, y); y += 36; }
  }
  g.fillStyle = '#a3aec3';
  g.font = `400 22px ${sans}`;
  g.fillText(`${origin}/day/${score.date}`, W / 2, 1050);
  return new Promise(res => cv.toBlob(b => res(b), 'image/png'));
}
