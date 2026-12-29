// Writes public/licenses.txt: data credits, plus the license of every package that ends up
// in the two bundles (found with esbuild's metafile, so tree-shaken packages are left out).
// Runs as the last step of `npm run build`.
import fs from 'node:fs';
import path from 'node:path';
import * as esbuild from 'esbuild';

const VERSION = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;

const DATA = `DATA AND SERVICES

Each source's own terms apply. Worldsong turns the data into sound and pictures, credits it here,
and doesn't sell it. Privacy: https://worldsong.si/privacy

Earthquakes: USGS Earthquake Hazards Program, live feeds and the ComCat catalogue. USGS-authored
  data are in the U.S. public domain.
Seismograms ("the Earth ringing"): EarthScope Consortium FDSN web services. Data were accessed from
  the NSF National Geophysical Facility data archive operated by EarthScope Consortium, NSF award 2435260,
  under EarthScope's terms of service (credit to EarthScope and its sponsors, and respectful use of its
  services). Networks:
  IU  Albuquerque Seismological Laboratory/USGS (1988), Global Seismograph Network (GSN - IRIS/USGS), doi:10.7914/SN/IU
  II  Scripps Institution of Oceanography (1986), IRIS/IDA Seismic Network, doi:10.7914/SN/II
  CU  Albuquerque Seismological Laboratory/USGS (2006), Caribbean USGS Network, doi:10.7914/SN/CU
  IC  Albuquerque Seismological Laboratory/USGS (1992), New China Digital Seismograph Network, doi:10.7914/SN/IC
Solar wind, planetary K index and OVATION aurora: NOAA Space Weather Prediction Center. U.S. Government
  data, public domain.
Historical Kp index: GFZ German Research Centre for Geosciences. Matzka, J., Bronkalla, O., Tornow, K., Elger, K. and
  Stolle, C. (2021): Geomagnetic Kp index. V. 1.0. GFZ Data Services. doi:10.5880/Kp.0001. Licensed CC BY 4.0
  (https://creativecommons.org/licenses/by/4.0/). Changes: values are turned into musical settings.
Historical solar wind: NASA/GSFC Space Physics Data Facility, OMNI hourly data (OMNI2_H0_MRG1HR) through CDAWeb,
  open NASA data used under SPDF's data use policy. As SPDF asks: "We acknowledge use of NASA/GSFC's Space
  Physics Data Facility's OMNIWeb (or CDAWeb or ftp) service, and OMNI data." King, J.H. and Papitashvili, N.E.
  (2005), J. Geophys. Res., 110, A02104.
Asteroid close approaches: NASA/JPL Solar System Dynamics (SBDB Close-Approach Data API), and NASA's Near Earth
  Object Web Service through api.nasa.gov with this site's own API key, within its rate limits. NASA and JPL
  data, credited here; their names don't imply endorsement.
Space station orbital elements: CelesTrak (https://celestrak.org/). CelesTrak's usage policy:
  https://celestrak.org/usage-policy.php. This site's server asks at most once every two hours per location
  and stops at any error answer (keeping it for two hours). Visitors' browsers never call CelesTrak, and the
  elements aren't republished: archived days keep only the computed path.
Space station fallback: "Where the ISS at?" (https://wheretheiss.at/). When the relay can't answer, your
  browser asks its API once for the station's orbit (its rate limit is about one request a second).
Wikipedia edits: Wikimedia EventStreams (Wikimedia Foundation), used under the Wikimedia Terms of Use and its
  API usage guidelines. Only edit metadata is used: no article text, and no titles on screen.
Places and populations: GeoNames (https://www.geonames.org/), CC BY 4.0. Changes: reduced to the 10,000 most populous places.
Coastlines: Natural Earth (public domain).
Fonts: Instrument Sans and Instrument Serif, SIL Open Font License 1.1, served by Google Fonts.
Wordmark: lettered from Marcellus SC by Brian J. Bonislawsky (Astigmatic), SIL Open Font License 1.1, as outlines
  in the logo; the font itself isn't served.

SUPPORT

Tips: Ko-fi (https://ko-fi.com/worldsong). Tips are optional; Worldsong is free for everyone.
`;

const LICENSE_FILES = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'LICENCE', 'LICENCE.md', 'license', 'license.md', 'License.md', 'LICENSE-MIT'];

// Some packages (astronomy-engine) keep the license only in the comment at the top of their code.
function headerLicense(dir, pkg) {
  const main = path.join(dir, pkg.main || 'index.js');
  if (!fs.existsSync(main)) return '';
  const m = /\/\*[\s\S]*?\*\//.exec(fs.readFileSync(main, 'utf8').slice(0, 20000));
  if (!m || !/license/i.test(m[0])) return '';
  return m[0].replace(/^\/\*+|\*+\/$/g, '').split('\n').map(l => l.replace(/^\s*\*? ?/, '').trimEnd()).join('\n').trim();
}

const used = new Map(); // name -> directory
for (const entry of ['src/main.js', 'src/day.js']) {
  const r = await esbuild.build({ entryPoints: [entry], bundle: true, minify: true, format: 'iife', target: 'es2020', write: false, outfile: 'out.js', metafile: true, logLevel: 'silent' });
  for (const out of Object.values(r.metafile.outputs)) {
    for (const [input, info] of Object.entries(out.inputs)) {
      if (!info.bytesInOutput) continue;
      const m = /^(.*node_modules\/((?:@[^/]+\/)?[^/]+))\//.exec(input.replace(/\\/g, '/'));
      if (m) used.set(m[2], m[1]);
    }
  }
}

const parts = [];
for (const [name, dir] of [...used].sort((a, b) => a[0].localeCompare(b[0]))) {
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  const lic = typeof pkg.license === 'string' ? pkg.license : (pkg.license && pkg.license.type) || 'see text';
  const file = LICENSE_FILES.map(f => path.join(dir, f)).find(f => fs.existsSync(f));
  const body = file ? fs.readFileSync(file, 'utf8').trim() : headerLicense(dir, pkg);
  if (!body) throw new Error(`${name}: no license text found`);
  parts.push(`==== ${name} ${pkg.version} (${lic}) ====\n\n${body}\n`);
}

const text = `WORLDSONG - CREDITS AND LICENSES
Version ${VERSION} · generated with each build

Worldsong © 2026 Michael McClanahan (@tnvolman). Source code is under the MIT License; artwork, sound design, the Worldsong name and logo, and original story text are all rights reserved. See LICENSE and ASSETS-LICENSE.

${DATA}
SOFTWARE

The site's code bundles these open-source packages (${used.size}). Their licenses follow.

${parts.join('\n')}`;
fs.writeFileSync('public/licenses.txt', text.replace(/\r\n?/g, '\n'));
console.log(`public/licenses.txt: ${used.size} packages (${[...used.keys()].join(', ')})`);
