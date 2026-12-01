# WORLDSONG — Decisions
Version 1.1 · 2026-12-01

**2026-12-01 · three.js directly, not globe.gl.** The terminator, city lights and true-speed quake rings are custom shaders. Writing them on plain three.js gave full control and a smaller bundle (845 KB minified, 235 KB gzipped, including Tone.js).

**2026-12-01 · No proxy in Phase 1.** USGS and CelesTrak both allow cross-origin requests, so a static host is enough. The proxy arrives with Phase 2 (SWPC files are huge) and Phase 4 (GFZ blocks CORS).

**2026-12-01 · Snapshot fallback with a 24-hour delay.** Pages on claude.ai can't fetch outside hosts. Rather than go silent, earthquakes replay USGS's real past-day feed at the same time of day, one day later. The chip says "24 h delay" and every log line says when the quake really happened. Nothing is invented; the rhythm is the planet's own.

**2026-12-01 · Dawn picks per absolute 2.5 s window.** Each window sounds its most populous sunrise (ties go to the lower GeoNames id), so the choice doesn't depend on timer jitter. Tested at 250 ms and 500 ms step cadence: same notes.

**2026-12-01 · Sunrise = Sun at −0.833° altitude, computed for 10,000 places.** That's the standard refraction-corrected definition. Populations come from GeoNames via `all-the-cities` (CC BY 4.0).

**2026-12-01 · Seeded convolution reverb.** Tone.Reverb builds its impulse from random noise; ours comes from a seeded mulberry32 generator, so renders are reproducible.

**2026-12-01 · Levels.** Measured offline on a dense passage (dawn every 2.5 s, a quake swarm, the M6.8 gong, ISS notes, ticks): peak −2.1 dBFS, RMS −21.4 dBFS; drone bed alone −22.9 dBFS RMS. Chain: compressor (−20 dB, 3:1) → limiter (−3 dB) → trim 0.85, because the limiter overshot by about 2 dB on the gong.

**2026-12-01 · Phase 1 mood is fixed.** Major pentatonic (a subset of Lydian) until Phase 2 lets Kp pick the mode. The Moon already sets the key.

**2026-12-01 · Bass needs harmonics.** Phone speakers drop out below ~200 Hz, so the Moon drone carries its 2nd and 3rd partials and a filtered saw that grows with illumination.

## Phase 2

**2026-12-01 · Michael's instruction, word for word:**
> Go ahead with Phase 2. Host it on Cloudflare Pages from the private worldsong repo, with the relay as a Pages Function and the pages.dev address locked to me with Cloudflare Access (free tier). Keep the NASA key in a Cloudflare secret. I'll enter it myself, so never put it in code or chat.
>
> Build in this order:
> 1. Solar wind pad, plus the Sun picking the scale.
> 2. Mixer with solo and volume for each layer, and the fuller "Now playing" line.
> 3. Aurora shimmer and the Wikipedia plucks, human edits only, capped at a few per second.
> 4. Asteroid gong last.
>
> Keep everything at $0. Show me the link once steps 1 and 2 are live, before you start 3 and 4.

> As long as it matches your plans

**2026-12-01 · The relay reads only the head of NOAA's files.** `rtsw_wind_1m.json` is ~2.9 MB and `rtsw_mag_1m.json` ~1.6 MB, newest row first. The Pages Function streams each file, parses rows as they arrive, and stops after 60 active rows (~140 KB read). That keeps it far inside the Workers Free limit of 10 ms CPU per request; parsing the whole file would not.

**2026-12-01 · Only the active spacecraft counts.** NOAA's files interleave three spacecraft (on Dec 1: SOLAR1 active; ACE and IMAP inactive). The relay keeps `active: true` rows and joins wind and magnetic field by minute.

**2026-12-01 · The relay takes a source key, never a URL.** `/api/solarwind` and `/api/kp` only; anything else is 404. Access protects the relay along with the site.

**2026-12-01 · The Sun's moods are pentatonic colours of each mode.** The spec said Lydian / Dorian / Phrygian. Calm uses the major pentatonic and is labelled "major" because Lydian's raised 4th grinds against the drones' fifth; unsettled is a Dorian pentatonic (C E♭ F G A); storm is a Phrygian "in" scale (C D♭ F G A♭), which is meant to sound tense. Thresholds: Kp < 3 calm, 3–5 unsettled, 5+ storm, with hysteresis (storm holds until Kp < 4.5; unsettled until < 2.6). Kp = mean of the last 30 one-minute estimates.

**2026-12-01 · Solar wind pad levels.** Speed 280–750 km/s maps to a 420–3,360 Hz filter (below ~420 Hz a phone speaker plays nothing). Measured offline: a calm pad adds ~1 dB RMS under the drones; a storm pad with every other layer busy peaks at −1.6 dBFS.

**2026-12-01 · Mixer settings live in the browser (localStorage).** One person, one device: no server state needed, and it costs nothing.
