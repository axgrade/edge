// Builds the Worker bundle shipped on the GitHub release: dist/bundle/axgrade-worker.js and its SHA-256.
// Reproducible: no minification, no source map, no timestamps; the same commit gives the same bytes.
// The build id in X-AxGrade-Edge is the SHA-256 of the bundle with the build id still zeroed, so an
// auditor can recompute it: replace the id by 64 zeros and hash.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { rolldown } from 'rolldown';
import { sha256, stampBuild } from '../../../tools/build/stamp.mjs';

const OUTPUT = 'dist/bundle';
const FILE = 'axgrade-worker.js';

const manifest = JSON.parse(readFileSync('package.json', 'utf8'));

const bundle = await rolldown({
  input: 'src/index.ts',
  platform: 'neutral',
  resolve: { conditionNames: ['@axgrade/source', 'import', 'default'] },
});

const {
  output: [chunk],
} = await bundle.generate({ format: 'esm' });

await bundle.close();

const [[, code]] = stampBuild([[FILE, chunk.code]], manifest);

mkdirSync(OUTPUT, { recursive: true });
writeFileSync(`${OUTPUT}/${FILE}`, code);
writeFileSync(`${OUTPUT}/${FILE}.sha256`, `${sha256(code)}  ${FILE}\n`);
process.stdout.write(`${OUTPUT}/${FILE}: ${sha256(code)}\n`);
