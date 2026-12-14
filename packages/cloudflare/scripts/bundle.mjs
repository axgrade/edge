// Builds the Worker bundle shipped on the GitHub release: dist/bundle/axgrade-worker.js and its SHA-256.
// Reproducible: no minification, no source map, no timestamps; the same commit gives the same bytes.
// The build id in X-AxGrade-Edge is the SHA-256 of the bundle with the build id still zeroed, so an
// auditor can recompute it: replace the id by 64 zeros and hash.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { rolldown } from 'rolldown';

const VERSION_PLACEHOLDER = '"0.0.0-source"';
const BUILD_PLACEHOLDER = `"${'0'.repeat(64)}"`;
const OUTPUT = 'dist/bundle';
const FILE = 'axgrade-worker.js';

const sha256 = (text) => createHash('sha256').update(text).digest('hex');

const stampOnce = (code, placeholder, value) => {
  if (code.split(placeholder).length !== 2) {
    throw new Error(`expected exactly one ${placeholder} in the bundle`);
  }

  return code.replace(placeholder, JSON.stringify(value));
};

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));

const bundle = await rolldown({
  input: 'src/index.ts',
  platform: 'neutral',
  resolve: { conditionNames: ['@axgrade/source', 'import', 'default'] },
});

const {
  output: [chunk],
} = await bundle.generate({ format: 'esm' });

await bundle.close();

const versioned = stampOnce(chunk.code, VERSION_PLACEHOLDER, version);
const code = stampOnce(versioned, BUILD_PLACEHOLDER, sha256(versioned));

mkdirSync(OUTPUT, { recursive: true });
writeFileSync(`${OUTPUT}/${FILE}`, code);
writeFileSync(`${OUTPUT}/${FILE}.sha256`, `${sha256(code)}  ${FILE}\n`);
process.stdout.write(`${OUTPUT}/${FILE}: ${sha256(code)}\n`);
