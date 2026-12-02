import test from 'node:test';
import assert from 'node:assert/strict';
import { keyTitle, setNowPlaying, ARTWORK } from '../src/now-playing.js';
import { keyFromMoonPhase } from '../src/composer.js';

test('the lock-screen title names the key and its mode', () => {
  assert.equal(keyTitle({ name: 'E♭', modeName: 'major' }), 'Worldsong · Key of E♭ major');
  const k = keyFromMoonPhase(200, 'storm');
  assert.equal(keyTitle(k), `Worldsong · Key of ${k.name} Phrygian`);
});

test('the player gets the title and the 512 px artwork; no Media Session, no change', () => {
  class Meta { constructor(o) { Object.assign(this, o); } }
  const nav = { mediaSession: {} };
  assert.equal(setNowPlaying('Worldsong · Key of C major', { nav, Meta }), true);
  assert.equal(nav.mediaSession.metadata.title, 'Worldsong · Key of C major');
  assert.deepEqual(nav.mediaSession.metadata.artwork, [{ src: '/artwork-512.png', sizes: '512x512', type: 'image/png' }]);
  assert.equal(ARTWORK[0].sizes, '512x512');
  assert.equal(setNowPlaying('x', { nav: {}, Meta }), false);
  assert.equal(setNowPlaying('x', { nav, Meta: undefined }), false);
});
