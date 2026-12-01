// WORLDSONG relay — a Cloudflare Pages Function at /api/<source>.
// Takes a SOURCE KEY from an allowlist (never a raw URL) and trims NOAA's large
// files to what the page needs. NOAA's real-time files list the newest rows first,
// so the relay reads only the head of the stream and stops: that keeps it far
// inside the Workers Free plan's 10 ms CPU limit.

const SWPC = 'https://services.swpc.noaa.gov';
const TTL = { solarwind: 60, kp: 300 };

// Rows in these files are flat JSON objects (no nesting), newest first.
export async function headRows(url, wantActive, maxBytes, fetchImpl = fetch) {
  const res = await fetchImpl(url, { cf: { cacheTtl: 30, cacheEverything: true } });
  if (!res.ok || !res.body) throw new Error(`upstream ${res.status}`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '', bytes = 0, active = 0;
  const rows = [];
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.length;
    buf += dec.decode(value, { stream: true });
    for (;;) {
      const s = buf.indexOf('{');
      if (s === -1) { buf = ''; break; }
      const e = buf.indexOf('}', s);
      if (e === -1) { buf = buf.slice(s); break; }
      const row = JSON.parse(buf.slice(s, e + 1));
      rows.push(row);
      if (row.active) active++;
      buf = buf.slice(e + 1);
    }
    if (active >= wantActive || bytes >= maxBytes) break;
  }
  reader.cancel().catch(() => {});
  return rows;
}

const minute = tag => Date.parse(tag.slice(0, 16) + ':00Z');

export async function solarwind(base, fetchImpl = fetch) {
  const [wind, mag] = await Promise.all([
    headRows(`${base}/json/rtsw/rtsw_wind_1m.json`, 60, 450000, fetchImpl),
    headRows(`${base}/json/rtsw/rtsw_mag_1m.json`, 60, 300000, fetchImpl),
  ]);
  const field = new Map();
  for (const r of mag) if (r.active) field.set(minute(r.time_tag), r);
  const rows = wind
    .filter(r => r.active && typeof r.proton_speed === 'number')
    .slice(0, 60)
    .map(r => {
      const t = minute(r.time_tag), m = field.get(t) || {};
      return [t, r.proton_speed, r.proton_density ?? null, m.bz_gsm ?? null, m.bt ?? null];
    });
  const src = wind.find(r => r.active);
  return { spacecraft: src ? src.source : null, fields: ['t', 'speed', 'density', 'bz', 'bt'], rows };
}

export async function kp(base, fetchImpl = fetch) {
  const get = async u => {
    const r = await fetchImpl(u, { cf: { cacheTtl: 60, cacheEverything: true } });
    if (!r.ok) throw new Error(`upstream ${r.status}`);
    return r.json();
  };
  const [m1, h3] = await Promise.all([
    get(`${base}/json/planetary_k_index_1m.json`),
    get(`${base}/products/noaa-planetary-k-index.json`),
  ]);
  const estimated = m1.slice(-60)
    .filter(r => typeof r.estimated_kp === 'number')
    .map(r => [minute(r.time_tag), r.estimated_kp]);
  const last = h3[h3.length - 1];
  return { estimated, kp3h: last ? [minute(last.time_tag), last.Kp] : null };
}

const HANDLERS = { solarwind, kp };

const json = (body, status, maxAge = 0) => new Response(JSON.stringify(body), {
  status,
  headers: {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': maxAge ? `private, max-age=${Math.round(maxAge / 2)}` : 'no-store',
  },
});

export async function onRequestGet(context) {
  const { params, env, request } = context;
  const key = String(params.source || '');
  const handler = Object.prototype.hasOwnProperty.call(HANDLERS, key) ? HANDLERS[key] : null;
  if (!handler) return json({ error: 'unknown source' }, 404);

  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const cacheKey = new Request(new URL(`/__relay-cache/${key}`, request.url).toString());
  if (cache) {
    const hit = await cache.match(cacheKey).catch(() => null);
    if (hit) return hit;
  }
  try {
    const body = await handler((env && env.SWPC_BASE) || SWPC);
    body.relayedAt = Date.now();
    const res = json(body, 200, TTL[key]);
    if (cache) {
      const store = new Response(res.clone().body, res);
      store.headers.set('cache-control', `public, max-age=${TTL[key] - 5}`);
      context.waitUntil(cache.put(cacheKey, store).catch(() => {}));
    }
    return res;
  } catch (e) {
    return json({ error: 'upstream unavailable' }, 502);
  }
}
