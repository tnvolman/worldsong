# WORLDSONG — Feed check
Version 1.1 · 2026-12-01

Checked on the night of Nov 30 to Dec 1, 2026, with cross-origin `fetch()` calls from a page on `https://earthquake.usgs.gov` (a real browser, so CORS was actually enforced). "CORS yes" means the browser let the response through.

| Source | Endpoint | CORS | Refresh | Notes |
|---|---|---|---|---|
| USGS, all quakes, past day | `earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson` | yes (`Access-Control-Allow-Origin: *`) | 1 min | 324 earthquakes + 2 explosions at capture; ~233 KB |
| USGS, past hour | `…/summary/all_hour.geojson` | yes | 1 min | used for live polling |
| CelesTrak ISS elements | `celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=JSON` | yes | ~hours | Default output is CSV since 2026-05-09, so always pass `FORMAT`. Cache ≥ 2 h per their usage policy. |
| Where the ISS at? TLE | `api.wheretheiss.at/v1/satellites/25544/tles` | yes | ~daily | fallback for ISS elements |
| NOAA SWPC solar wind | `services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json` | yes | 1 min | **2.9 MB**: trim through a proxy in Phase 2. Rows carry `source` and `active`; filter `active === true` (first row seen was ACE, `active: false`). |
| NOAA SWPC Kp | `services.swpc.noaa.gov/products/noaa-planetary-k-index.json` | yes | 3 h | Array of objects (`time_tag`, `Kp`, `a_running`, `station_count`) |
| NOAA SWPC aurora | `services.swpc.noaa.gov/json/ovation_aurora_latest.json` | yes | ~5 min | 918 KB; `[lon, lat, aurora]` grid |
| GFZ Kp (history) | `kp.gfz.de/app/json/?start=…&end=…&index=Kp` | **no** | — | Cross-origin fetch failed. Phase 4 needs the proxy. |
| Wikimedia EventStreams | `stream.wikimedia.org/v2/stream/recentchange` | not tested | live | Phase 2 |

## The claude.ai viewer
Artifact pages on claude.ai may only fetch their own files. In that viewer WORLDSONG falls back to data captured at build time:
- `public/data/quakes.json` — USGS all-day feed generated 2026-12-01 03:31:49 UTC, copied exactly (verified with field checksums against the live response).
- `public/data/iss.json` — CelesTrak OMM + TLE, epoch 2026-11-30 16:25:26 UTC (TLE checksums verified).

Hosted anywhere else (Vercel, Netlify, GitHub Pages), the same files go live automatically: the page tries each live feed first.

## Phase 2 check — 2026-12-01 ~05:53 UTC (browser, same method)

| File | Size | Rows | Order | Notes |
|---|---|---|---|---|
| `json/rtsw/rtsw_wind_1m.json` | 2.92 MB | 3,953 | newest first | ~24 h; SOLAR1 `active: true` (1,436 rows), ACE and IMAP inactive |
| `json/rtsw/rtsw_mag_1m.json` | 1.65 MB | 3,920 | newest first | same spacecraft; IMAP rows stamped at :02 s |
| `json/planetary_k_index_1m.json` | 28 KB | 358 | oldest first | `estimated_kp`, `kp`, `kp_index`, `time_tag` |
| `products/noaa-planetary-k-index.json` | 4 KB | 57 | oldest first | 3-hourly `Kp` |
| `products/summary/solar-wind-speed.json` / `-mag-field.json` | ~60 B | 1 | — | latest rounded values only, no density; not used |

The relay was run locally under wrangler 4.169.1 (Cloudflare's runtime) against NOAA-format files: 2.7 MB in, 3.2 KB out.
