// Historical sources for Day of Earth (Phase 3 archive) and the Time Machine (Phase 4).
// No dependencies, no network: URL builders and parsers shared by the relay (Cloudflare),
// the hourly GitHub Action (Node) and the browser.

export const DAY_MS = 86400000;
export const AU_KM = 149597870.7;
export const LUNAR_KM = 384400;

export const SOURCES = {
  usgs: 'https://earthquake.usgs.gov/fdsnws/event/1/query',
  gfz: 'https://kp.gfz.de/app/json/',
  hapi: 'https://cdaweb.gsfc.nasa.gov/hapi',
  cad: 'https://ssd-api.jpl.nasa.gov/cad.api',
  station: 'https://service.earthscope.org/fdsnws/station/1/query',
  dataselect: 'https://service.earthscope.org/fdsnws/dataselect/1/query',
};
export const OMNI_ID = 'OMNI2_H0_MRG1HR';
// CelesTrak's current elements for the space station. Its usage policy asks for no more than one
// query an hour and an immediate stop on any error, so only servers ask it (relay and recorder),
// never visitors' browsers, and every answer is kept for two hours.
export const CELESTRAK_ISS = 'https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=JSON';

// Who is asking, sent with every server-side request (relay and hourly recorder) so data
// providers can see the project and reach it. The contact (an email or URL) comes from the
// environment, so no personal address sits in the code. Keep the version in step with package.json.
export const UA_VERSION = '1.4';
export function userAgent(contact) {
  const c = typeof contact === 'string' && /^[\w.+@:/%-]{3,120}$/.test(contact.trim()) ? `; ${contact.trim()}` : '';
  return `Worldsong/${UA_VERSION} (+https://worldsong.si${c}) live Earth data turned into music`;
}

// The space station's elements from a CelesTrak OMM answer, or null.
export function pickIssOmm(j) {
  const o = Array.isArray(j) ? j.find(x => x && Number(x.NORAD_CAT_ID) === 25544) || j[0] : j;
  return o && typeof o === 'object' && o.EPOCH && Number.isFinite(Number(o.MEAN_MOTION)) ? o : null;
}
export const FIRST = { quakes: '1900-01-01', kp: '1932-01-01', omni: '1963-11-27', iss: '1998-11-20', cad: '1900-01-01' };

export function isDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(s + 'T00:00:00Z');
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
}
export const dayStart = d => Date.parse(d + 'T00:00:00Z');
export const nextDay = d => new Date(dayStart(d) + DAY_MS).toISOString().slice(0, 10);
export const utcDate = ms => new Date(ms).toISOString().slice(0, 10);

// ---------- Earthquakes: USGS FDSN event service (CORS-friendly) ----------
// Older catalogs are much less complete; before 2000 ask only for M2.5+.
export function usgsUrl(date) {
  const min = date >= '2000-01-01' ? '' : '&minmagnitude=2.5';
  return `${SOURCES.usgs}?format=geojson&starttime=${date}T00:00:00&endtime=${nextDay(date)}T00:00:00&orderby=time-asc&limit=20000${min}`;
}
export function parseUsgs(geo) {
  const out = [];
  for (const f of (geo && geo.features) || []) {
    const p = f.properties || {}, c = (f.geometry && f.geometry.coordinates) || [];
    if (typeof p.mag !== 'number' || typeof p.time !== 'number' || c.length < 2) continue;
    out.push({ id: String(f.id), t: p.time, lat: c[1], lon: c[0], depth: typeof c[2] === 'number' ? c[2] : 10, mag: p.mag, place: p.place || '', url: p.url || '' });
  }
  return out.sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1));
}

// ---------- Kp: GFZ Potsdam, 3-hourly from 1932 (CC BY 4.0) ----------
export function gfzUrl(date) {
  return `${SOURCES.gfz}?start=${date}T00:00:00Z&end=${date}T23:59:59Z&index=Kp`;
}
export function parseGfz(j) {
  const kp = (j && j.Kp) || [], dt = (j && j.datetime) || [];
  const out = [];
  for (let i = 0; i < Math.min(kp.length, dt.length); i++) {
    const t = Date.parse(dt[i]);
    if (typeof kp[i] === 'number' && kp[i] >= 0 && !Number.isNaN(t)) out.push([t, Math.round(kp[i] * 1000) / 1000]);
  }
  return out;
}

// ---------- Solar wind: NASA CDAWeb HAPI, OMNI2 hourly from late 1963 ----------
// Parameter names come from /hapi/info; the usual ones are tried first.
export function pickOmniParams(info) {
  const ps = (info && info.parameters) || [];
  const find = (...names) => {
    for (const n of names) { const p = ps.find(x => x && x.name === n); if (p) return p; }
    return null;
  };
  const roles = [
    ['speed', find('V1800', 'V', 'flow_speed')],
    ['density', find('N1800', 'N', 'proton_density')],
    ['bz', find('BZ_GSM1800', 'BZ_GSM')],
    ['bt', find('ABS_B1800', 'F1800', 'ABS_B', 'F')],
  ].filter(([, p]) => p);
  if (!roles.some(([r]) => r === 'speed')) return null;
  // HAPI wants the parameters in the order /info lists them, and sends the columns in that order.
  return roles
    .map(([role, p]) => ({ at: ps.indexOf(p), role, name: p.name, fill: p.fill == null ? null : Number(p.fill) }))
    .sort((a, b) => a.at - b.at)
    .map(({ at, ...c }) => c);
}
// CDAWeb speaks HAPI 2.0: time.min / time.max (HAPI 3 servers still accept these names).
export function omniDataUrl(base, date, chosen) {
  return `${base}/data?id=${OMNI_ID}&parameters=${chosen.map(c => c.name).join(',')}&time.min=${date}T00:00:00Z&time.max=${nextDay(date)}T00:00:00Z`;
}
// CDAWeb reports HAPI errors with HTTP 200 and a JSON status in the body.
// 1200 = OK, 1201 = OK but no data for that time range.
export function hapiStatus(text) {
  const m = /"code"\s*:\s*(\d{4})/.exec(String(text || '').slice(0, 4000));
  return m ? Number(m[1]) : 1200;
}
// CSV rows: time, then the chosen parameters in order. Fill values become null.
export function parseHapiCsv(text, chosen) {
  const out = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    if (!line || line[0] === '#') continue;
    const cols = line.split(',');
    const t = Date.parse(cols[0]);
    if (Number.isNaN(t)) continue;
    const row = { speed: null, density: null, bz: null, bt: null };
    chosen.forEach((c, i) => {
      const v = Number(cols[i + 1]);
      const isFill = !Number.isFinite(v) || (c.fill != null && Math.abs(v - c.fill) < 1e-6 * Math.max(1, Math.abs(c.fill))) || Math.abs(v) >= 9999;
      row[c.role] = isFill ? null : v;
    });
    // Keep hours with only the magnetic field: in big storms the plasma instrument
    // is often blinded (all of 29–30 Oct 2003) while the field is still measured.
    if (row.speed != null || row.bz != null || row.bt != null) out.push([t, row.speed, row.density, row.bz, row.bt]);
  }
  return out;
}

// ---------- Asteroids: JPL SBDB Close-Approach Data (no key) ----------
// Within 0.25 au (~97 lunar distances), like the live layer's range.
export function cadUrl(base, date) {
  return `${base || SOURCES.cad}?date-min=${date}&date-max=${nextDay(date)}&dist-max=0.25&diameter=true&fullname=true&sort=date`;
}
const MONTHS = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
// "2026-Dec-01 18:05" (TDB, about a minute off UTC: close enough for a gong)
export function parseCadTime(cd) {
  const m = /^(\d{4})-([A-Z][a-z]{2})-(\d{2}) (\d{2}):(\d{2})/.exec(String(cd || ''));
  if (!m || !(m[2] in MONTHS)) return NaN;
  return Date.UTC(+m[1], MONTHS[m[2]], +m[3], +m[4], +m[5]);
}
// Diameter from absolute magnitude H, assuming a typical albedo of 0.14 when JPL has none.
export const diameterFromH = h => 1329 / Math.sqrt(0.14) * 10 ** (-h / 5) * 1000;
export function parseCad(j, date) {
  const f = (j && j.fields) || [], idx = n => f.indexOf(n);
  const [iDes, iCd, iDist, iV, iH, iD, iName] = ['des', 'cd', 'dist', 'v_rel', 'h', 'diameter', 'fullname'].map(idx);
  const t0 = date ? dayStart(date) : -Infinity, t1 = date ? t0 + DAY_MS : Infinity;
  const out = [];
  for (const r of (j && j.data) || []) {
    const t = parseCadTime(r[iCd]);
    if (Number.isNaN(t) || t < t0 || t >= t1) continue;
    const dKm = iD >= 0 && r[iD] != null ? Number(r[iD]) : null;
    const h = iH >= 0 && r[iH] != null ? Number(r[iH]) : null;
    const diameterM = dKm ? Math.round(dKm * 1000) : h != null ? Math.round(diameterFromH(h)) : null;
    out.push({
      t, name: String((iName >= 0 && r[iName]) || r[iDes] || '').trim().replace(/^\((.*)\)$/, '$1'),
      diameterM, estimated: !dKm,
      missLunar: Math.round(Number(r[iDist]) * AU_KM / LUNAR_KM * 100) / 100,
      speedKms: Math.round(Number(r[iV]) * 100) / 100,
    });
  }
  return out.sort((a, b) => a.t - b.t);
}

// ---------- Seismograms: EarthScope FDSN (CORS-friendly) ----------
export function stationUrl(lat, lon, t, maxRadiusDeg = 20) {
  const day = utcDate(t);
  return `${SOURCES.station}?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&maxradius=${maxRadiusDeg}&network=IU,II,CU,IC&channel=BHZ&level=station&format=text&startbefore=${day}&endafter=${day}`;
}
// "#Network | Station | Latitude | Longitude | ..." → nearest first
export function parseStations(text, lat, lon) {
  const out = [];
  for (const line of String(text || '').split('\n')) {
    if (!line || line[0] === '#') continue;
    const c = line.split('|');
    const la = Number(c[2]), lo = Number(c[3]);
    if (!c[0] || !c[1] || Number.isNaN(la)) continue;
    out.push({ net: c[0].trim(), sta: c[1].trim(), lat: la, lon: lo, site: (c[5] || '').trim(), deg: greatCircleDeg(lat, lon, la, lo) });
  }
  return out.sort((a, b) => a.deg - b.deg);
}
export function greatCircleDeg(a1, o1, a2, o2) {
  const r = Math.PI / 180;
  const c = Math.sin(a1 * r) * Math.sin(a2 * r) + Math.cos(a1 * r) * Math.cos(a2 * r) * Math.cos((o2 - o1) * r);
  return Math.acos(Math.max(-1, Math.min(1, c))) / r;
}
export function dataselectUrl(st, startMs, endMs) {
  const iso = ms => new Date(ms).toISOString().slice(0, 19);
  return `${SOURCES.dataselect}?net=${st.net}&sta=${st.sta}&loc=00&cha=BHZ&starttime=${iso(startMs)}&endtime=${iso(endMs)}`;
}
