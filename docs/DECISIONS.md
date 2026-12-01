# WORLDSONG — Decisions
Version 1.0 · 2026-12-01

**2026-12-01 · three.js directly, not globe.gl.** The terminator, city lights and true-speed quake rings are custom shaders. Writing them on plain three.js gave full control and a smaller bundle (845 KB minified, 235 KB gzipped, including Tone.js).

**2026-12-01 · No proxy in Phase 1.** USGS and CelesTrak both allow cross-origin requests, so a static host is enough. The proxy arrives with Phase 2 (SWPC files are huge) and Phase 4 (GFZ blocks CORS).

**2026-12-01 · Snapshot fallback with a 24-hour delay.** Pages on claude.ai can't fetch outside hosts. Rather than go silent, earthquakes replay USGS's real past-day feed at the same time of day, one day later. The chip says "24 h delay" and every log line says when the quake really happened. Nothing is invented; the rhythm is the planet's own.

**2026-12-01 · Dawn picks per absolute 2.5 s window.** Each window sounds its most populous sunrise (ties go to the lower GeoNames id), so the choice doesn't depend on timer jitter. Tested at 250 ms and 500 ms step cadence: same notes.

**2026-12-01 · Sunrise = Sun at −0.833° altitude, computed for 10,000 places.** That's the standard refraction-corrected definition. Populations come from GeoNames via `all-the-cities` (CC BY 4.0).

**2026-12-01 · Seeded convolution reverb.** Tone.Reverb builds its impulse from random noise; ours comes from a seeded mulberry32 generator, so renders are reproducible.

**2026-12-01 · Levels.** Measured offline on a dense passage (dawn every 2.5 s, a quake swarm, the M6.8 gong, ISS notes, ticks): peak −2.1 dBFS, RMS −21.4 dBFS; drone bed alone −22.9 dBFS RMS. Chain: compressor (−20 dB, 3:1) → limiter (−3 dB) → trim 0.85, because the limiter overshot by about 2 dB on the gong.

**2026-12-01 · Phase 1 mood is fixed.** Major pentatonic (a subset of Lydian) until Phase 2 lets Kp pick the mode. The Moon already sets the key.

**2026-12-01 · Bass needs harmonics.** Phone speakers drop out below ~200 Hz, so the Moon drone carries its 2nd and 3rd partials and a filtered saw that grows with illumination.
