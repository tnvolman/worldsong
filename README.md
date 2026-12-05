# WORLDSONG
Version 1.4 (Phases 3–5) · 2026-12-01

An instrument declaring His handiwork. “The heavens declare the glory of God; and the firmament sheweth his handywork.” (Psalm 19:1) A night globe turns live planetary events into music: dawn reaching cities, earthquakes, the International Space Station, the Moon setting the key, the Sun picking the mood, the aurora, people editing Wikipedia, and asteroids passing Earth.

## Status
- [x] Phase 0: feeds checked (see `docs/FEEDS.md`)
- [x] Phase 1: globe, dawn chorus, earthquakes, ISS, Moon drone, performer, Listen button, event log, layer status
- [x] Phase 2, step 1: solar wind pad + the Sun picking the scale (Kp)
- [x] Phase 2, step 2: mixer (volume, mute, solo) + Now playing line
- [x] Phase 2, step 3: aurora shimmer + Wikipedia plucks (human edits only, at most 3 a second)
- [x] Phase 2, step 4: asteroid gong
- [x] Cloudflare Pages: deploys from this repo (see `docs/SETUP.md`)
- [x] worldsong.si: connected; behind Cloudflare Access until launch
- [x] Phase 3: Day of Earth — hourly recording by a GitHub Action, a 3-minute score per finished day, player at /day/
- [x] Phase 4: Time Machine — any date from 1900, rebuilt from the records each source has (USGS and JPL from 1900, GFZ Kp from 1932, NASA OMNI from late 1963)
- [x] Phase 5: Hear the Earth ring (real seismograms after M6.5+), Listening Stone kiosk mode
- [ ] Phase 5: Earth Radio 24/7 stream — ready, waiting on decisions in `docs/PHASE5.md`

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

Every layer has a chip under the globe (live, stale, down) and a row in the mixer. Where the relay has no NASA key (previews), Asteroids stay hidden and the browser console says why.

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
Cloudflare Pages, connected to this repo: build command empty, output directory `public`. `functions/api/[source].js` is the relay (a Pages Function) for `solarwind`, `kp`, `aurora`, `asteroids` and `iss` (live) and `kphist`, `omni` and `cad` (Time Machine) only. The pages.dev address redirects to worldsong.si (see `docs/SETUP.md`). The NASA key lives only in a Cloudflare secret named `NASA_API_KEY`. Security headers and the Content-Security-Policy are in `public/_headers`; the privacy notice is `public/privacy.html`. Step-by-step: `docs/SETUP.md`.

## Layout
- `src/composer.js`: pure, deterministic music rules (no Tone, no DOM, no clock)
- `src/dawn.js`: sunrise detection for 10,000 places
- `src/astro.js`: Sun and Moon positions (astronomy-engine)
- `src/feeds.js`: live feeds with snapshot fallback
- `src/performer.js`: Tone.js instruments
- `src/globe.js`: three.js globe and shaders
- `src/ui.js`, `src/main.js`: interface, mixer and wiring
- `functions/api/[source].js`: the relay (Cloudflare Pages Function), live feeds and the Time Machine's history
- `src/day-compose.js`: one UTC day → a 3-minute score (Node and browser)
- `src/day.js`, `public/day.html`: the Day of Earth player; `src/card.js` share card, `src/wav.js` audio download
- `src/history.js`, `src/day-sources.js`: historical sources and parsers
- `src/seismo.js`, `src/mseed.js`: seismograms from EarthScope (miniSEED decoder)
- `scripts/days.mjs`, `.github/workflows/days.yml`: hourly recording and daily scores
- `scripts/earth-radio.mjs`: the 24/7 stream (see `docs/PHASE5.md`)
- `scripts/build-data.mjs`: builds `public/data/*`
- `scripts/stamp.mjs`, `scripts/licenses.mjs`: run by `npm run build`; version the bundle URLs and write `public/licenses.txt` (data credits and the license of every bundled package)
- `scripts/og-image.mjs`: renders `public/og.png`, the link-preview picture (run by hand when the look changes)
- `scripts/icons.mjs`: draws the mark (`public/logo.svg`) and renders the icons `favicon.svg`, `favicon.ico`, `apple-touch-icon.png` and the lock-screen player artwork `artwork-512.png` (run by hand)
- `scripts/wordmark.mjs`: letters the wordmark from Marcellus SC and locks it up with the mark: `public/lockup.svg` for the headers and share image, and `public/brand/` (a light-background lockup and stacked square avatars, dark and light, as SVG and 1024 px PNG). Run by hand with the font file from `@fontsource/marcellus-sc`
- `src/iss-track.js`: replays the space station on archived days from the stored path (no orbital elements are republished)
- `tests/`: logic and relay tests (`npm test`), offline audio levels (`tests/audio_check.py`), headless page checks (`tests/browser_check.py`, `tests/day_check.py`)
- `data/days/`: the hourly recordings (written by the Action)
- `docs/`: decisions, feed checks, Cloudflare setup
- `PROMPT.md`: the full build spec for every phase

## Credits
USGS Earthquake Hazards Program · EarthScope (formerly IRIS) · GFZ Potsdam (Kp, CC BY 4.0) · NASA CDAWeb (OMNI) · NASA/JPL SBDB · CelesTrak · NOAA Space Weather Prediction Center · NASA Near Earth Object Web Service (JPL) · Wikimedia EventStreams · GeoNames (CC BY 4.0) · Natural Earth · three.js · Tone.js · satellite.js · astronomy-engine

## License

The source code is under the MIT License (see `LICENSE`). The artwork, sound design, music, images, the Worldsong name and logo, and original story text are all rights reserved (see `ASSETS-LICENSE`). Third-party software and data keep their own terms, listed in `public/licenses.txt`.
