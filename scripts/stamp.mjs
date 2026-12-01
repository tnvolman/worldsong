// Version the bundle URLs in the pages, so a deploy reaches browsers at once.
// (On worldsong.si, Cloudflare tells browsers to keep .js files for 4 hours;
// the pages themselves are always rechecked, so a new ?v= fetches the new bundle.)
import fs from 'node:fs';
import crypto from 'node:crypto';

const PAGES = [['public/index.html', 'app.js'], ['public/day.html', 'day.js']];
for (const [page, bundle] of PAGES) {
  const hash = crypto.createHash('sha256').update(fs.readFileSync(`public/${bundle}`)).digest('hex').slice(0, 10);
  const html = fs.readFileSync(page, 'utf8');
  const re = new RegExp(`(<script src="/?${bundle.replace('.', '\\.')})(\\?v=[0-9a-f]+)?(">)`);
  if (!re.test(html)) throw new Error(`${page}: no <script src="${bundle}">`);
  const out = html.replace(re, `$1?v=${hash}$3`);
  if (out !== html) fs.writeFileSync(page, out);
  console.log(`${page}: ${bundle}?v=${hash}`);
}
