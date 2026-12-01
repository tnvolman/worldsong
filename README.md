# WORLDSONG
Version 1.2 (Phase 2 complete) · 2026-12-01

An instrument only the planet can play. A night globe turns live planetary events into music: dawn reaching cities, earthquakes, the International Space Station, the Moon setting the key, the Sun picking the mood, the aurora, people editing Wikipedia, and asteroids passing Earth.

## Status
- [x] Phase 0: feeds checked (see `docs/FEEDS.md`)
- [x] Phase 1: globe, dawn chorus, earthquakes, ISS, Moon drone, performer, Listen button, event log, layer status
- [x] Phase 2, step 1: solar wind pad + the Sun picking the scale (Kp)
- [x] Phase 2, step 2: mixer (volume, mute, solo) + Now playing line
- [x] Phase 2, step 3: aurora shimmer + Wikipedia plucks (human edits only, at most 3 a second)
- [x] Phase 2, step 4: asteroid gong
- [x] Cloudflare setup: live at https://worldsong-3jc.pages.dev, locked to Michael (see `docs/SETUP.md`)
- [ ] worldsong.si: added to Cloudflare, waiting on the .si registry; stays locked until Michael says public
- [ ] Phase 3: Day of Earth
- [ ] Phase 4: Time Machine
- [ ] Phase 5: stretch

## The eight layers
| Layer | Comes from | Reaches the page |
|---|---|---|
| Dawn | Sun position over 10,000 places (GeoNames) | computed in the browser |
| Quakes | USGS, every minute | direct |
| ISS | CelesTrak orbital elements | direct |
| Moon | astronomy-engine | computed in the browser |
| Solar wind + Sun's mood | NOAA SWPC real-time solar wind and Kp | relay, every 1 and 5 min |
| Aurora | NOAA OVATION forecast | relay, every 5 min |
| Wikipedia | Wikimedia EventStreams, human edits only | direct, only while audible (~150 MB an hour) |
| Asteroids | NASA NeoWs close approaches, today and tomorrow | relay, hourly, with the `NASA_API_KEY` secret |

Every layer has a chip under the globe (live, stale, down, needs key) and a row in the mixer.

## Run it
Run each line separately, in Terminal, inside the `worldsong` folder:
```
npm install
```
```
npm test
```
```
npm run build
```
```
python3 -m http.server 8080 --directory public
```
Then open http://localhost:8080 (the relay layers stay off without it). To run the relay too, use Cloudflare's local runtime:
```
npx wrangler pages dev public
```

## Hosting
Cloudflare Pages, connected to this private repo: build command empty, output directory `public`. `functions/api/[source].js` is the relay (a Pages Function) for `solarwind`, `kp`, `aurora` and `asteroids` only. The pages.dev address sits behind Cloudflare Access. The NASA key lives only in a Cloudflare secret named `NASA_API_KEY`. Step-by-step: `docs/SETUP.md`.

## Layout
- `src/composer.js`: pure, deterministic music rules (no Tone, no DOM, no clock)
- `src/dawn.js`: sunrise detection for 10,000 places
- `src/astro.js`: Sun and Moon positions (astronomy-engine)
- `src/feeds.js`: live feeds with snapshot fallback
- `src/performer.js`: Tone.js instruments
- `src/globe.js`: three.js globe and shaders
- `src/ui.js`, `src/main.js`: interface, mixer and wiring
- `functions/api/[source].js`: the relay (Cloudflare Pages Function)
- `scripts/build-data.mjs`: builds `public/data/*`
- `tests/`: logic and relay tests (`npm test`), offline audio levels (`tests/audio_check.py`), headless page check (`tests/browser_check.py`)
- `docs/`: decisions, feed checks, Cloudflare setup
- `PROMPT.md`: the full build spec for every phase

## Credits
USGS Earthquake Hazards Program · CelesTrak · NOAA Space Weather Prediction Center · NASA Near Earth Object Web Service (JPL) · Wikimedia EventStreams · GeoNames (CC BY 4.0) · Natural Earth · three.js · Tone.js · satellite.js · astronomy-engine
