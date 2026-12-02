// Time Machine (Phase 4): gathers one UTC day of history in the browser for composeDay().
// USGS answers the browser directly; GFZ Kp, NASA OMNI and JPL close approaches come
// through the relay (/api/kphist, /api/omni, /api/cad) because they don't allow
// cross-origin requests. Each layer reports whether it has data for the date.
import * as H from './history.js';

// "Busy" answers mean "try again in a moment", not "nothing for this date": 429 is the /api
// rate limit (Cloudflare blocks for 10 s), 424 is the relay's "the source didn't answer",
// 502-504 a source that is down. A timeout or a dropped connection is busy too.
const BUSY = new Set([424, 429, 502, 503, 504]);
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function fetchJSON(url, ms) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  let r;
  try {
    try { r = await fetch(url, { signal: ctl.signal }); } catch (e) {
      throw Object.assign(new Error(ctl.signal.aborted ? 'timed out' : 'unreachable'), { busy: true, timedOut: ctl.signal.aborted });
    }
    if (!r.ok) {
      const wait = Number(r.headers && r.headers.get('Retry-After'));
      throw Object.assign(new Error(`${r.status}`), { status: r.status, busy: BUSY.has(r.status), retryAfter: wait > 0 ? wait : 0 });
    }
    return await r.json();
  } finally { clearTimeout(timer); }
}

// One automatic retry after a busy answer: after Retry-After if the server sent one, otherwise
// 10 s for the rate limit and 3 s for anything else. A timeout isn't retried (it already waited).
export async function getJSON(url, ms = 20000, { onRetry = null, wait = sleep } = {}) {
  try {
    return await fetchJSON(url, ms);
  } catch (e) {
    const delay = e.retryAfter ? e.retryAfter * 1000 : e.status === 429 ? 10000 : 3000;
    if (!e.busy || e.timedOut || delay > 20000) throw e;
    if (onRetry) onRetry(delay);
    await wait(delay + Math.round(Math.random() * 1000));
    return fetchJSON(url, ms);
  }
}

// issElements: current elements from the relay, if fetched — only used when their epoch is
// within a few days of the date; older days have no space station. Layers whose source stayed
// busy after the retry are listed in `busy`, so the page can say "busy, try again" instead of
// "not available for this date".
export async function loadDayData(date, { relay = '/api/', issElements = [], onRetry = null, wait = sleep } = {}) {
  const busy = [];
  const opts = { onRetry, wait };
  const want = (first, f) => (date >= first ? f() : Promise.resolve(null));
  const safe = (key, p) => p.catch(e => { if (e && e.busy) busy.push(key); return null; });
  const [quakes, kp, wind, rocks] = await Promise.all([
    safe('quakes', want(H.FIRST.quakes, () => getJSON(H.usgsUrl(date), 20000, opts).then(H.parseUsgs))),
    safe('kp', want(H.FIRST.kp, () => getJSON(`${relay}kphist?date=${date}`, 20000, opts).then(j => (j.kp && j.kp.length ? j.kp : null)))),
    safe('wind', want(H.FIRST.omni, () => getJSON(`${relay}omni?date=${date}`, 40000, opts).then(j => (j.rows && j.rows.length ? j.rows : null)))),
    safe('rocks', want(H.FIRST.cad, () => getJSON(`${relay}cad?date=${date}`, 20000, opts).then(j => j.approaches || null))),
  ]);
  const order = ['quakes', 'kp', 'wind', 'rocks'];
  const mid = H.dayStart(date) + H.DAY_MS / 2;
  const iss = date >= H.FIRST.iss
    ? issElements.filter(o => o && o.EPOCH && Math.abs(Date.parse(String(o.EPOCH).replace(/Z?$/, 'Z')) - mid) < 4 * H.DAY_MS)
    : [];
  return {
    date, quakes, kp, wind, rocks, aurora: null, iss: iss.length ? iss : null,
    busy: order.filter(k => busy.includes(k)),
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
