# WORLDSONG — Decisions
Version 1.30 · 2026-12-02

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
> Go ahead with Phase 2. Host it on Cloudflare Pages […], with the relay as a Pages Function and the pages.dev address locked to me […]. Keep the NASA key in a Cloudflare secret. I'll enter it myself, so never put it in code or chat.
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

**2026-12-01 · The relay takes a source key, never a URL.** `/api/solarwind` and `/api/kp` only; anything else is 404. While the site is locked, the relay is locked with it. *Updated later the same day: the relay now serves `solarwind`, `kp`, `aurora` and `asteroids` (live), `kphist`, `omni` and `cad` (Time Machine) and `iss` (CelesTrak elements, cached two hours); anything else is still 404.*

**2026-12-01 · The Sun's moods are pentatonic colours of each mode.** The spec said Lydian / Dorian / Phrygian. Calm uses the major pentatonic and is labelled "major" because Lydian's raised 4th grinds against the drones' fifth; unsettled is a Dorian pentatonic (C E♭ F G A); storm is a Phrygian "in" scale (C D♭ F G A♭), which is meant to sound tense. Thresholds: Kp < 3 calm, 3–5 unsettled, 5+ storm, with hysteresis (storm holds until Kp < 4.5; unsettled until < 2.6). Kp = mean of the last 30 one-minute estimates.

**2026-12-01 · Solar wind pad levels.** Speed 280–750 km/s maps to a 420–3,360 Hz filter (below ~420 Hz a phone speaker plays nothing). Measured offline: a calm pad adds ~1 dB RMS under the drones; a storm pad with every other layer busy peaks at −1.6 dBFS.

**2026-12-01 · Mixer settings live in the browser (localStorage).** One person, one device: no server state needed, and it costs nothing.

## Phase 2, steps 3 and 4

**2026-12-01 · Michael's instruction, word for word:**
> Complete all steps and provide me a completed paxkage

**2026-12-01 · The relay reads OVATION as bytes.** The aurora file is ~918 KB of `[lon, lat, value]` integers. `JSON.parse` on it took ~4.4 ms of CPU, too close to the Workers Free limit of 10 ms once network work is added. A byte scanner reads it in ~3.5 ms and returns only cells poleward of 40° with at least 3% probability, on a 2° grid (2,880 cells in the test file, 29 KB), plus the oval's peak and its equatorward edge in each hemisphere.

**2026-12-01 · Aurora sound.** Four soft sines on the key's 1st, 2nd, 3rd and 5th scale degrees, each drifting on its own slow LFO (0.11–0.31 Hz), high-passed at 700 Hz. Loudness: 75% from Kp, 25% from the oval's brightest cell, so it is nearly silent on quiet nights and fills in during storms. On the globe, green points brightest on the night side.

**2026-12-01 · Wikipedia comes straight from Wikimedia, not through the relay.** EventStreams allows cross-origin requests, so relaying it would only spend the free request and CPU budget. Measured: ~37 events a second across all wikis, ~44 KB/s, about 150 MB an hour; human edits on Wikipedia alone run ~3 a second. So the page connects only while you're listening and the layer is audible (mute or solo-away disconnects it), keeps `bot === false`, types `edit` and `new`, domains ending `.wikipedia.org`, and plays at most 3 notes a second (token bucket). The log gets one line every 15 seconds (count, plus a link to one edit) instead of one per edit. If Wikimedia refuses a connection, the page retries after 5 s, doubling up to 5 min; dropped connections the browser resumes on its own.

**2026-12-01 · Asteroids: one gong per close approach, at its minute.** The relay asks NASA's NeoWs feed for today and tomorrow (UTC), at most hourly, with the `NASA_API_KEY` secret. Its answer never contains the request URL or the key, and a test checks that. No key yet: the chip says "needs key". NASA down: the chip says so and the rest plays on. The gong is an FM bell with a sub: bigger rocks sound lower, closer passes louder and longer (8–18 s), and the atmosphere flashes.

**2026-12-01 · Levels with all eight layers.** Worst case measured offline: storm pad, full aurora, Wikipedia at its cap with large edits, and a 900 m asteroid at 0.3 lunar distances landing on top of an M6.8 gong. A stacked gong pushed the peak to −0.24 dBFS, so the asteroid level went from 0.75 to 0.6 and the final trim from 0.85 to 0.78. Result: peak −1.28 dBFS, RMS −20.0 dBFS; drone bed alone −23.6 dBFS RMS.

**2026-12-01 · The start screen names what isn't live.** Instead of one generic line, it lists each layer that is stale, down or waiting for a key ("The asteroids: needs key. Everything else is live.").

## Hosting later

**2026-12-01 · Michael's words, word for word:**
> worldsong will go on worldsong.si once it's complete

**2026-12-01 · What that means.** Until then it stays on the pages.dev address (`worldsong-3jc.pages.dev`), locked to Michael. The domain is the one part that isn't $0.

## Cloudflare setup, done 2026-12-01

**Michael's words, word for word:**
> i want to put it on worldsong.si

> i've already bout it

- **Site:** Pages project `worldsong`, live at `https://worldsong-3jc.pages.dev` (Cloudflare added `-3jc` because the plain name was taken). Built from `main`, no build command, output `public`.
- **GitHub:** Cloudflare's Pages app can read only the repositories Michael approved.
- **Lock:** during development the site and every preview link are locked to Michael.
- **NASA key:** Michael typed it into the `NASA_API_KEY` secret himself; the site was redeployed. Checked live: all four relay feeds answer (6 asteroid passes today), no key in any answer, start screen says every layer is live.
- **worldsong.si:** registered by Michael and added to Cloudflare on the Free plan. It stays locked until Michael says to make it public.

**2026-12-01 · worldsong.si is connected, still locked.** worldsong.si was locked first, then added as a custom domain on the Pages project. Checked: without signing in, neither the page nor `/api/*` can be reached; signed in, the start screen says every layer is live.

## Phases 3, 4 and 5

**2026-12-01 · Michael's words, word for word:**
> go on the rest of the phases

**2026-12-01 · Day of Earth (Phase 3).** A GitHub Action (`.github/workflows/days.yml`) runs at 17 past every hour. `scripts/days.mjs` saves the short-lived feeds into `data/days/YYYY-MM-DD/`, one row per line, merged by timestamp: solar wind and field (1-minute), Kp (1-minute estimates and the 3-hour index), the aurora oval's peak and edges, and the space station's orbital elements. A missed run loses nothing; the NOAA files hold about a day. After each UTC day ends (and 30 minutes for USGS to catch up), it fetches that day's earthquakes from the USGS catalogue and close approaches from JPL, then composes `public/archive/YYYY-MM-DD.json`. It waits up to 48 hours for USGS rather than publish a day without earthquakes.

**2026-12-01 · Builds stay free.** Snapshot commits start with `[CF-Pages-Skip]`, so Cloudflare Pages (500 builds a month on Free) builds only when a new day's score lands. GitHub's free Actions time for private repos covers the hourly run (about 750 of the 2,000 Linux minutes a month). The Action uses only the repo's built-in token: no new keys.

**2026-12-01 · Scores, not audio.** A day is 180 seconds (one second = 8 minutes). The score stores notes with their pitch, loudness and pan, the key and mood every 20 seconds, and one setting per second for the solar-wind pad, the aurora and the dawn swell (about 45 KB a day). Dense layers merge: one dawn note per second (the most populous sunrise in those 8 minutes) over a swell; M2.5+ earthquakes kept, spaced at least 0.5 s apart; smaller ones thinned to the two largest per second; the space station every 2.5 s plus its orbital sunrises and sunsets. Wikipedia is left out (no per-edit history). Composing takes about a second.

**2026-12-01 · The player.** `/day/YYYY-MM-DD` (Cloudflare rewrites `/day/*` to `day.html`). Play, pause, seek; the globe replays the day with the terminator sweeping round, quakes appearing where and when they happened, rings at true surface-wave speed. Audio download is a WAV (no MP3 encoder is light and permissively licensed; a 187-second render measured −2.1 dBFS peak, −21.6 dBFS RMS). The share card is a 1080×1080 PNG drawn on a plain canvas.

**2026-12-01 · Time Machine (Phase 4).** Days without a recording are rebuilt in the browser: USGS earthquakes directly (it allows browser requests; M2.5+ before 2000), and through the relay, because they don't: GFZ Kp from 1932 (`/api/kphist`), NASA OMNI2 hourly solar wind from late 1963 (`/api/omni`, parameter names read from HAPI's `/info`), JPL close approaches (`/api/cad`, no key). Past days are cached for a month. The aurora follows Kp (no oval history). The space station sounds only within 4 days of the orbital elements the page has; older days stay silent. Each layer is marked available or not.

**2026-12-01 · Hear the Earth ring (Phase 5).** The IRIS timeseries service has been retired, so seismograms come from EarthScope's FDSN dataselect service as miniSEED, decoded in the page (`src/mseed.js`, Steim-1 and Steim-2). Checked against real data: 10 minutes of IU.ANMO decoded to 24,000 continuous samples; the 2011 M9.1 Tōhoku quake found IU.MAJO (Matsushiro), 3.7° away, and played as 3.6 s at 1000×.

**2026-12-01 · Listening Stone and Earth Radio (Phase 5).** Kiosk mode (`?kiosk`, `?kiosk=audio`) is live. The radio streamer works (a 25-second test recording sounded right) but needs an always-on machine, a public-or-private choice, and secrets only Michael can create, so it is documented in `docs/PHASE5.md` and not switched on.

**2026-12-01 · First recording run.** The first hourly run (17:17 UTC) also saved SWPC's 7-day Kp history, so 24–30 November get archive pages too, three per run. They have earthquakes, Kp (and the aurora from Kp), asteroids, dawn and the Moon, but no solar wind or space station: recording began on 1 December, and each page says which layers are missing.

**2026-12-01 · Storm days keep the magnetic field.** OMNI has no speed or density for all of 29–30 October 2003 (the plasma instrument was blinded), but the field is there, with Bz down to −26.5 nT. Hours with only the field now drive the pad (middle brightness; Bz sets the tension), and the notes say "speed not recorded". OMNI's data run about a week behind for plasma and five weeks for the field.

**2026-12-01 · Deploys reach browsers at once.** worldsong.si's Cloudflare zone tells browsers to keep `.js` files for 4 hours. The build now writes `app.js?v=<hash>` and `day.js?v=<hash>` into the pages, which browsers always recheck.

**2026-12-01 · Before going public.** Michael: "Go and also I want to track Joe [how] many visitors to the page". Done: the sources panel says v1.3 and covers the Earth ringing, Days and the Time Machine; `/licenses.txt` holds the data credits and the license of every bundled package, rebuilt with each build; link previews (Open Graph tags, `og.png`). Visitor counts: Cloudflare Web Analytics is on for the Pages project (free, no cookies; it counts browsers that run the page, so not bots, and ad blockers hide some visits). See Cloudflare → Analytics → Web analytics → `worldsong-3jc.pages.dev` (+ `worldsong.si`). The zone's own Analytics → Visitors tab also counts visits, bots included. The Wikipedia titles stay as they are; he didn't ask to hide them.

**2026-12-01 · Earning money: tips first.** Michael: "And consider how to monetize the page somehow but still offer free". Then: "Let’s start with 2 and monitor the traffic", "I already have a stripe account so I could get grok bots to connect it", "Ko-fi works for me". So: a Ko-fi tip page, with a "Support Worldsong" link in the sources panel and on the day pages; the music stays free. He creates the Ko-fi page himself; the link goes live once it exists. Keepsakes (option 1) wait for the traffic numbers.

**2026-12-01 · Ko-fi live; credits, license, commits, Monday report.** Michael: "Yes and The Ko-fi page is live: https://ko-fi.com/worldsong […]" (how tips are paid out stays out of these notes until he confirms it). His instructions, word for word:
> 1. Turn on the "Support Worldsong" links pointing to https://ko-fi.com/worldsong, in the "Where the sounds come from" panel and at the bottom of the day pages, as planned. Keep them out of the bottom bar.
> 2. Add a Ko-fi line to /licenses.txt and the credits page.
> 3. Fix the sources panel: it says the Time Machine rebuilds any date back to 1900 from every source, but in src/history.js Kp starts in 1932, OMNI in 1963 and ISS in 1998. Say earthquakes go back to 1900 and the others from their start years.
> 4. Add a LICENSE file (© Michael McClanahan) and set package.json author to "Michael McClanahan (@tnvolman)" with the matching license.
> 5. From now on, commit as Michael McClanahan <tnvolman@users.noreply.github.com>, not as Claude.
> 6. Update docs/DECISIONS.md (the relay now serves aurora, asteroids, kphist, omni and cad) and the SETUP.md URLs (worldsong-3jc.pages.dev).
> 7. Set up the Monday traffic report, including the check that the daily recordings are still saving.

How each was done:
1. The links also sit on the Days index. The bottom bar is unchanged.
2. `/licenses.txt` is the credits page (the "Credits and licenses" link), so it has one Ko-fi line.
3. The panel now names each source's start year. Asteroid approaches (NASA/JPL) also go back to 1900. The space station existed from 1998, but only its current orbit is on hand, so it plays only on the last few days.
4. "All rights reserved", because the repo is private. `package.json` says `"license": "SEE LICENSE IN LICENSE"`. The credits page and the panel carry "© 2026 Michael McClanahan". The third-party licenses are unchanged.
5. The repo's git identity is now Michael McClanahan <tnvolman@users.noreply.github.com>. Since commit `a3b34d1`, commits carry no bot credit (see `CLAUDE.md`). The hourly recorder keeps its own name (`worldsong-days`).
7. A Claude scheduled task runs Mondays at 7:43 am ET on the Mac's Claude browser. It checks that the hourly recorder runs and the daily pages land, then reads visits and the relay's daily requests against the 100,000 free limit.

**2026-12-01 · Version 1.4.** 1.3.0 is the Phases 3–5 release (the zip, commit `b43b887`). Everything added since (credits and licenses page, link previews, visitor counts, Support Worldsong links, LICENSE, panel fixes) is 1.4.0: `package.json`, `package-lock.json`, the sources panel and `/licenses.txt` now agree with the README. Michael: "Go ahead".

**2026-12-01 · No Wikipedia titles on screen.** The live stream is unfiltered, so a vandal's page title could show in the event log. The log now says how many edits played and which wiki the latest came from, without the title; its link still opens the edit on Wikipedia, and the plucks sound the same. Michael: "Do the one choice and then I’ll let you know".

**2026-12-02 · Team review before unlocking (at `dd2ab08`).** Michael: "Before Worldsong's site unlocks, please fix these (team review at dd2ab08). Repo stays private." His list, word for word:
> 1. Add public/_headers: HSTS, X-Content-Type-Options nosniff, frame-ancestors 'none', Referrer-Policy strict-origin-when-cross-origin, Permissions-Policy, and a first Content-Security-Policy that still allows the live feeds, Google Fonts and Cloudflare Web Analytics.
> 2. Redirect worldsong-3jc.pages.dev to https://worldsong.si so there is one public origin.
> 3. CelesTrak: cache it server-side in the Pages Function instead of fetching on every visit, and stop redistributing raw issElements in public/archive.
> 4. Relay: send a descriptive User-Agent with contact info (JPL fair use). Change scripts/days.mjs:22 so it no longer says "private art project".
> 5. licenses.txt: state each source's terms (CelesTrak, NASA/JPL/OMNI, EarthScope, Wikimedia), add "EarthScope Consortium, NSF award 2435260", credit the "Where the ISS at?" fallback, and remove "paid out through Stripe" until I confirm it.
> 6. Add a short privacy notice covering Cloudflare Web Analytics, Google Fonts and the live data feeds.
> 7. Brand: add a favicon, apple-touch-icon and theme-color. Fix phone line breaks (tagline ending "can play", moon line "crescent", hero "an / asteroid", Day index lone "2026", Time Machine blurb at 1440 ending "date"). Cut the 47-word hero paragraph. Regenerate og.png so "solar wind" stays on one line.
> 8. Docs: remove my personal email, Access setup, registrar/DNS notes and the private repo name from docs/; fix PROMPT.md (it's vanilla JS + esbuild + Cloudflare, not Vite/TS/Vercel); fix DECISIONS.md:117 Ko-fi claim.
> 9. Run npm test and the build, push, and tell me the new commit.

How each was done:
1. `public/_headers` sets HSTS (one year, subdomains), nosniff, `X-Frame-Options: DENY`, `frame-ancestors 'none'`, the referrer policy, a Permissions-Policy that turns off camera, microphone, location, motion sensors, payment, USB and Topics, and an enforced CSP: scripts from the site and Cloudflare Web Analytics; styles from the site and Google Fonts (inline styles allowed); fonts from Google; connections only to the site, USGS, EarthScope, Wikimedia EventStreams, "Where the ISS at?" and Cloudflare's analytics endpoint. Checked in headless Chromium (live page while listening, kiosk, Days, an archived day and a Time Machine day while playing, privacy page): no violations. Relay answers carry nosniff too.
2. Handed to Rhea (see the next entry).
3. New relay source `/api/iss`: the server asks CelesTrak at most once per two hours per Cloudflare location and keeps an error answer as long (CelesTrak's policy: at most hourly, stop at any error). The live page and the Time Machine use it; "Where the ISS at?" is the only fallback. Scores keep only the computed path, the day player replays from it, the eight archived days lost their `issElements`, and the bundled `public/data/iss.json` is gone (it was the same raw elements; it lives on as a test fixture). The recorder asks CelesTrak on even UTC hours only, once, with no retry after an error.
4. One User-Agent for the relay and the recorder, `Worldsong/1.4 (+https://worldsong.si; worldsong@worldsong.si) live Earth data turned into music` (contact added in the next entry).
5. `/licenses.txt` states each source's terms and credits, including "NSF award 2435260", the network DOIs, SPDF's acknowledgement sentence, CelesTrak's usage policy, Wikimedia's Terms of Use, and "Where the ISS at?". The Ko-fi line no longer says how tips are paid out.
6. `/privacy` (version 1.0): visit counts, fonts, live data, what stays on the device (mixer levels), Ko-fi. Linked from the sources panel and the day pages.
7. Icons from one drawing (`scripts/icons.mjs`): night globe with the line of dawn. Line breaks: balanced tagline; the moon line breaks only between its parts; the hero is one line again ("The planet is playing."), as the first-screen spec says; archive dates keep "December 1, 2026" together and phone rows stack; "any date" stays together. `og.png` re-rendered with "solar wind" together.
8. Docs no longer carry the personal email, the lock setup, registrar and DNS notes or the repo's name; SETUP.md is rewritten; PROMPT.md 1.1 names the real stack and files; the Ko-fi entry keeps Michael's words without the payout details.
9. Tests and build run before the push.

**2026-12-02 · Contact address; the redirect goes to Rhea.** Michael, word for word:
> Use worldsong@worldsong.si as the contact address, in the relay and recorder User-Agent and as a contact line on /privacy. It already forwards to my Gmail, so don't set up hello@.
>
> Skip item 2. Rhea is setting up the pages.dev redirect and the /api/* rate limit in Cloudflare, so stay out of the Cloudflare dashboard.
>
> Keeping the hero paragraph removed is fine for now; Lily will check it in the re-review.

Done: the address is a constant in `src/history.js` used by the relay and `scripts/days.mjs` (the `CONTACT` and `WORLDSONG_CONTACT` variables are dropped), and `/privacy` 1.1 has a Contact section. Claude stays out of the Cloudflare dashboard. For the rate limit: one listening tab calls `/api/*` about 85 times an hour, about 6 at once when the page opens, and each Time Machine date adds 3.

**2026-12-02 · Second review fixes (at f2f618e).** Michael, word for word:
> Final pre-unlock fixes from the team's second review (at f2f618e). Repo stays private, Access stays on, and stay out of the Cloudflare dashboard (Rhea already turned on HTTPS redirects and edge caching for /api).
> 1. /privacy typography: at 360px "Ko-fi" hyphenates across lines and "Time Machine" splits; at 320px the Support paragraph ends on a lone "Ko-fi." Keep those phrases together (non-breaking hyphen/space) and rebalance the last line.
> 2. licenses.txt: stop saying CelesTrak data is "freely available under" its usage policy; link https://celestrak.org/usage-policy.php instead.
> 3. Time Machine: a 429 or 424 currently shows "not available for this date" (src/day-sources.js:8-14, 22-27). Add a distinct "busy, try again" state and one automatic retry.
> 4. Stagger the 5 /api calls on page load about 1 second apart so a few people on one shared network don't hit the rate limit (10 per 10s per IP).
> 5. README.md:13-14 still says "locked to Michael"; update it.
> Run npm test and the build, push, and send me the new commit.

How each was done:
1. `/privacy` 1.2: "Ko-fi", "Ko-fi’s" and "Time Machine’s" sit in no-wrap spans rather than using U+2011, so find-in-page and copying still match "Ko-fi". "to Ko-fi." stays together, and "applies there" keeps the last line from being one word. The live page's "Support Worldsong on Ko-fi." ended on a lone "Ko-fi." at 360 px; that phrase now stays whole. Checked with the real fonts from 300 to 1280 px.
2. `/licenses.txt` links CelesTrak's usage policy (https://celestrak.org/usage-policy.php) and no longer calls the data "freely available".
3. Time Machine: 429, 424 and 502–504 answers, timeouts and dropped connections count as busy. A busy source is retried once: after Retry-After if the answer has one, otherwise after 10 s for the rate limit (Cloudflare's free plan blocks for 10 s) and 3 s for the rest; a timeout isn't retried. Still busy: its layers show "busy, try again" (dashed chip), and a line above the player names them with a Try again button. A 404 or an empty answer is still "not available for this date". Tests cover the retry, Retry-After, and busy versus not available.
4. Live page: Kp goes first and is the only call the Listen button waits for (it sets the mood, and so the key); the space station, solar wind, aurora and asteroids follow at 1, 2, 3 and 4 s, and later polls keep that spacing. The start screen's feed note fills in once the last of them is back. A 10-second window still holds all 5 calls, so the stagger spreads a page load out but doesn't lower its count.
5. README: "Cloudflare Pages: deploys from this repo" and "worldsong.si: connected; behind Cloudflare Access until launch".

**2026-12-02 · No one-word last lines (Forge Governor at e4ecd02).** Michael, word for word:
> One last typography fix before unlock (Forge Governor at e4ecd02). On the main page's sources panel, each of these ends on a single word alone on the last line, with the real Instrument fonts:
> - 320px: the aurora entry ends on "brightness." and the credits end on "· Privacy."
> - 360px and 390px: the Moon entry ends on "month."
> - 1280px: the Earth ringing entry ends on "hear."
> Fix all four so every last line has at least two words (text-wrap: pretty or nowrap on the final words, same approach as /privacy), then check 300-1440px for any others. Also tick the SETUP.md box that says Rhea "is setting up" the pages.dev redirect; it's live.
> Run npm test and the build, push, and send me the new commit.

Done: the drawers' paragraphs use `text-wrap: pretty`, and every paragraph in the sources panel, the mixer and log hints, and the "can't draw the globe" line has no-break spaces between its last words ("can hear.", "keys a month.", "licenses · Privacy."), so a last line keeps at least two words, in browsers without `pretty` too. A sweep with the real fonts (every 10 px from 300 to 1440 plus common phone widths, with and without a classic scrollbar) found 13 such endings in the sources panel and a few elsewhere, all fixed the same way: the mixer and log hints, the start screen's feed note, two `/privacy` lines (version 1.3), and the day player's liner notes, where numbers now keep their units (km/s, nT, LD, UTC, "billion people"). After the fix the sweep finds none on the main page, `/privacy`, `/day/`, two recorded days or a Time Machine day. SETUP.md 1.7 and the README say the pages.dev redirect is live; it keeps the path and query.

**2026-12-02 · The logo.** Michael, word for word: "Adequate logo for it?", then "WorldSong logo should say both", "Soften A so they look more like sound waves" and "Let’s go with A."
Done: the mark is "Dawn chorus": the night globe with the line of dawn (the old icon), with soft sound waves spreading from its sunrise side, so it says both world and song. `scripts/icons.mjs` draws it and writes `public/logo.svg`, `favicon.svg` (a bolder cut for tab sizes: no city lights, two waves), `favicon.ico` (16 and 32 px) and `apple-touch-icon.png`; the share picture `og.png` shows the mark beside the name. The name stays "Worldsong": asked "What would you do about the name?", Claude recommended keeping it, and no change was asked for. The other two options, B (Planet note) and C (Staff globe), stay on the "Worldsong logo options" design canvas.

**2026-12-02 · Lock-screen player.** Michael, word for word:
> That blank square on the lock-screen player won't fill in on its own when the site's icons change. It comes from the page's audio settings, which name an artwork image for the player. Right now it names none, or names a file that doesn't exist. Since Claude is already swapping in A, ask it to also set the lock-screen player artwork to the A icon at 512×512. While it's in there, Claude can change the "worldsong.si" title to something like "Worldsong · Key of E♭ major".

Done: the pages named no artwork and no title at all. `src/now-playing.js` sets both through the Media Session API: the artwork is `public/artwork-512.png` (mark A on the night background, 512×512, written by `scripts/icons.mjs`), and the live page's title follows the key, e.g. "Worldsong · Key of E♭ major" (Dorian and Phrygian when the Sun changes the mood). A day page's player is titled with its date, e.g. "Worldsong · March 11, 2011". Tests cover the title and the artwork.

**2026-12-02 · Wordmark options, the new tagline, plain tab icons.** Michael, word for word:
> Please give me 3 or 4 wordmark options for "Worldsong" before you build anything. Pair each with the A mark and show it large, in the header at 390px, and stacked for square avatars, on dark and light. Explore custom lettering on Instrument Serif (a W that echoes the sound waves, or an o shaped like a globe), a serif with more character, and small caps or letter-spaced versions. Keep it one word, readable at 20px, with no color split on "song". Recommend one and say why.
> Change the tagline to "An instrument declaring His handiwork". Under it, in the same muted style, add: "The heavens declare the glory of God; and the firmament sheweth his handywork." — Psalm 19:1. Keep the reference on one line and leave out "KJV". The tone stays gentle and welcoming. Update the share image and meta description to match, and make sure the tagline wraps to no more than two lines at 390px.
> For the 16px and 32px tab icons, use the simple globe and dawn line without the waves. Rebase onto the latest main before pushing, because the Donate button is live there.

Done:
- Wordmarks: four options on the "Worldsong logo options" design canvas, page "Wordmarks", each with mark A: large on dark and light, in the header at 390 px, stacked for square avatars, and the name alone at 20 px. 1 Instrument Serif with a globe o; 2 Instrument Serif with a ripple W (a bowed W was tried first and looked damaged); 3 Fraunces, recommended; 4 Marcellus small caps, letter-spaced (it has to run smaller in the header to clear the key readout). Nothing goes into the site until one is picked.
- Tagline: "An instrument declaring His handiwork". Under it, in the same muted style, “The heavens declare the glory of God; and the firmament sheweth his handywork.” with "— Psalm 19:1" on its own line, never broken. At 390 px the tagline takes two lines and the verse three (four at 320 px); the key readout wraps no more than before, and no last line is a single word from 300 to 1440 px.
- The page description, og:title, og:description, og:image:alt, the share image and the README carry the new words. The share image dropped its list of layers; the description now carries it.
- Tab icons: favicon.svg and favicon.ico (16 and 32 px) are the plain globe and line of dawn, filling the square, with a brighter rim for dark tab bars. The larger icons keep the waves.

**2026-12-02 · Wordmark: Marcellus small caps.** Michael, word for word:
> Go with option 4, Marcellus small caps, letter-spaced. Use the A mark beside it in the header and stacked for square avatars. In the header, make the wordmark as large as it can be without wrapping the key readout at 390px, and never smaller than 20px. Apply it on the main page, Days and privacy, plus the share image. Then rebase onto the latest main before pushing.

Done (Claude had recommended option 3, Fraunces; Michael chose option 4):
- `scripts/wordmark.mjs` letters "Worldsong" from Marcellus SC (small caps, letter-spaced 0.1 em) as outlines and locks it up with mark A, the globe as tall as a capital and sitting on the baseline: `public/lockup.svg`, and in `public/brand/` a lockup for light backgrounds and the stacked square avatars, dark and light, as SVG and 1024 px PNG, kept inside the circle a round avatar crops to.
- The headers on the main page, Days and privacy use the lockup at `clamp(20px, 6.4vw, 30px)`: 24.96 px at 390 px, the largest that keeps "Key of E♭ major" on one line (25.5 px wraps it); 20 px below 313 px; 30 px from 469 px up. The header column can't shrink below the lockup, so it never runs under the key readout. Dorian and Phrygian key names wrap at 390 px at any wordmark size, as they did before.
- The share image shows the lockup over the globe. `/licenses.txt` credits Marcellus SC (SIL Open Font License 1.1).

**2026-12-02 · Tagline wrap on phones.** Michael, word for word:
> on a phone, the tagline breaks after "An instrument," which leaves "declaring His handiwork" as its own line. Let the tagline run the full width of the wordmark so it wraps more evenly, or set it a touch smaller so it fits on one line.

Done: one line would need about 10 px type at 390 px (the tagline is 237 px wide at 13 px; the wordmark is 184 px), so the tagline now fills the wordmark's width before it wraps: "An instrument declaring / His handiwork" at every phone width from 320 to 430 px, one line on wider screens. The verse keeps its balanced wrap; the key readout is unchanged.

**2026-12-02 · Centred header on phones; Psalm 19:1 above the invitation.** Michael, word for word:
> Try a centered header on mobile. Center the A mark and the Marcellus WORLDSONG wordmark at the top, with "An instrument declaring His handiwork" on one line under it. Shrink the tagline slightly if it needs to fit at 390px. Move the Psalm 19:1 verse out of the header and put it just above "The planet is playing" in a soft, muted italic, keeping "— Psalm 19:1" on its own line. Keep the key, moon and Kp readout small in the top right, and make sure it doesn't collide with the centered wordmark at 390px. Leave desktop as it is unless centering looks better there too. Deploy it to a preview so Michael can compare it side by side with the current version, then rebase onto the latest main before pushing.
> I am looking for Premium elite design
> To match the awesome tool

Built on the `centered-header` branch and deployed as a Cloudflare preview; worldsong.si changes only when it is merged.
- Phones (600 px and narrower), on the main page and Days: the lockup sits on the page's centre line with the tagline on one line under it, at 13 px as before (231 px wide; 354 px of room at 390 px, so no shrinking). The readout stays small at the top right: the key without "Key of" ("E♭ major"), Kp under it ("Kp 0.6", or "Moon 72%" until NOAA answers) and the Moon at 16 px. On Days it shows the key and Kp; the transport already has the clock. Screen readers hear the full readout at every width.
- The lockup on phones is `clamp(20px, 5.4vw, 26px)`: 21 px at 390 px (155 px wide), so even the longest key, "D♭ Phrygian", clears it by 10 px with the lockup exactly centred. The readout's column never shrinks below its text, so nothing can overlap: from 360 to 375 px a long key nudges the lockup up to 11 px left of centre, and at 320 px it sits 15 to 31 px left.
- Psalm 19:1 is now an epigraph just above "The planet is playing.": Instrument Serif italic in the muted grey, a couplet broken at the semicolon, the opening quote hung in the margin so the words line up with the invitation, and "— Psalm 19:1" on its own line in small spaced type. Like the invitation, it leaves when Listen is pressed; the header keeps the tagline.
- Desktop keeps the header at the top left. Centred, the wordmark and tagline sat on the globe's rim and the line of dawn, and the left edge lines up with the invitation. Privacy keeps its left-aligned header.
- Checked: no single-word last lines from 300 to 1440 px; the verse clears the header on phones held sideways; the CSP check is clean on all 13 pages; 51 tests pass.

**2026-12-02 · One centre line on phones; Psalm 19:1 under the tagline; a plain footnote.** Michael, word for word, asking "Thoughts on this?":
> Worldsong mobile layout fix, preview only, don't push to main:
> 1. Use one center axis. Center-align the verse, its "— Psalm 19:1" line, "The planet is playing.", the Tap to listen button and the footnote, all with text-align: center and the button centered.
> 2. Center the A mark and wordmark on the viewport, not in the leftover space. Take the key/moon/Kp readout out of the flex flow (position: absolute; top/right) so it can't shift the logo.
> 3. Put the verse directly under the tagline at the top, small muted italic, max-width ~30ch, centered. Remove it from the bottom block so it no longer collides with the moon icon.
> 4. Bottom block is only: "The planet is playing." / button / footnote.
> 5. Footnote copy: "Every layer is live. Headphones bring out the low notes." Never show "needs key" text to visitors; hide that layer silently if its key is missing.
> 6. Deploy a preview and send a side-by-side with the current live site at 390px wide. Rebase on main before any push.

Claude recommended 1, 4 and 6 as written, with these changes: for 2, keep the readout where it was (the lockup was already on the screen's centre line at 390 px; pinned with position: absolute, the readout's Kp line ran into the end of the tagline below 390 px, by 8 px at 360, and at 320 px the key hit the wordmark with every key); for 3, break the verse at the semicolon instead of at 30ch, and move it up on desktop too; for 5, a plain, honest line when a feed is really down, and a console note when the key is missing. Michael: "Yes".

Done, on the `centered-header` preview branch:
- Phones (600 px and narrower) use one centre line. The header stacks the lockup, the tagline and Psalm 19:1, a 15 px muted italic couplet broken at the semicolon with "— Psalm 19:1" under it. The invitation below is centred: "The planet is playing.", the button and the footnote. A soft scrim behind the header keeps the verse legible where a short screen (375 × 667, 390 × 664) brings the globe's rim up behind it. The readout keeps its place and size, and the lockup is exactly centred at 390 px with any key.
- Desktop: the verse sits under the tagline at the top left (16 px, the opening quote hung in the margin); the invitation stays left-aligned.
- Footnote: "Every layer is live. Headphones bring out the low notes." whenever that's true. Without the NASA key (previews have none), Asteroids leave the chips, the mixer and the footnote, and the browser console says why. A feed that is really down or behind is named in plain words, e.g. "The solar wind isn't reachable right now. Everything else is live." `src/feed-note.js` writes the line, and its tests check that no mode name such as "needs key" reaches visitors.
- Checked: no single-word last lines from 300 to 1440 px; the CSP check is clean on all 13 pages; 55 tests pass.

**2026-12-02 · Headline "A planet declaring His handiwork."; the tagline leaves the header.** Michael, word for word:
> Worldsong mobile, preview only:
> 1. Replace "The planet is playing." with "A planet declaring His handiwork." (sentence case, same font and size; allow 2 lines, balanced with text-wrap: balance).
> 2. Remove the small tagline "An instrument declaring His handiwork" under the wordmark so the phrase isn't repeated. Keep it in the page <title> and meta description.
> 3. Keep the Psalm 19:1 verse centered directly under the wordmark.
> 4. Deploy a preview and send a side-by-side at 390px. Rebase on main before any push.

Done, on the `centered-header` preview branch, on every screen size (the copy shouldn't differ by device):
- The headline is "A planet declaring His handiwork." in the same Instrument Serif and size, balanced: two lines on phones ("A planet declaring / His handiwork."), one line from 600 px up and on phones held sideways.
- The tagline is gone from the header. It stays in the meta description, og:title and og:description, and the page title, which was just "Worldsong", is now "Worldsong · An instrument declaring His handiwork". The share image is unchanged.
- Psalm 19:1 sits directly under the wordmark: centred on phones, at the top left on desktop.
- Checked: no single-word last lines from 300 to 1440 px; the CSP check is clean on all 13 pages; 55 tests pass.

**2026-12-02 · The Moon moves into a status line on phones; the readout centres on the wordmark.** Michael, word for word:
> Worldsong mobile, centered-header preview:
> 1. Keep the moon. Move the floating moon icon off the globe's lower right and into a centered status line just above "A planet declaring His handiwork.": [moon icon] Waning crescent · 34%  (small, muted, same live data as now).
> 2. Top-right readout keeps "E♭ major / Kp"; vertically align it with the wordmark.
> 3. Redeploy the preview and send a 390px screenshot. Rebase on main and wait for Michael's yes before pushing.

Done, on the `centered-header` preview branch (phones, 600 px and narrower; desktop keeps the Moon beside the globe):
- The Moon that floated beside the globe is hidden on phones. In its place, a centred status line just above the headline: the Moon's phase glyph, then "Waning crescent · 34%", in 13 px muted type. It uses the same data as the readout and updates with it.
- The readout keeps "E♭ major" over "Kp 1.2" and its small Moon. Its two lines sit closer and are optically centred on the wordmark, within a quarter of a pixel at 390 px; the Days page matches. Until NOAA answers it shows the key alone (it used to show "Moon 34%", which the status line now covers).
- Days keeps its Moon beside the globe.
- Nothing goes to main until Michael says yes.
- Checked: no single-word last lines from 300 to 1440 px; the CSP check is clean on all 13 pages; 55 tests pass.

**2026-12-02 · Phones: the readout becomes one line under the wordmark.** Michael, word for word:
> Worldsong mobile, centered-header preview:
> 1. Remove the top-right readout entirely.
> 2. Under the WORLDSONG wordmark, add one centered, small, muted line with the same live data: "Playing in E♭ major · Kp 0.0".
> 3. Verse stays below that line; moon line stays above the headline.
> 4. Redeploy the preview and send a 390px screenshot. Rebase on main and wait for Michael's yes before pushing.

Done, on the `centered-header` preview branch (phones, 600 px and narrower):
- The top-right readout is gone on phones. Under the wordmark, one centred 13 px muted line: "Playing in E♭ major · Kp 0.0", from the same data and updated with it ("Finding the key…" until the first answer; just the key until NOAA answers). The verse follows, and the Moon's line stays above the headline.
- With nothing beside it, the lockup is exactly centred at every phone width, 300 px included.
- Desktop keeps its readout; the Days page keeps its phone readout.
- Nothing goes to main until Michael says yes.
- Checked: no single-word last lines from 300 to 1440 px; the CSP check is clean on all 13 pages; 55 tests pass.

**2026-12-02 · Phones clear the Dynamic Island and the home indicator.** Michael, word for word:
> Worldsong mobile: clear the iPhone camera cutout.
> 1. Ensure the viewport meta includes viewport-fit=cover: <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
> 2. Top header container: padding-top: calc(env(safe-area-inset-top, 0px) + 16px);
> 3. Bottom block (footnote): padding-bottom: calc(env(safe-area-inset-bottom, 0px) + 16px);
> 4. If the globe is sized with 100vh, switch to 100dvh so it fits after the shift.
> 5. Test in Safari responsive mode as "iPhone 15 Pro" (or any Dynamic Island model) and confirm the mark + WORLDSONG sit fully below the cutout. Send a screenshot. Rebase on main and wait for Michael's yes before pushing.

Done, on the `centered-header` preview branch:
1. All three pages already had `viewport-fit=cover`.
2. The phone header on the main page and Days now starts 16 px below the safe area (it used to sit right at its edge).
3. On phones the invitation (headline, button, footnote) and the bar shown while playing keep 16 px above the home indicator. The phone bottom sheets (log and mixer) do the same, and no longer add the top inset, which left an empty band at their top.
4. The globe isn't sized with 100vh: it is a fixed layer filling the screen, which already follows the visible area, so nothing changed.
5. Safari can't be run from Claude's workspace, so the check used Chromium with iPhone safe areas emulated and the island drawn in its place. iPhone 15 Pro (safe area 59 px top, 34 px bottom): the logo starts at 81 px, 33 px below the island, and the footnote ends 16 px above the home indicator. iPhone 16 Pro (62 px): 36 px below the island. The final check is on an iPhone.
- Checked: no single-word last lines; the CSP check is clean on all 13 pages; 55 tests pass. Nothing goes to main until Michael says yes.

**2026-12-02 · The phone opening screen: wordmark, globe, verse, button.** Michael, word for word:
> Update the Worldsong (worldsong.si) mobile opening screen. Change only this screen. Keep the audio, the globe rendering, the data feeds and the desktop layout exactly as they are.
>
> BEFORE THE TAP, show only these, top to bottom:
> 1. The WORLDSONG wordmark (Marcellus small caps with the Dawn chorus A mark), unchanged.
> 2. The globe, using the space the removed text frees up.
> 3. The verse, in the current muted italic:
>    "The heavens declare the glory of God; and the firmament sheweth his handywork."
>    Under it, on its own line: "— Psalm 19:1" (no "KJV"; use a non-breaking space so "Psalm 19:1" never splits).
> 4. The "Tap to listen" button.
>
> REMOVE from the first screen:
> - The headline "A planet declaring His handiwork." (the verse replaces it).
> - "Playing in E♭ major", the moon line, and the long status note.
>
> AFTER THE TAP:
> - Fade in "Playing in E♭ major" and the moon line (live data).
> - Show an outage note only when a feed is actually unreachable: one short line naming just that feed, e.g. "Aurora feed is offline right now." Show nothing when every feed is live.
> - The headphones tip can show once after the tap as one short line.
>
> LAYOUT:
> - Top padding = env(safe-area-inset-top) + 8px. Undo the extra push-down from the last change.
> - Fits on one screen with no scrolling at 375×667 and 393×852 (iPhone 15 Pro), nothing under the camera cutout, no sideways scroll, no single word alone on the verse's last line.
>
> FINISH: deploy a preview only (not production), send me screenshots at 375×667 and 393×852 before and after the tap, rebase on main, and wait for my yes before pushing.

Done, on the `centered-header` preview branch (phones, 600 px and narrower; desktop, the audio, the globe and the feeds untouched):
- Before the tap: the lockup alone at the top, 8 px below the safe area; the globe as it was (same size and place); the verse centred above the button, in the muted italic, a couplet broken at the semicolon at 17 to 19 px, with "— Psalm 19:1" on its own line; the button. The headline stays only as the page's heading for screen readers. The footnote is hidden on phones unless something fails (the button already says "Loading…").
- After the tap, under the lockup: "Playing in E♭ major · Kp …" and the Moon's line fade in; an outage note appears only while a feed can't be reached ("Aurora feed is offline right now."; several feeds share one line; a feed that is only behind, or Asteroids without a key, isn't mentioned); the headphones tip shows once for about seven seconds. The verse and the button leave with the tap, as the headline did.
- The verse appears in two places in the page, the header for wide screens and above the button for phones; each screen shows one, so screen readers hear it once.
- Days keeps its previous header spacing.
- Checked at 375 × 667, 393 × 852 (with and without iPhone 15 Pro's safe area), 320 × 568, 568 × 320 and 1280 × 800: one screen, no scrolling either way, the lockup 19 px below the Dynamic Island, no single-word last lines from 300 to 1440 px; the CSP check is clean on all 13 pages; 56 tests pass.

**2026-12-02 · "Playing in E♭ major" without Kp; the centred header goes live.** Michael, word for word:
> On the centered-header branch, remove " · Kp x.x" from the after-tap line so it reads just "Playing in E♭ major". Change nothing else. Run the tests, redeploy the preview, and send me after-tap screenshots at 375×667 and 393×852. Then rebase on main and push to production (worldsong.si). Michael approved this at 3:24 PM ET on Dec 2. After it's live, send me the live URL and the commit SHA.

Done: the line under the wordmark after the tap reads "Playing in E♭ major" (the key and mode only). Nothing else changed. The `centered-header` branch, with every change since "Centred header on phones", was rebased onto main and pushed to production.
