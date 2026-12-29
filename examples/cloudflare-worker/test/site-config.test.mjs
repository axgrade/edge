import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { it } from 'node:test';

it('leaves the site identity and routes to the connected Cloudflare project', () => {
  const config = readFileSync(
    new URL('../site/wrangler.toml', import.meta.url),
    'utf8',
  );

  assert.doesNotMatch(config, /^\s*(?:name|routes?|workers_dev)\s*=/m);
  assert.doesNotMatch(config, /^\s*\[\[routes\]\]/m);
});
