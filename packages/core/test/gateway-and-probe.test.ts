import { describe, expect, it } from 'vitest';
import { HEADER } from '../src/contract.js';
import {
  AUTHORIZATION,
  createHarness,
  ORIGIN_HTML,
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

  it('falls back to the origin when the gateway rejects the probe', async () => {
    const harness = createHarness(servingGateway());

    const response = await harness.serve(
      siteRequest('/_axgrade/probe/unknown'),
    );

    expect(harness.origin.requests).toHaveLength(1);
    expect(await response.text()).toBe(ORIGIN_HTML);
  });
});
