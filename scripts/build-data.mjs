// Builds the compact datasets WORLDSONG ships with.
// cities.json  — ~10,000 most populous places (GeoNames via all-the-cities, CC BY 4.0)
// coast.json   — coastlines (Natural Earth 1:110m via world-atlas, public domain)
// quakes.json  — USGS "all earthquakes, past day" snapshot, captured 2026-12-01 ~03:59Z
// iss.json     — ISS orbital elements from CelesTrak (OMM JSON + TLE)
import fs from 'node:fs';
import { createRequire } from 'node:module';
import * as topojson from 'topojson-client';
const require = createRequire(import.meta.url);

fs.mkdirSync('public/data', { recursive: true });

// ---------- cities ----------
const all = require('all-the-cities');
const skip = new Set(['PPLX', 'PPLH', 'PPLQ', 'PPLW', 'PPLCH', 'STLMT']);
const top = all.filter(c => !skip.has(c.featureCode) && c.population > 0)
  .sort((a, b) => b.population - a.population || a.cityId - b.cityId)
  .slice(0, 10000);
const cities = {
  source: 'GeoNames (geonames.org) via all-the-cities — CC BY 4.0',
  fields: ['geonameId', 'name', 'country', 'lat', 'lon', 'population'],
  rows: top.map(c => [c.cityId, c.name, c.country,
    +c.loc.coordinates[1].toFixed(3), +c.loc.coordinates[0].toFixed(3), c.population]),
};
fs.writeFileSync('public/data/cities.json', JSON.stringify(cities));

// ---------- coastlines ----------
const land = JSON.parse(fs.readFileSync('node_modules/world-atlas/land-110m.json', 'utf8'));
const mesh = topojson.mesh(land, land.objects.land);
const lines = mesh.coordinates.map(line => line.flatMap(([lon, lat]) => [+lon.toFixed(2), +lat.toFixed(2)]));
fs.writeFileSync('public/data/coast.json', JSON.stringify({
  source: 'Natural Earth 1:110m land via world-atlas — public domain', lines }));

// ---------- quakes ----------
const raw = fs.readFileSync('data-src/quakes_all_day.txt', 'utf8').trim().split('\n');
const quakes = raw.map(l => {
  const p = l.split('|');
  return [p[0], +p[1], +p[2], p[3], +p[4], +p[5], +p[6], p.slice(7).join('|')];
}).sort((a, b) => a[1] - b[1]);
fs.writeFileSync('public/data/quakes.json', JSON.stringify({
  source: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson',
  generated: 1796095909000,
  fields: ['id', 'time', 'mag', 'magType', 'lon', 'lat', 'depthKm', 'place'],
  rows: quakes,
}));

// ---------- ISS ----------
const iss = JSON.parse(fs.readFileSync('data-src/iss.json', 'utf8'));
const tleOk = line => {
  let s = 0;
  for (const ch of line.slice(0, 68)) s += ch === '-' ? 1 : (/\d/.test(ch) ? +ch : 0);
  return s % 10 === +line[68];
};
if (!iss.tle.every(tleOk)) throw new Error('TLE checksum failed');
fs.writeFileSync('public/data/iss.json', JSON.stringify(iss));

const size = f => (fs.statSync('public/data/' + f).size / 1024).toFixed(1) + ' KB';
console.log('cities', cities.rows.length, size('cities.json'), '| min pop', top.at(-1).population);
console.log('coast lines', lines.length, 'points', lines.reduce((a, l) => a + l.length / 2, 0), size('coast.json'));
console.log('quakes', quakes.length, size('quakes.json'), new Date(quakes[0][1]).toISOString(), '→', new Date(quakes.at(-1)[1]).toISOString());
console.log('iss TLE checksums OK', size('iss.json'));
