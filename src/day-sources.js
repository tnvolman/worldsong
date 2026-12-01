// Time Machine (Phase 4): gathers one UTC day of history in the browser for composeDay().
// USGS answers the browser directly; GFZ Kp, NASA OMNI and JPL close approaches come
// through the relay (/api/kphist, /api/omni, /api/cad) because they don't allow
// cross-origin requests. Each layer reports whether it has data for the date.
import * as H from './history.js';

async function getJSON(url, ms = 20000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error(`${r.status}`);
    return await r.json();
  } finally { clearTimeout(timer); }
}

// bundledIss: the elements shipped with the page (and live CelesTrak, if fetched) — only
// used when their epoch is within a few days of the date; older days stay silent.
export async function loadDayData(date, { relay = '/api/', issElements = [] } = {}) {
  const want = (first, f) => (date >= first ? f() : Promise.resolve(null));
  const safe = p => p.catch(() => null);
  const [quakes, kp, wind, rocks] = await Promise.all([
    safe(want(H.FIRST.quakes, () => getJSON(H.usgsUrl(date)).then(H.parseUsgs))),
    safe(want(H.FIRST.kp, () => getJSON(`${relay}kphist?date=${date}`).then(j => (j.kp && j.kp.length ? j.kp : null)))),
    safe(want(H.FIRST.omni, () => getJSON(`${relay}omni?date=${date}`, 40000).then(j => (j.rows && j.rows.length ? j.rows : null)))),
    safe(want(H.FIRST.cad, () => getJSON(`${relay}cad?date=${date}`).then(j => j.approaches || null))),
  ]);
  const mid = H.dayStart(date) + H.DAY_MS / 2;
  const iss = date >= H.FIRST.iss
    ? issElements.filter(o => o && o.EPOCH && Math.abs(Date.parse(String(o.EPOCH).replace(/Z?$/, 'Z')) - mid) < 4 * H.DAY_MS)
    : [];
  return {
    date, quakes, kp, wind, rocks, aurora: null, iss: iss.length ? iss : null,
    sources: {
      quakes: date < '2000-01-01' ? 'USGS earthquake catalogue (M2.5+; early catalogues are less complete)' : 'USGS earthquake catalogue',
      kp: 'GFZ Potsdam Kp index (CC BY 4.0)',
      wind: 'NASA CDAWeb OMNI2 hourly solar wind',
      rocks: 'NASA/JPL SBDB close-approach data',
      iss: 'CelesTrak orbital elements',
      aurora: 'from Kp',
    },
  };
}
