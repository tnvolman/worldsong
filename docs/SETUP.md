# WORLDSONG — Cloudflare setup
Version 1.4 · 2026-12-02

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
| `CONTACT` | Text, optional | An email address or URL added to the relay's User-Agent, so data providers can reach the project. |

After changing either: **Deployments** → latest production deployment → **⋯** → **Retry deployment**. Without the NASA key everything else works, and the Asteroids chip says "needs key".

The hourly recorder can carry the same contact: in GitHub, **Settings** → **Secrets and variables** → **Actions** → **Variables** → `WORLDSONG_CONTACT`.

## 3. Domain and one public address
- [x] `worldsong.si` is a **Custom domain** on the Pages project; Cloudflare runs its DNS and certificate.
- [ ] A **Bulk Redirect** (account level: **Bulk redirects** → a list with source `worldsong-3jc.pages.dev`, target `https://worldsong.si`, 301, subpath matching, path suffix and query string kept, subdomains not included, then a rule that enables the list) sends every path on the pages.dev address to worldsong.si. Preview links (`<id>.worldsong-3jc.pages.dev`) aren't redirected.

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
| Asteroids: needs key | Section 2, then redeploy |
| Space station: down | CelesTrak and "Where the ISS at?" both didn't answer; it retries on the next visit (CelesTrak at most every two hours) |
| Solar wind or Aurora: down | NOAA is briefly offline; the chip clears on its own |
| A page looks unstyled or a feed is blocked | The Content-Security-Policy in `public/_headers` may need the new source added |
