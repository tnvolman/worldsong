# WORLDSONG — Cloudflare setup
Version 1.3 · 2026-12-01

Everything here happens in the Cloudflare dashboard, signed in as you, on free plans. The code is already in `tnvolman/worldsong` (private). About 15 minutes.

**Status 2026-12-01:** steps 1–4 are done. The site is `https://worldsong-3jc.pages.dev`, locked to tnvolman@usa.com. worldsong.si is connected and locked the same way (see the last section).

## 1. Create the Pages project from the private repo
- [ ] Go to dash.cloudflare.com → **Workers & Pages** → **Create application**.
- [ ] Choose **Pages** → **Connect to Git**. (Not "Import a repository" under Workers: that makes a Worker, and the relay here is a Pages Function.)
- [ ] Connect GitHub. When GitHub asks which repositories Cloudflare may see, pick **Only select repositories** → `tnvolman/worldsong`. The repo stays private.
- [ ] Select `worldsong` → **Begin setup**, and fill in:

| Setting | Value |
|---|---|
| Project name | `worldsong` |
| Production branch | `main` |
| Framework preset | None |
| Build command | *(leave empty)* |
| Build output directory | `public` |

- [ ] **Save and Deploy**. Your address is `https://worldsong-3jc.pages.dev` (Cloudflare added `-3jc` because the plain name was taken).

## 2. Lock it to you with Cloudflare Access (free)
By default Access only covers preview links, so these steps extend it to the main address.
- [ ] In the project: **Settings** → **General** → **Enable access policy**. If Cloudflare asks you to set up Zero Trust first, pick any team name and the **Free** plan ($0 for up to 50 users). It may ask for a payment method; nothing is charged on Free.
- [ ] Select **Manage** on the new Access policy. In **Access** → **Applications**, select the worldsong application → **Configure**.
- [ ] Under **Public hostname**, delete the `*` from the **Subdomain** field so it reads `worldsong-3jc.pages.dev`, then **Save**. If the name clashes, rename the application (for example `worldsong production`).
- [ ] Back in the project: **Settings** → **General** → **Enable access policy** again. This re-protects the preview links.
- [ ] In **Access** → **Applications** you should now see two: `worldsong-3jc.pages.dev` and `*.worldsong-3jc.pages.dev`.

The default rule lets in only members of your Cloudflare account (you), signing in with a one-time code sent to your email.

## 3. Add your NASA key as a secret
You type the key into Cloudflare yourself. It never goes in code, in the repo, or in chat.
- [ ] No key yet? Get a free one at api.nasa.gov (it arrives by email).
- [ ] In the project: **Settings** → **Variables and Secrets** → **Add**, with **Production** selected.
- [ ] Type **Secret**, variable name exactly:
```
NASA_API_KEY
```
- [ ] Paste your key as the value → **Save**.
- [ ] Redeploy so the relay sees it: **Deployments** → latest production deployment → **⋯** → **Retry deployment**.

Without the key everything else works, and the Asteroids chip says "needs key".

## 4. Check it
- [ ] Open the address in a private window. You should get Cloudflare's sign-in page, not Worldsong. Enter your email, then the code.
- [ ] Worldsong loads. Under **Listen** it should say "Every layer is live." If a layer isn't, the line names it.
- [ ] Optional: after signing in, open `https://worldsong-3jc.pages.dev/api/kp`. A short JSON answer means the relay works. In a fresh private window the same address shows the sign-in page, so the relay is locked too.

## What it costs
$0.
- Relay: one open tab makes about 85 calls an hour (about 2,000 a day). Workers Free allows 100,000 a day; the site's own files don't count.
- Access: the Free plan covers up to 50 users. You're one.
- NASA: at most one call an hour per Cloudflare location, cached.

## Phone data
The Wikipedia layer streams about 150 MB an hour while you can hear it. On cellular, mute it in the **Mixer**; muting disconnects it.

## If something's off
| You see | Do this |
|---|---|
| The build fails | **Settings** → **Builds**: build command empty, output directory `public` |
| The site opens without a sign-in page | Redo step 2; the `*` must be gone from the hostname |
| Asteroids: needs key | Step 3, then redeploy |
| Solar wind or Aurora: down | NOAA is briefly offline; the chip clears on its own |

## worldsong.si (done 2026-12-01)
- [x] Register `worldsong.si` at any .si registrar. Not free (roughly $12–25 a year). Use your details exactly as on your ID; the .si registry checks them.
- [x] In Cloudflare: **Add a domain** → `worldsong.si` → **Free** plan. At your registrar, replace the nameservers with the two Cloudflare shows you.
- [x] In the Pages project: **Custom domains** → **Set up a custom domain** → `worldsong.si`. Cloudflare adds the DNS record and certificate.
- [x] Access: worldsong.si has its own Access application (`worldsong.si`, allowing only tnvolman@usa.com), added before the domain was attached.
- [ ] To make it public: remove the `worldsong.si` Access application, and keep worldsong-3jc.pages.dev locked or send it to worldsong.si so there is one public address.

