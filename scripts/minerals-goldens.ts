// Records the golden hashes for the current generator version (note 01, section 3.8).
//
//   npm run minerals:goldens [-- --rewrite]
//
// Writes src/goldens/v<version>.json from the installed petrobiblos (the generator;
// `npm run minerals:lib` installs a newer one). An existing file is only replaced with
// --rewrite, which is right only while that version has not been merged to main.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GEN_VERSION, goldenHashes, type GoldenFile } from 'petrobiblos';

const dir = fileURLToPath(new URL('../src/goldens/', import.meta.url));
const path = `${dir}v${GEN_VERSION}.json`;
const rewrite = process.argv.includes('--rewrite');

if (existsSync(path) && !rewrite) {
  console.error(
    `${path} already exists.\n\n` +
      `A recorded file is the proof that IDs of version ${GEN_VERSION} still open the same rock. If generator\n` +
      `output changed, bump GEN_VERSION in petrobiblos (src/version.ts) and run this again: it then\n` +
      `writes a new file. Rewrite this one (--rewrite) only if version ${GEN_VERSION} has not been merged to main.`,
  );
  process.exit(1);
}

const file: GoldenFile = { version: GEN_VERSION, samples: goldenHashes() };
mkdirSync(dir, { recursive: true });
writeFileSync(path, JSON.stringify(file, null, 1) + '\n');
console.log(`${rewrite ? 'Rewrote' : 'Wrote'} ${path} (${file.samples.length} samples, generator v${GEN_VERSION}).`);
