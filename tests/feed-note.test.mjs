import test from 'node:test';
import assert from 'node:assert/strict';
import { feedNote } from '../src/feed-note.js';

const live = { quakes: 'live', sun: 'live', aurora: 'live', rocks: 'live' };
const note = over => feedNote({ ...live, ...over }).replace(/ /g, ' ');
const TAIL = 'Headphones bring out the low notes.';

test('every layer live, or Asteroids left out for want of a key: the plain line', () => {
  assert.equal(note({}), `Every layer is live. ${TAIL}`);
  assert.equal(note({ rocks: 'off' }), `Every layer is live. ${TAIL}`);
});

test('a feed that is down or behind is named in plain words', () => {
  assert.equal(note({ sun: 'down' }), `The solar wind isn’t reachable right now. Everything else is live. ${TAIL}`);
  assert.equal(note({ rocks: 'down' }), `The asteroids aren’t reachable right now. Everything else is live. ${TAIL}`);
  assert.equal(note({ sun: 'down', aurora: 'down' }), `The solar wind and the aurora aren’t reachable right now. Everything else is live. ${TAIL}`);
  assert.equal(note({ aurora: 'stale' }), `The aurora isn’t updating right now. Everything else is live. ${TAIL}`);
  assert.equal(note({ quakes: 'delayed' }), `Earthquakes replay USGS’s past day, one day late. Everything else is live. ${TAIL}`);
  assert.equal(note({ quakes: 'ended', sun: 'stale', rocks: 'off' }), `The earthquake feed isn’t reachable right now. The solar wind isn’t updating right now. Everything else is live. ${TAIL}`);
});

test('nothing while a first call is out; the offline viewer keeps its own line', () => {
  assert.equal(feedNote({ ...live, aurora: 'loading' }), null);
  assert.match(note({ quakes: 'delayed', sun: 'down' }), /^This viewer can’t reach live feeds/);
});

test('visitors never see a mode name like "needs key", "down" or "stale"', () => {
  const modes = ['live', 'stale', 'down', 'off', 'delayed', 'ended'];
  for (const q of modes) for (const s of modes) for (const r of modes) {
    const t = note({ quakes: q, sun: s, rocks: r });
    assert.doesNotMatch(t, /needs key|\bkey\b|: (down|stale|off)\b/);
  }
});
