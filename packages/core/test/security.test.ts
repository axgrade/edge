import { describe, expect, it } from 'vitest';
import {
  type GatewayAnswer,
  MANIFEST_PATH,
  REPRESENTATION_PATH,
} from './support/fake-gateway.js';
import {
  createHarness,
  manifestFixture,
  markdownRequest,
  ORIGIN_HTML,
  SECOND_MS,
  servingGateway,
  settle,
  siteRequest,
} from './support/fixtures.js';

function foreignRepresentation(
  installation: string,
  generation: string,
): GatewayAnswer {
  return () =>
    Promise.resolve(
      new Response('# foreign', {
        headers: {
          'x-axgrade-installation': installation,
          'x-axgrade-generation': generation,
        },
      }),
    );
}

describe('security', () => {
  it('forwards no visitor cookie, Authorization, IP or User-Agent to the gateway', async () => {
    const gateway = servingGateway();

    gateway.serveProbe('abc', 'ok');
    const harness = createHarness(gateway);

    await harness.handler.handle(
      markdownRequest('/docs/start', {
        headers: {
          cookie: 'session=visitor',
          authorization: 'Basic dmlzaXRvcg==',
          'user-agent': 'GPTBot/1.0',
          'x-forwarded-for': '203.0.113.7',
        },
      }),
      harness.context,
    );

    await harness.handler.handle(
      siteRequest('/_axgrade/probe/abc', {
        headers: { cookie: 'session=visitor' },
      }),
      harness.context,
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

    expect(headerNames).toEqual(new Set(['authorization', 'x-axgrade-edge']));
    expect(credentials).toEqual(new Set(['Bearer cred_secret']));
  });

  it('matches approved prefixes on whole path segments only', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    const response = await harness.handler.handle(
      markdownRequest('/docs-private/secret'),
      harness.context,
    );

    expect(await response.text()).toBe(ORIGIN_HTML);
    expect(gateway.calledPaths()).toEqual([MANIFEST_PATH]);
  });

  it('neither serves nor caches a representation of another tenant', async () => {
    const gateway = servingGateway();

    gateway.answerWith(
      REPRESENTATION_PATH,
      foreignRepresentation('inst_2', 'gen_1'),
    );

    const harness = createHarness(gateway);

    await harness.handler.handle(
      markdownRequest('/docs/start'),
      harness.context,
    );

    const response = await harness.handler.handle(
      markdownRequest('/docs/start'),
      harness.context,
    );

    expect(await response.text()).toBe(ORIGIN_HTML);

    expect(gateway.calledPaths()).toEqual([
      MANIFEST_PATH,
      REPRESENTATION_PATH,
      REPRESENTATION_PATH,
    ]);
  });

  it('neither serves nor caches a representation of another generation', async () => {
    const gateway = servingGateway();

    gateway.answerWith(
      REPRESENTATION_PATH,
      foreignRepresentation('inst_1', 'gen_0'),
    );

    const harness = createHarness(gateway);

    const response = await harness.handler.handle(
      markdownRequest('/docs/start'),
      harness.context,
    );

    expect(await response.text()).toBe(ORIGIN_HTML);
  });

  it('does not reuse a cached representation after the generation changes', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    await harness.handler.handle(
      markdownRequest('/docs/start'),
      harness.context,
    );

    const nextGeneration = manifestFixture({ generationId: 'gen_2' });

    gateway.serveManifest(nextGeneration);
    gateway.serveRepresentation('# new generation', nextGeneration);
    harness.clock.advance(301 * SECOND_MS);
    await harness.handler.handle(siteRequest('/docs/a'), harness.context);
    await settle(harness);

    const response = await harness.handler.handle(
      markdownRequest('/docs/start'),
      harness.context,
    );

    expect(await response.text()).toBe('# new generation');
    expect(response.headers.get('x-axgrade-generation')).toBe('gen_2');
  });
});
