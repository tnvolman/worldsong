// Fails when the committed build output differs from a fresh build.
// Restores the files that were in the working tree before the check.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['public/app.js', 'public/day.js', 'public/index.html', 'public/day.html', 'public/licenses.txt'];
const abs = f => path.join(root, f);

const committed = new Map(FILES.map(f => {
  try {
    return [f, execFileSync('git', ['show', 'HEAD:' + f], { cwd: root, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })];
  } catch {
    return [f, null];
  }
}));
const previous = new Map(FILES.map(f => [f, fs.existsSync(abs(f)) ? fs.readFileSync(abs(f)) : null]));

try {
  const build = spawnSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit' });
  if (build.status !== 0) {
    console.error('Build check failed: npm run build did not succeed.');
    process.exitCode = 1;
  } else {
    const changed = FILES.filter(f => {
      const old = committed.get(f);
      return !old || !fs.existsSync(abs(f)) || !old.equals(fs.readFileSync(abs(f)));
    });
    if (changed.length) {
      console.error('Committed files differ from a fresh build:');
      for (const f of changed) console.error('  ' + f);
      console.error('Run npm run build and commit the resulting files.');
      process.exitCode = 1;
    } else {
      console.log('Committed bundles, pages and licenses match a fresh build.');
    }
  }
} finally {
  for (const [f, content] of previous) {
    if (content) fs.writeFileSync(abs(f), content);
    else fs.rmSync(abs(f), { force: true });
  }
}
