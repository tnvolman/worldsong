# WORLDSONG
Version 1.1 (Phase 2, steps 1–2) · 2026-12-01

An instrument only the planet can play. A night globe turns live planetary events into music: dawn reaching cities, earthquakes, the International Space Station, and the Moon setting the key.

## Status
- [x] Phase 0: feeds checked (see `docs/FEEDS.md`)
- [x] Phase 1: globe, dawn chorus, earthquakes, ISS, Moon drone, performer, Listen button, event log, layer status
- [x] Phase 2, step 1: solar wind pad + the Sun picking the scale (Kp)
- [x] Phase 2, step 2: mixer (volume, mute, solo) + Now playing line
- [ ] Phase 2, step 3: aurora shimmer + Wikipedia plucks
- [ ] Phase 2, step 4: asteroid gong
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
Then open http://localhost:8080 (the relay layers stay off without it). To run the relay too, use Cloudflare's local runtime:
```
npx wrangler pages dev public
```

## Hosting
Cloudflare Pages, connected to this private repo: build command empty, output directory `public`. `functions/api/[source].js` is the relay (Pages Function). The pages.dev address sits behind Cloudflare Access. The NASA key for step 4 lives only in a Cloudflare secret named `NASA_API_KEY`.

## Layout
- `src/composer.js` — pure, deterministic music rules (no Tone, no DOM, no clock)
- `src/dawn.js` — sunrise detection for 10,000 places
- `src/astro.js` — Sun and Moon positions (astronomy-engine)
- `src/feeds.js` — live feeds with snapshot fallback
- `src/performer.js` — Tone.js instruments
- `src/globe.js` — three.js globe and shaders
- `src/ui.js`, `src/main.js` — interface, mixer and wiring
- `functions/api/[source].js` — the relay (Cloudflare Pages Function)
- `scripts/build-data.mjs` — builds `public/data/*`
- `tests/` — logic tests (`npm test`), offline audio levels (`tests/audio_check.py`), headless page check (`tests/browser_check.py`)
- `PROMPT.md` — the full build spec for every phase

## Credits
USGS Earthquake Hazards Program · CelesTrak · GeoNames (CC BY 4.0) · Natural Earth · three.js · Tone.js · satellite.js · astronomy-engine
