# WORLDSONG — Cloudflare setup
Version 1.8 · 2026-12-02

Everything here is in the Cloudflare dashboard, on free plans. The code lives in a private GitHub repository.

## 1. Pages project
- [x] **Workers & Pages** → **Create application** → **Pages** → **Connect to Git**, letting Cloudflare see only this repository.

| Setting | Value |
|---|---|
| Project name | `worldsong` |
| Production branch | `main` |
| Framework preset | None |
| Build command | *(empty: the bundles are built with `npm run build` and committed)* |
| Build output directory | `public` |

The project's own address is `https://worldsong-3jc.pages.dev` (Cloudflare added `-3jc` because the plain name was taken). The relay is the Pages Function in `functions/api/[source].js`. `public/_headers` sets the security headers and the Content-Security-Policy; `public/_redirects` sends `/day/*` to `day.html`.

## 2. Variables and secrets
In the project: **Settings** → **Variables and Secrets**, with **Production** selected.

| Name | Type | What it is |
|---|---|---|
| `NASA_API_KEY` | Secret | Key for NASA's Near Earth Object Web Service. Typed in by Michael; never in code, the repo or chat. |

After changing either: **Deployments** → latest production deployment → **⋯** → **Retry deployment**. Without the NASA key everything else works; the Asteroids layer stays hidden and the browser console says why. Previews have no key, so they never show Asteroids.

The relay and the hourly recorder identify themselves to data providers as `Worldsong/1.4 (+https://worldsong.si; worldsong@worldsong.si)` (set in `src/history.js`; the address forwards to Michael).

## 3. Domain and one public address
- [x] `worldsong.si` is a **Custom domain** on the Pages project; Cloudflare runs its DNS and certificate.
- [x] **pages.dev redirect:** live, set up by Rhea. Every path on `worldsong-3jc.pages.dev` goes to the same path on `https://worldsong.si`, query included (checked: `/privacy?check=1` lands on `https://worldsong.si/privacy?check=1`).
- [x] **`/api/*` rate limit, HTTPS redirects, `/api` edge caching:** set by Rhea. The limit is 10 requests per 10 seconds per IP. One listening tab calls `/api/*` about 85 times an hour; when the page opens, its 5 calls go out about a second apart. Each Time Machine date adds 3, and a busy answer (429 or 424) is retried once.

## 4. Visitor counts
Web Analytics is on (project → **Metrics**). Counts: **Analytics** → **Web analytics** → `worldsong-3jc.pages.dev` (+ worldsong.si). No cookies.

## 5. Hourly recording
`.github/workflows/days.yml` runs `scripts/days.mjs` at 17 past every hour with the repo's built-in token: it saves the feeds into `data/days/` and composes each finished day into `public/archive/`. Snapshot commits start with `[CF-Pages-Skip]`, so Pages builds only when a new day lands.

## What it costs
$0.
- Relay: one open tab makes about 85 calls an hour. Workers Free allows 100,000 a day; the site's own files don't count.
- Pages: 500 builds a month on Free; the recorder triggers about one a day.
- GitHub Actions: about 750 of the 2,000 free Linux minutes a month for private repositories.
- NASA: at most one call an hour per Cloudflare location, cached. CelesTrak: at most one every two hours per location.

## Phone data
The Wikipedia layer streams about 150 MB an hour while you can hear it. On cellular, mute it in the **Mixer**; muting disconnects it.

## If something's off
| You see | Do this |
|---|---|
| The build fails | **Settings** → **Builds**: build command empty, output directory `public` |
| No Asteroids chip, and the browser console says the relay has no NASA key | Section 2, then redeploy |
| Space station: down | CelesTrak and "Where the ISS at?" both didn't answer; it retries on the next visit (CelesTrak at most every two hours) |
| Solar wind or Aurora: down | NOAA is briefly offline; the chip clears on its own |
| A page looks unstyled or a feed is blocked | The Content-Security-Policy in `public/_headers` may need the new source added |
