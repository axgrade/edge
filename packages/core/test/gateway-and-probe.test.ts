import { describe, expect, it } from 'vitest';
import { HEADER } from '../src/contract.js';
import { MANIFEST_PATH } from './support/fake-gateway.js';
import {
  AUTHORIZATION,
  createHarness,
  expectOriginAnswer,
  manifestFixture,
  MARKDOWN,
  SECOND_MS,
  servingGateway,
  siteRequest,
  startRequest,
} from './support/fixtures.js';

describe('gateway calls', () => {
  it('identify the build and carry the installation credential', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    await harness.serve(startRequest());

    const editions = gateway
      .receivedRequests()
      .map((request) => request.headers.get(HEADER.edge));

    const credentials = gateway
      .receivedRequests()
      .map((request) => request.headers.get('authorization'));

    expect(editions).toEqual(['test/1.2.3+abc123', 'test/1.2.3+abc123']);
    expect(credentials).toEqual([AUTHORIZATION, AUTHORIZATION]);
  });
});

describe('installation probe', () => {
  it('forwards /_axgrade/probe/<nonce> to the gateway with the credential and host', async () => {
    const gateway = servingGateway();

    gateway.serveProbe('nonce_123', 'ok');
    const harness = createHarness(gateway);

    const response = await harness.serve(
      siteRequest('/_axgrade/probe/nonce_123'),
    );

    const [probe] = gateway.receivedRequests();

    expect(await response.text()).toBe('ok');
    expect(probe?.headers.get('authorization')).toBe(AUTHORIZATION);

    expect(probe?.url).toBe(
      'https://gateway.test/v1/edge/probe/nonce_123?host=shop.example',
    );

    expect(harness.origin.requests).toHaveLength(0);
  });

  it('does not mark the key revoked when the probe route answers 401', async () => {
    const gateway = servingGateway();

    gateway.answerWithStatus('/v1/edge/probe/forged', 401);
    const harness = createHarness(gateway);

    await harness.serve(siteRequest('/_axgrade/probe/forged'));
    const response = await harness.serve(startRequest());

    expect(await response.text()).toBe(MARKDOWN);
  });

  it('falls back to the origin when the gateway rejects the probe', async () => {
    const harness = createHarness(servingGateway());

    const response = await harness.serve(
      siteRequest('/_axgrade/probe/unknown'),
    );

    expect(harness.origin.requests).toHaveLength(1);
    await expectOriginAnswer(response);
  });
});

describe('manifest revalidation', () => {
  it('sends the last ETag and keeps the manifest on 304, resetting its age', async () => {
    const gateway = servingGateway();
    const manifest = manifestFixture();
    const harness = createHarness(gateway);

    gateway.answerWith(MANIFEST_PATH, () =>
      Promise.resolve(
        Response.json(manifest, { headers: { etag: '"r1.g1"' } }),
      ),
    );

    await harness.serve(startRequest());

    gateway.answerWith(MANIFEST_PATH, () =>
      Promise.resolve(new Response(null, { status: 304 })),
    );

    harness.clock.advance(
      manifest.ttlSeconds * SECOND_MS + manifest.staleWindowSeconds * SECOND_MS,
    );

    await harness.serve(startRequest());
    harness.clock.advance((manifest.ttlSeconds - 1) * SECOND_MS);
    const response = await harness.serve(startRequest());

    const revalidation = gateway
      .receivedRequests()
      .filter((request) => new URL(request.url).pathname === MANIFEST_PATH)
      .map((request) => request.headers.get('if-none-match'));

    expect(revalidation).toEqual([null, '"r1.g1"']);
    expect(await response.text()).toBe(MARKDOWN);
  });
});
