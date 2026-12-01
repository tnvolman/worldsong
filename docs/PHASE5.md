# WORLDSONG — Phase 5: Listening Stone and Earth Radio
Version 1.0 · 2026-12-01

Phase 5 has three parts. **Hear the Earth ring** is built into the site and needs nothing from you. The other two need a computer that stays on, so they are ready to run but not switched on.

## Hear the Earth ring (built in)
After an earthquake of M6.5 or more, Worldsong asks EarthScope for the nearest broadband seismometer (networks IU, II, CU, IC, within 20°), downloads up to an hour of ground motion, and plays it 1000× faster under the gong: an hour becomes about 3.6 seconds. Live, it waits until at least 8 minutes of recording exist and tries again 10 minutes later if needed. Day of Earth replays do the same for that day's big quakes. Try /day/2011-03-11.

## Listening Stone (kiosk mode)
Open the site with `?kiosk` for the globe with no controls, or `?kiosk=audio` for sound only (best on a Raspberry Pi). It starts by itself in browsers that allow sound without a tap (kiosk browsers do), keeps the screen awake, and otherwise starts on the first tap.

Raspberry Pi (Raspberry Pi OS with desktop), in the Pi's Terminal, one line at a time:
```
sudo apt install -y chromium-browser unclutter
```
```
mkdir -p ~/.config/autostart
```
```
nano ~/.config/autostart/worldsong.desktop
```
Paste this into the file, then save (Ctrl+O, Enter, Ctrl+X):
```
[Desktop Entry]
Type=Application
Name=Worldsong
Exec=chromium-browser --kiosk --noerrdialogs --autoplay-policy=no-user-gesture-required https://worldsong.si/?kiosk=audio
```
Restart the Pi. The first time, sign in with your email code.

- [ ] **Decide:** the sign-in lasts 24 hours, so a Pi on a shelf would ask again every day. Either make worldsong.si public when it's finished, or raise the session length of the `worldsong.si` Access application (up to a month). This is your call; I haven't changed it.

## Earth Radio (24/7 stream)
`scripts/earth-radio.mjs` plays the sound-only page in a headless browser and streams it with ffmpeg: to your own Icecast server, to YouTube Live (with a dark still picture), or to a file for testing. A 25-second test recording here measured −23.7 dB average and −11.7 dB peak.

It needs an always-on computer (your Mac mini would do). In Terminal, in the `worldsong` folder, one line at a time:
```
brew install ffmpeg
```
```
npm install
```
```
npx playwright install chromium
```
Test recording (30 seconds, saved next to the project):
```
STREAM_URL=$PWD/earth-radio-test.mp3 RADIO_SECONDS=30 PAGE_URL=https://worldsong.si/?kiosk=audio node scripts/earth-radio.mjs
```
- [ ] **Decide before going on air:** public (a YouTube Live stream key) or private (Icecast on the Mac mini, reached through a Cloudflare Tunnel behind Access). A YouTube stream makes the music public even while the site is locked.
- [ ] **Behind Access:** the headless browser can't type an email code. Create an Access **service token** and add a Service Auth policy to the worldsong.si application, then set `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET` in the environment. Keep those, and the YouTube key, out of the repo and out of chat.
