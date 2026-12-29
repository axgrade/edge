import { describe, expect, it } from 'vitest';
import { VERCEL_FUNCTIONS, VERCEL_HOST } from '../src/contract.js';
import { SetupRuntime } from '../src/index.js';
import {
  afterApplying,
  contentIn,
  planOf,
  vercelSite,
} from './support/repositories.js';

describe('a static site or SPA on Vercel', () => {
  it('gets the middleware file and both packages', () => {
    const plan = planOf(vercelSite());

    expect(plan.runtime).toBe(SetupRuntime.Vercel);

    expect(contentIn(plan, 'middleware.ts')).toContain(
      'export default createVercelMiddleware(process.env);',
    );

    expect(contentIn(plan, 'package.json')).toBe(`{
  "type": "module",
  "devDependencies": {
    "vite": "^8.0.0"
  },
  "dependencies": {
    "${VERCEL_HOST.name}": "${VERCEL_HOST.range}",
    "${VERCEL_FUNCTIONS.name}": "${VERCEL_FUNCTIONS.range}"
  }
}
`);
  });

  it('does not change once installed', () => {
    const site = vercelSite();

    const again = planOf(afterApplying(site, planOf(site)));

    expect(again.files).toEqual([]);
  });
});
