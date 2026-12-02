// What the start screen says about the live feeds, in plain words for visitors. A layer that can't run
// on this deployment at all (Asteroids without the NASA key, mode 'off') is simply left out; a feed
// that is down or behind is named, so the line never claims more than is true.
const FEEDS = [
  // [key in modes, name in a sentence, plural]
  ['quakes', 'the earthquake feed', false],
  ['sun', 'the solar wind', false],
  ['aurora', 'the aurora', false],
  ['rocks', 'the asteroids', true],
];
const TAIL = 'Headphones bring out the low notes.';
const VIEWER = 'This viewer can’t reach live feeds, so earthquakes replay USGS’s past 24 hours, one day late, and the space-weather, Wikipedia and asteroid layers are off. Dawn, the space station and the Moon are live.';

const join = names => names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
const cap = s => s[0].toUpperCase() + s.slice(1);
function clause(feeds, one, many) {
  if (!feeds.length) return null;
  const plural = feeds.length > 1 || feeds[0][2];
  return `${cap(join(feeds.map(f => f[1])))} ${plural ? many : one}`;
}

// modes: { quakes, sun, aurora, rocks }. Returns null while a first call is still out.
export function feedNote(modes) {
  if (Object.values(modes).includes('loading')) return null;
  if (modes.quakes === 'delayed' && modes.sun === 'down') return VIEWER;
  const feeds = FEEDS.filter(([k]) => modes[k] !== 'off');
  const parts = [
    modes.quakes === 'delayed' ? 'Earthquakes replay USGS’s past day, one day late.' : null,
    clause(feeds.filter(([k]) => modes[k] === 'down' || modes[k] === 'ended'), 'isn’t reachable right now.', 'aren’t reachable right now.'),
    clause(feeds.filter(([k]) => modes[k] === 'stale'), 'isn’t updating right now.', 'aren’t updating right now.'),
  ].filter(Boolean);
  return parts.length ? `${parts.join(' ')} Everything else is live. ${TAIL}` : `Every layer is live. ${TAIL}`;
}

// Phones, once listening: one short line naming only a feed that can't be reached at all, or nothing
// when every feed answers. A feed that is merely behind ('stale') still plays its last reading, and
// Asteroids without the NASA key ('off') are simply hidden, so neither is mentioned.
const OUTAGE = [
  // [key in modes, name in a sentence, offline when]
  ['quakes', 'earthquake', m => m === 'down' || m === 'delayed' || m === 'ended'],
  ['sun', 'solar wind', m => m === 'down'],
  ['aurora', 'aurora', m => m === 'down'],
  ['iss', 'space station', m => m === 'down'],
  ['wiki', 'Wikipedia', m => m === 'down'],
  ['rocks', 'asteroid', m => m === 'down'],
];
export function outageNote(modes) {
  const names = OUTAGE.filter(([k, , off]) => modes[k] != null && off(modes[k])).map(([, name]) => name);
  if (!names.length) return null;
  return cap(`${join(names)} ${names.length > 1 ? 'feeds are' : 'feed is'} offline right\u00a0now.`);
}
