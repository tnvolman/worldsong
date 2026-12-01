// Sun and Moon positions (astronomy-engine) + the sunrise geometry WORLDSONG needs.
import {
  MakeTime, GeoVector, GeoMoon, Body, Rotation_EQJ_EQD, RotateVector,
  EquatorFromVector, SiderealTime, MoonPhase, Illumination,
} from 'astronomy-engine';

export const D2R = Math.PI / 180;
export const R2D = 180 / Math.PI;
const KM_PER_AU = 149597870.7;
const wrap180 = x => ((((x + 180) % 360) + 360) % 360) - 180;

// Earth-fixed unit vector, same convention as three-globe: +Y north, lon 0 at +Z, lon 90E at +X.
export function toXYZ(lat, lon, r = 1) {
  const phi = (90 - lat) * D2R, th = (90 - lon) * D2R;
  return [r * Math.sin(phi) * Math.cos(th), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(th)];
}

function subPoint(vecEqj, time) {
  const eqd = EquatorFromVector(RotateVector(Rotation_EQJ_EQD(time), vecEqj));
  const gast = SiderealTime(time);
  return { lat: eqd.dec, lon: wrap180((eqd.ra - gast) * 15), dist: eqd.dist };
}

// Point on Earth where the Sun is directly overhead.
export function subsolar(ms) {
  const time = MakeTime(new Date(ms));
  const p = subPoint(GeoVector(Body.Sun, time, true), time);
  return { lat: p.lat, lon: p.lon };
}

export function moonState(ms) {
  const time = MakeTime(new Date(ms));
  const p = subPoint(GeoMoon(time), time);
  const phase = MoonPhase(time);
  const illum = Illumination(Body.Moon, time).phase_fraction;
  return { lat: p.lat, lon: p.lon, distKm: p.dist * KM_PER_AU, phase, illum };
}

// sin(solar altitude) for a place, given the subsolar point.
export function sinSunAlt(sinLat, cosLat, lonRad, sun) {
  const sd = Math.sin(sun.lat * D2R), cd = Math.cos(sun.lat * D2R);
  return sinLat * sd + cosLat * cd * Math.cos(lonRad - sun.lon * D2R);
}

// Sunrise = upper limb clears the horizon with refraction: altitude −0.833°.
export const SUNRISE_SIN = Math.sin(-0.833 * D2R);
