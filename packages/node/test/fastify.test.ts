import { afterEach, describe, expect, it, vi } from 'vitest';
import { describeNodeHost } from './support/describe-node-host.js';
import { describeNodeSecurity } from './support/describe-node-security.js';
import { ACCEPT, PATH } from './support/fixtures.js';
import { startFastify } from './support/framework-hosts.js';
import { HostHarness } from './support/host-harness.js';

describe('Fastify plugin', () => {
  describeNodeHost(startFastify);
  describeNodeSecurity(startFastify);

  describe('reply ownership', () => {
    const harness = new HostHarness(startFastify);

    afterEach(async () => {
      vi.unstubAllGlobals();
      await harness.close();
    });

    it('answers markdown without Fastify reporting a reply sent twice', async () => {
      const logs: string[] = [];

      vi.stubGlobal('fetch', harness.gateway.fetch);
      await harness.begin({ logs });

      const response = await harness.visit(PATH.guide, {
        accept: ACCEPT.markdown,
      });

      await response.text();

      expect(response.status).toBe(200);
      expect(logs.filter((line) => line.includes('FST_ERR_REP'))).toEqual([]);
    });
  });
});
