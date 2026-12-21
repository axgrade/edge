#!/usr/bin/env node
// Human step: copy the backend's published manifest schema and re-pin it.
// Usage: pnpm contract:pull <path-or-url-to-edge-manifest-1.schema.json>
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const [source] = process.argv.slice(2);

if (!source) {
  process.stderr.write('usage: pnpm contract:pull <path-or-url>\n');
  process.exit(1);
}

async function download(url) {
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`${url} answered ${String(response.status)}`);
  }

  return Buffer.from(await response.arrayBuffer());
}

const schema = /^https:\/\//.test(source)
  ? await download(source)
  : readFileSync(resolve(source));

// Order: only a JSON document is written and pinned; a parse error stops here.
JSON.parse(schema.toString('utf8'));
const pinPath = join(root, 'contracts/edge-manifest.pin.json');
const pin = JSON.parse(readFileSync(pinPath, 'utf8'));
const sha256 = createHash('sha256').update(schema).digest('hex');

writeFileSync(join(root, pin.schema), schema);
writeFileSync(pinPath, `${JSON.stringify({ ...pin, sha256 }, null, 2)}\n`);
process.stdout.write(`pinned ${pin.schema} at ${sha256}\n`);
