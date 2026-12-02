# WORLDSONG — Build Prompt
Version 1.1 · 2026-12-02 (stack and layout corrected to what was built: vanilla JavaScript + esbuild + Cloudflare)

## 1. Mission
Build WORLDSONG: a web app where a dark 3D globe turns the living planet into music, live.
Every sound is a real event that just happened on or near Earth.
The planet is the composer. The code is only the instrument.
First screen: the globe turning slowly and one line: "The planet is playing. Tap to listen."
North star: open the link on a phone at night, tap once, and hear the planet.

## 2. Non-negotiables
1. Nothing is faked. Every note maps to a real data record. No random filler, no AI audio.
   If a feed is down, its layer goes silent and says so. Never simulate.
2. Every note is traceable. Each sound appears in a live "What was that?" log with a
   plain-English label, time, and link to the source record.
3. Deterministic. Same data + same time range → identical score. Seeded PRNG keyed by
   event IDs. No Math.random() or Date.now() inside the composer.
4. Always musical. Every pitch quantized to the current key/mode. Master bus: compressor →
   limiter at -1 dBFS. Per-layer voice caps + a global density governor (≤ 6 onsets/sec).
   Bursts get thinned musically; every event still logs.
5. Layers are independent. One dead feed never touches another.
   Per-layer status: live / stale / down.
6. No accounts, ads, tracking, or required API keys. Credit every source in an About panel.

## 3. Aesthetic
A planetarium at 2 a.m., not a dashboard. Deep black, city lights, thin luminous lines.
UI hidden until touched. Ambient, spacious, slow — calm even when the planet isn't.

## 4. Stack
- Vanilla JavaScript (ES modules), bundled with esbuild; tests with Node's built-in test runner (node --test)
- three.js — globe, rings, paths, points (drawn directly, no wrapper library)
- Tone.js — synthesis, scheduling, Tone.Offline renders
- satellite.js v6+ — ISS from OMM JSON via json2satrec
- astronomy-engine — Sun, Moon, sunrise times, lunar phase
- Cloudflare Pages — static site + one Pages Function relay; GitHub Actions for the hourly recording

## 5. Architecture — the core idea: composer ≠ performer
src/feeds.js    live sources (USGS, ISS, Wikimedia; the rest through the relay)
src/composer.js PURE + isomorphic (browser AND Node, never imports Tone); src/day-compose.js for whole days:
                compose(events, range, rules) → Score
src/performer.js Tone.js instruments that play a Score live or offline
src/globe.js    visuals driven by the same events
src/ui.js       Listen button, mixer, event log; src/day.js the day player and Time Machine
functions/api/[source].js  relay (a Pages Function): takes a SOURCE KEY from an allowlist (never a raw URL),
                per-source cache TTL
tests/          node --test suites with captured and synthetic payloads (tests/fixtures/)
docs/           FEEDS.md, DECISIONS.md (dated entries + the reason)

Layer       = dawn | quake | solarwind | aurora | iss | moon | humanity | asteroid
PlanetEvent = { id, layer, t (UTC ms), lat?, lon?, intensity 0..1, label, sourceUrl, raw }
Note        = { t, layer, midi, vel, dur, lat?, lon?, eventId }
Automation  = { t, layer, param, value }
Score       = { range, keys: [{ t, root, mode }], notes, automation }

Spatial audio: the performer pans and softens each note by where it sits on screen.
Rotate the globe and the sound field rotates with it; far-side events are quieter.
Offline renders use a fixed view so they stay reproducible.

## 6. The orchestra
DAWN CHORUS — computed: sunrise over the ~5,000 largest cities (GeoNames cities15000,
  CC BY 4.0, preprocessed at build time)
  Sound: each city rings as dawn reaches it (latitude → pitch, population → velocity),
  over a soft continuous tone that swells with how many people the sunrise line is
  crossing right now
  Visual: glowing terminator; cities flare at sunrise

EARTHQUAKES — USGS earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_hour.geojson
  (poll 60 s)
  Sound: bells. Magnitude → loudness + decay; depth → pitch (deeper = lower);
  M6+ → deep gong
  Visual: M5+ rings expand at true surface-wave speed (~3.5 km/s ≈ 1.9°/min) and fade;
  smaller quakes pulse briefly

SOLAR WIND — NOAA SWPC services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json and
  rtsw_mag_1m.json (keep rows where active === true)
  Sound: continuous pad. proton_speed → brightness, proton_density → thickness,
  southward bz_gsm → tension
  Visual: halo intensity around the globe

AURORA — SWPC products/noaa-planetary-k-index.json + json/ovation_aurora_latest.json
  Sound: shimmer that swells with Kp
  Visual: aurora ovals glowing at the poles

ISS — celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=JSON (via proxy,
  cache ≥ 2 h) → json2satrec, propagate every frame
  Sound: a lone high voice whose pitch follows latitude, so each ~92-min orbit is one
  phrase; a chime at every orbital sunrise and sunset (~16 a day; compute Earth's shadow)
  Visual: bright point + ground track

MOON — computed
  Sound: bass drone. Phase → timbre (new = pure, full = rich); distance → volume
  Visual: the Moon in its true position

HUMANITY — Wikimedia EventStreams stream.wikimedia.org/v2/stream/recentchange (SSE),
  Wikipedias only, bot === false
  Sound: soft rain of plucks, ≤ 8/sec, spread across the stereo field by language
  Visual: faint sparks in the atmosphere. No fake geolocation.

ASTEROIDS (optional) — NASA NeoWs feed for today (free api.nasa.gov key as a
  server-side env var; layer skipped if absent)
  Sound: one low gong at the exact minute of closest approach

CONDUCTOR (deterministic)
- The Moon sets the key: root steps around the circle of fifths with lunar phase
  (12 keys per lunar month, ~2.5 days each)
- The Sun sets the mood: mode from Kp — 0–2 Lydian, 3–4 Dorian, 5+ Phrygian
- Key and mode change only on phrase boundaries

## 7. Phases — after each: stop, summarize, wait for my "go"
PHASE 0 — Feed spike (no UI)
- For every source confirm: HTTP 200, CORS, refresh rate, rate limits, license, payload shape
- Save one real payload per source for the tests (tests/fixtures/)
- Write docs/FEEDS.md: source | endpoint | CORS | refresh | limits | license | fallback
- CORS-blocked sources go through the relay (functions/api/[source].js)
- Never invent an endpoint. If one is dead, find the documented replacement or ask me.

PHASE 1 — The instrument (MVP)
- Globe + Dawn Chorus + Earthquakes + ISS + performer + Listen button + event log
  + per-layer status dots
- Deploy to Cloudflare Pages and send me the URL

PHASE 2 — Full orchestra
- Solar Wind, Aurora, Moon, Humanity, Asteroids + conductor rules
- Mixer drawer: mute / solo / volume per layer
- "Now playing" line, e.g. "Dawn over Lagos · M4.2 near Tonga, 3 min ago ·
  Solar wind 512 km/s · D Lydian"

PHASE 3 — Day of Earth
- A GitHub Action runs hourly and snapshots every feed into that day's data folder
  (compact, idempotent, deduped by timestamp). GitHub cron can lag or skip, and the
  rtsw files only hold about a day, so hourly snapshots make a missed run harmless.
- After 00:00 UTC it runs compose() in Node on the finished day and commits
  public/archive/YYYY-MM-DD.json (the score) + factual liner notes: quake count and
  largest, peak solar wind, max Kp, ISS orbits, cities that saw dawn
- The archive stores SCORES, not audio. Any browser can perform any day identically.
- 24 h → 3 min (480×). In offline mode, dense layers merge into swells.
- /day/YYYY-MM-DD: play, download audio (MP3 if a light encoder works, else WAV),
  share card (globe + date + key + stats)
- Humanity is excluded (no per-edit history). Never invent timing.

PHASE 4 — Time Machine (any date)
- Quakes: USGS FDSN event API by date; note that early catalogs are less complete
- Kp: GFZ kp.gfz.de/app/json/?start=…&end=…&index=Kp (from 1932, CC BY 4.0)
- Solar wind: NASA CDAWeb HAPI, dataset OMNI2_H0_MRG1HR (hourly from late 1963, gaps
  in early years; get parameter names from /hapi/info)
- Dawn + Moon: computed for any date
- ISS: only after 1998-11-20, and only if historical elements can be obtained; else silent
- Each layer shows "available / not available for this date"
- Test case: /day/1969-07-20

PHASE 5 — Stretch (only when I say go)
- Hear the Earth ring: after an M6.5+ quake, pull the real seismogram from a nearby
  station via EarthScope (formerly IRIS) FDSN services, speed it up ~1000× into human
  hearing, and play it under the gong
- Earth Radio: 24/7 live stream (headless Chromium → ffmpeg → Icecast or YouTube Live)
- Listening Stone: Raspberry Pi + speaker running WORLDSONG in kiosk mode (audio-only
  is fine). An object on a shelf that plays the planet forever.

## 8. Known traps — handle upfront
- NOAA retired products/solar-wind/plasma-*.json and mag-*.json in 2026. Use json/rtsw/*
  (proton_speed, proton_density, bz_gsm; filter active === true). The K-index JSON is
  now an array of objects, not a header row followed by value rows.
- CelesTrak's default output became CSV on 2026-05-09. Always pass FORMAT=JSON.
- iOS: set navigator.audioSession.type = 'playback' (if present) before starting audio,
  or silent mode mutes Web Audio. Start the AudioContext inside the tap handler.
  iOS may still pause audio when the phone locks; don't promise background play untested.
- Tone.Reverb builds its impulse response from random noise, which breaks determinism.
  Use Freeverb/JCReverb or a bundled IR file. Any noise source = a seeded,
  pre-generated buffer.
- USGS all_hour is dominated by tiny US quakes (dense US networks).
  M < 2.5 = quiet ticks; M2.5+ = real notes.
- EventStreams is meant for small-scale use. If traffic grows, move Humanity behind one
  server-side relay.
- Background tabs throttle timers. Schedule through Tone's lookahead, never setTimeout.
- All internal time in UTC ms; display in local time.
- You can't hear audio. Build /dev/replay (fixture windows at 1× / 10× / 60×, per-layer
  solo) and have me listen before any phase is called done. Measure peaks/RMS offline
  in tests.

## 9. Acceptance — Phase 1 must pass all; every later phase re-runs them
- [ ] Tap Listen → sound within 1 s on iPhone Safari (silent mode ON) and desktop Chrome
- [ ] Every audible event appears in the log within 1 s with a working source link
- [ ] Block any one feed in DevTools → that layer shows "down" and fades; others play on
- [ ] Composer snapshot tests: 3 fixture windows → identical score hash on every run
- [ ] Every note in key; master peak ≤ -1 dBFS; no dropouts in 30 min of play
- [ ] ≥ 30 fps on a mid-range phone, 60 fps on desktop; honors prefers-reduced-motion
- [ ] Event log doubles as live captions (screen-reader friendly)

## 10. Working rules
- One phase at a time. End each with: what shipped, what broke, what's next. Then stop.
- Log every non-obvious decision in docs/DECISIONS.md with date + reason.
- Small, boring dependencies. Commit at the end of each phase.
