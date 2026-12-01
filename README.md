# WORLDSONG
Version 1.0 (Phase 1) · 2026-12-01

An instrument only the planet can play. A night globe turns live planetary events into music: dawn reaching cities, earthquakes, the International Space Station, and the Moon setting the key.

## Status
- [x] Phase 0: feeds checked (see `docs/FEEDS.md`)
- [x] Phase 1: globe, dawn chorus, earthquakes, ISS, Moon drone, performer, Listen button, event log, layer status
- [ ] Phase 2: solar wind, aurora, Wikipedia edits, asteroids, Kp-driven mood, mixer
- [ ] Phase 3: Day of Earth
- [ ] Phase 4: Time Machine
- [ ] Phase 5: stretch

## Run it
Run each line separately:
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
Then open http://localhost:8080. Any static host works (Vercel, Netlify, GitHub Pages): deploy the `public/` folder.

## Layout
- `src/composer.js` — pure, deterministic music rules (no Tone, no DOM, no clock)
- `src/dawn.js` — sunrise detection for 10,000 places
- `src/astro.js` — Sun and Moon positions (astronomy-engine)
- `src/feeds.js` — live feeds with snapshot fallback
- `src/performer.js` — Tone.js instruments
- `src/globe.js` — three.js globe and shaders
- `src/ui.js`, `src/main.js` — interface and wiring
- `scripts/build-data.mjs` — builds `public/data/*`
- `tests/` — logic tests (`npm test`), offline audio levels (`tests/audio_check.py`), headless page check (`tests/browser_check.py`)
- `PROMPT.md` — the full build spec for every phase

## Credits
USGS Earthquake Hazards Program · CelesTrak · GeoNames (CC BY 4.0) · Natural Earth · three.js · Tone.js · satellite.js · astronomy-engine
