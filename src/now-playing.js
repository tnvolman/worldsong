// The lock-screen and notification player (Media Session API): the Worldsong mark as artwork and
// a title that says what is playing. Without it, phones show the bare domain over a blank square.
// public/artwork-512.png comes from scripts/icons.mjs.

export const ARTWORK = [{ src: '/artwork-512.png', sizes: '512x512', type: 'image/png' }];

// "Worldsong · Key of E♭ major" (modes: major, Dorian, Phrygian).
export const keyTitle = key => `Worldsong · Key of ${key.name} ${key.modeName}`;

// Sets the player's title and artwork; does nothing where the browser has no Media Session.
export function setNowPlaying(title, { nav = globalThis.navigator, Meta = globalThis.MediaMetadata } = {}) {
  if (!nav || !nav.mediaSession || typeof Meta !== 'function') return false;
  try {
    nav.mediaSession.metadata = new Meta({ title, artwork: ARTWORK });
    return true;
  } catch (e) {
    return false;
  }
}
