# WORLDSONG — Feed check
Version 1.4 · 2026-12-01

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
| Wikimedia EventStreams | `stream.wikimedia.org/v2/stream/recentchange` | yes | live | Server-sent events; see the Phase 2 check below |
| NASA NeoWs feed | `api.nasa.gov/neo/rest/v1/feed?start_date=…&end_date=…&api_key=…` | relay only | hourly | Needs a key, so it is only ever called from the relay with the `NASA_API_KEY` secret |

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

## Phase 2 check, steps 3 and 4 — 2026-12-01 (browser, same method)

| Feed | Size or rate | Shape | Used as |
|---|---|---|---|
| `json/ovation_aurora_latest.json` | ~0.93 MB, every ~5 min | `Observation Time`, `Forecast Time`, `coordinates`: 65,160 integer `[lon, lat, aurora]` triplets (1° grid, values 0–100) | relay keeps cells poleward of 40° with ≥3%, on a 2° grid (29 KB out) |
| Wikimedia EventStreams `recentchange` | ~37 events/s, ~44 KB/s (~150 MB/h) | one JSON event per message: `type`, `bot`, `meta.domain`, `title`, `length`, `notify_url`, … | browser keeps human edits and new pages on `*.wikipedia.org` (~3/s), plays at most 3/s |
| NASA NeoWs `feed` (today + tomorrow, UTC) | one call an hour (cached) | `near_earth_objects` keyed by date; each object has `close_approach_data[]` (`epoch_date_close_approach`, `miss_distance.lunar`, `relative_velocity.kilometers_per_second`), `estimated_diameter.meters`, `is_potentially_hazardous_asteroid` | relay returns `[time, name, diameter m, miss distance (lunar), speed km/s, hazardous, JPL link, id]`, sorted by time |

The whole relay was run locally under wrangler (Cloudflare's runtime) against files in these formats, with a stand-in key: every endpoint answered, the key never appeared in an answer, and unknown sources got 404.

## Phases 3–5 check — 2026-12-01 (from the worldsong.si page, so browser access is real)

| Source | Used for | From the browser | Shape | Notes |
|---|---|---|---|---|
| USGS FDSN event `fdsnws/event/1/query?format=geojson` | earthquakes for any date | yes | GeoJSON, same as the live feed | 1969-07-20 has 7 events of M2.5+ |
| GFZ Kp `kp.gfz.de/app/json/?start&end&index=Kp` | Kp from 1932 | no → relay `/api/kphist` | `{Kp:[…], datetime:[…], status:[…]}` | CC BY 4.0 |
| NASA CDAWeb HAPI `OMNI2_H0_MRG1HR` | solar wind from late 1963 | no → relay `/api/omni` | `/info` lists parameters; `/data` CSV | HAPI **2.0**: use `time.min`/`time.max` (it refuses `start`/`stop`), and list parameters in `/info` order (else error 1411). Errors arrive as HTTP 200 with a JSON status in the body, so the relay reads the body and doesn't edge-cache these calls. Fill values: `9999.0` speed, `999.9` others. Data ended 2026-11-25 at the check (plasma about a week behind, magnetic field about five weeks); an empty day is kept only a day. |
| JPL SBDB close approaches `ssd-api.jpl.nasa.gov/cad.api` | asteroids, any date, no key | no → relay `/api/cad` | `{fields:[des, …, cd, dist, v_rel, h, diameter, fullname], data:[…]}` | `cd` like `2026-Dec-01 18:05`; `dist` in au |
| EarthScope FDSN station `service.earthscope.org/fdsnws/station/1/query` | nearest seismometer | yes | pipe-separated text | IU, II, CU, IC networks, BHZ |
| EarthScope FDSN dataselect `…/fdsnws/dataselect/1/query` | seismograms | yes | miniSEED 2, Steim-2, 512-byte records | the old IRIS `irisws/timeseries` answers "This service has been retired" |

