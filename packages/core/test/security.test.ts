import { describe, expect, it } from 'vitest';
import { HEADER } from '../src/contract.js';
import { MANIFEST_PATH, REPRESENTATION_PATH } from './support/fake-gateway.js';
import {
  AUTHORIZATION,
  createHarness,
  manifestFixture,
  markdownRequest,
  ORIGIN_HTML,
  SECOND_MS,
  servingGateway,
  settle,
  siteRequest,
  startRequest,
} from './support/fixtures.js';

describe('security', () => {
  it('forwards no visitor cookie, Authorization, IP or User-Agent to the gateway', async () => {
    const gateway = servingGateway();

    gateway.serveProbe('abc', 'ok');
    const harness = createHarness(gateway);

    await harness.serve(
      startRequest({
        headers: {
          cookie: 'session=visitor',
          authorization: 'Basic dmlzaXRvcg==',
          'user-agent': 'GPTBot/1.0',
          'x-forwarded-for': '203.0.113.7',
        },
      }),
    );

    await harness.serve(
      siteRequest('/_axgrade/probe/abc', {
        headers: { cookie: 'session=visitor' },
      }),
    );

    const headerNames = new Set(
      gateway
        .receivedRequests()
        .flatMap((request) => [...request.headers.keys()]),
    );

    const credentials = new Set(
      gateway
        .receivedRequests()
        .map((request) => request.headers.get('authorization')),
    );

    expect(headerNames).toEqual(new Set([HEADER.authorization, HEADER.edge]));
    expect(credentials).toEqual(new Set([AUTHORIZATION]));
  });

  it('matches approved prefixes on whole path segments only', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    const response = await harness.serve(
      markdownRequest('/docs-private/secret'),
    );

    expect(await response.text()).toBe(ORIGIN_HTML);
    expect(gateway.calledPaths()).toEqual([MANIFEST_PATH]);
  });

  it('neither serves nor caches a representation of another tenant', async () => {
    const gateway = servingGateway();

    gateway.serveRepresentation('# foreign', {
      installationId: 'inst_2',
      generationId: 'gen_1',
    });

    const harness = createHarness(gateway);

    await harness.serve(startRequest());

    const response = await harness.serve(startRequest());

    expect(await response.text()).toBe(ORIGIN_HTML);

    expect(gateway.calledPaths()).toEqual([
      MANIFEST_PATH,
      REPRESENTATION_PATH,
      REPRESENTATION_PATH,
    ]);
  });

  it('neither serves nor caches a representation of another generation', async () => {
    const gateway = servingGateway();

    gateway.serveRepresentation('# foreign', {
      installationId: 'inst_1',
      generationId: 'gen_0',
    });

    const harness = createHarness(gateway);

    const response = await harness.serve(startRequest());

    expect(await response.text()).toBe(ORIGIN_HTML);
  });

  it('does not reuse a cached representation after the generation changes', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    await harness.serve(startRequest());

    const nextGeneration = manifestFixture({ generationId: 'gen_2' });

    gateway.serveManifest(nextGeneration);
    gateway.serveRepresentation('# new generation', nextGeneration);
    harness.clock.advance(301 * SECOND_MS);
    await harness.serve(siteRequest('/docs/a'));
    await settle(harness);

    const response = await harness.serve(startRequest());

    expect(await response.text()).toBe('# new generation');
    expect(response.headers.get(HEADER.generation)).toBe('gen_2');
  });
});
