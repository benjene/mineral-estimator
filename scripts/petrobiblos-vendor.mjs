// Refreshes the vendored copy of petrobiblos from a sibling checkout.
//
//   npm run minerals:lib                     # ../petrobiblos HEAD
//   npm run minerals:lib -- origin/main      # any commit, branch or tag
//   npm run minerals:lib -- HEAD --from /path/to/petrobiblos
import { execFileSync, execSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const vendor = join(root, 'vendor');
mkdirSync(vendor, { recursive: true });
const args = process.argv.slice(2).filter((a) => a !== '--');
const fromAt = args.indexOf('--from');
const checkout = resolve(fromAt >= 0 ? args.splice(fromAt, 2)[1] : join(root, '..', 'petrobiblos'));
const ref = args[0] ?? 'HEAD';

if (!existsSync(join(checkout, '.git'))) {
  console.error(`No petrobiblos checkout at ${checkout}. Pass --from <dir>.`);
  process.exit(1);
}

const run = (cmd, argv, cwd) => execFileSync(cmd, argv, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
const commit = run('git', ['rev-parse', '--verify', `${ref}^{commit}`], checkout);
const noteFile = join(vendor, 'petrobiblos.json');
const before = existsSync(noteFile) ? JSON.parse(readFileSync(noteFile, 'utf8')) : null;

const work = mkdtempSync(join(tmpdir(), 'petrobiblos-'));
try {
  execSync(`git archive ${commit} | tar -x -C "${work}"`, { cwd: checkout, stdio: 'inherit' });
  if (existsSync(join(checkout, 'node_modules', '.bin', 'tsc'))) symlinkSync(join(checkout, 'node_modules'), join(work, 'node_modules'));
  else execSync('npm ci --ignore-scripts', { cwd: work, stdio: 'inherit' });
  execSync('npm run -s build', { cwd: work, stdio: 'inherit' });

  for (const f of readdirSync(vendor)) if (/^petrobiblos-.*\.tgz$/.test(f)) rmSync(join(vendor, f));
  const [packed] = JSON.parse(run('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', vendor], work));
  writeFileSync(noteFile, JSON.stringify({ version: packed.version, commit, file: packed.filename }, null, 2) + '\n');
  execSync(`npm install --save-exact ./vendor/${packed.filename}`, { cwd: root, stdio: 'inherit' });

  const was = before ? `${before.version} at ${before.commit.slice(0, 7)}` : 'nothing';
  console.log(`\npetrobiblos ${packed.version} at ${commit.slice(0, 7)} is installed (was ${was}).`);
  console.log('Now run: npm run typecheck && npm test');
} finally {
  rmSync(work, { recursive: true, force: true });
}
