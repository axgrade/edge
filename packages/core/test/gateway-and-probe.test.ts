import { describe, expect, it } from 'vitest';
import {
  createHarness,
  markdownRequest,
  ORIGIN_HTML,
  servingGateway,
  siteRequest,
} from './support/fixtures.js';

describe('gateway calls', () => {
  it('identify the build and carry the installation credential', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    await harness.handler.handle(
      markdownRequest('/docs/start'),
      harness.context,
    );

    const editions = gateway
      .receivedRequests()
      .map((request) => request.headers.get('x-axgrade-edge'));
    const credentials = gateway
      .receivedRequests()
      .map((request) => request.headers.get('authorization'));

    expect(editions).toEqual(['test/1.2.3+abc123', 'test/1.2.3+abc123']);
    expect(credentials).toEqual(['Bearer cred_secret', 'Bearer cred_secret']);
  });
});

describe('installation probe', () => {
  it('forwards /_axgrade/probe/<nonce> to the gateway with the credential and host', async () => {
    const gateway = servingGateway();

    gateway.serveProbe('nonce_123', 'ok');
    const harness = createHarness(gateway);

    const response = await harness.handler.handle(
      siteRequest('/_axgrade/probe/nonce_123'),
      harness.context,
    );

    const [probe] = gateway.receivedRequests();

    expect(await response.text()).toBe('ok');
    expect(probe?.headers.get('authorization')).toBe('Bearer cred_secret');

    expect(probe?.url).toBe(
      'https://gateway.test/v1/edge/probe/nonce_123?host=shop.example',
    );

    expect(harness.origin.requests).toHaveLength(0);
  });

  it('falls back to the origin when the gateway rejects the probe', async () => {
    const harness = createHarness(servingGateway());

    const response = await harness.handler.handle(
      siteRequest('/_axgrade/probe/unknown'),
      harness.context,
    );

    expect(harness.origin.requests).toHaveLength(1);
    expect(await response.text()).toBe(ORIGIN_HTML);
  });
});
