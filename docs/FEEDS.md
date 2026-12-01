# WORLDSONG — Feed check (Phase 0)
Version 1.0 · 2026-12-01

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
