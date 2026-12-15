import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { stampBuild } from './stamp.mjs';

const dist = 'dist';
const manifest = JSON.parse(readFileSync('package.json', 'utf8'));

const paths = readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name.endsWith('.js'))
  .map((entry) => relative(dist, join(entry.parentPath, entry.name)))
  .map((path) => path.split(sep).join('/'))
  .filter((path) => !path.startsWith('bundle/'))
  .sort();

const files = paths.map((path) => [
  path,
  readFileSync(join(dist, path), 'utf8'),
]);

for (const [path, code] of stampBuild(files, manifest)) {
  writeFileSync(join(dist, path), code);
}
