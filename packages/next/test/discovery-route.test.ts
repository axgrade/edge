import { describe, expect, it } from 'vitest';
import { axgradeDiscoveryRoute } from '../src/index.js';
import { SITE } from './support/fixtures.js';

describe('discovery route handler', () => {
  it('answers 404 without an edge key, like a missing route', async () => {
    const route = axgradeDiscoveryRoute({});

    const response = await route(new Request(`${SITE}/llms.txt`));

    expect(response.status).toBe(404);
  });
});
