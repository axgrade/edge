import { describe, expect, it } from 'vitest';
import { MANIFEST_PATH, REPRESENTATION_PATH } from './support/fake-gateway.js';
import {
  createHarness,
  manifestFixture,
  MARKDOWN,
  markdownRequest,
  ORIGIN_HTML,
  SECOND_MS,
  servingGateway,
  settle,
  siteRequest,
} from './support/fixtures.js';

describe('representation failures fall back to the origin', () => {
  it('falls back when the gateway is down', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    await harness.handler.handle(siteRequest('/docs/a'), harness.context);
    gateway.goDown();
    const request = markdownRequest('/docs/start');

    const response = await harness.handler.handle(request, harness.context);

    expect(harness.origin.requests).toContain(request);
    expect(await response.text()).toBe(ORIGIN_HTML);
  });

  it('falls back when the gateway answers 5xx, and never answers 503 itself', async () => {
    const gateway = servingGateway();

    gateway.answerWithStatus(REPRESENTATION_PATH, 503);
    const harness = createHarness(gateway);

    const response = await harness.handler.handle(
      markdownRequest('/docs/start'),
      harness.context,
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe(ORIGIN_HTML);
  });

  it('falls back when the gateway answers 404', async () => {
    const gateway = servingGateway();

    gateway.answerWithStatus(REPRESENTATION_PATH, 404);
    const harness = createHarness(gateway);

    const response = await harness.handler.handle(
      markdownRequest('/docs/start'),
      harness.context,
    );

    expect(await response.text()).toBe(ORIGIN_HTML);
  });

  it('falls back when the representation exceeds its timeout', async () => {
    const gateway = servingGateway();

    gateway.answerSlowly(REPRESENTATION_PATH);
    const harness = createHarness(gateway);

    const response = await harness.handler.handle(
      markdownRequest('/docs/start'),
      harness.context,
    );

    expect(await response.text()).toBe(ORIGIN_HTML);
  });

  it('passes through and never throws when a port throws', async () => {
    const harness = createHarness(servingGateway(), {
      cache: {
        get: () => Promise.reject(new Error('cache down')),
        put: () => Promise.resolve(),
      },
    });

    const response = await harness.handler.handle(
      markdownRequest('/docs/start'),
      harness.context,
    );

    expect(await response.text()).toBe(ORIGIN_HTML);
  });
});

describe('manifest failures pass everything through', () => {
  it('passes through when the gateway is down', async () => {
    const gateway = servingGateway();

    gateway.goDown();
    const harness = createHarness(gateway);

    const response = await harness.handler.handle(
      markdownRequest('/docs/start'),
      harness.context,
    );

    expect(await response.text()).toBe(ORIGIN_HTML);
    expect(gateway.calledPaths()).toEqual([MANIFEST_PATH]);
  });

  it('passes through when the manifest call answers 5xx', async () => {
    const gateway = servingGateway();

    gateway.answerWithStatus(MANIFEST_PATH, 500);
    const harness = createHarness(gateway);

    const response = await harness.handler.handle(
      markdownRequest('/docs/start'),
      harness.context,
    );

    expect(await response.text()).toBe(ORIGIN_HTML);
  });

  it('passes through when the manifest is not JSON', async () => {
    const gateway = servingGateway();

    gateway.answerGarbage(MANIFEST_PATH, '{not json');
    const harness = createHarness(gateway);

    const response = await harness.handler.handle(
      markdownRequest('/docs/start'),
      harness.context,
    );

    expect(await response.text()).toBe(ORIGIN_HTML);
  });

  it('passes through when the manifest has an unknown contract major', async () => {
    const gateway = servingGateway();

    gateway.serveManifest(
      manifestFixture({ contractVersion: 'edge-manifest/2' }),
    );

    const harness = createHarness(gateway);

    const response = await harness.handler.handle(
      markdownRequest('/docs/start'),
      harness.context,
    );

    expect(await response.text()).toBe(ORIGIN_HTML);
    expect(gateway.calledPaths()).toEqual([MANIFEST_PATH]);
  });

  it('does not ask for the manifest again while the retry delay runs', async () => {
    const gateway = servingGateway();

    gateway.answerWithStatus(MANIFEST_PATH, 500);
    const harness = createHarness(gateway);

    await harness.handler.handle(markdownRequest('/docs/a'), harness.context);

    await harness.handler.handle(markdownRequest('/docs/b'), harness.context);

    expect(gateway.calledPaths()).toEqual([MANIFEST_PATH]);
  });
});

describe('revoked credential', () => {
  it('passes everything through after a 401 until a manifest refresh succeeds', async () => {
    const manifest = manifestFixture();
    const gateway = servingGateway(manifest);
    const harness = createHarness(gateway);

    await harness.handler.handle(markdownRequest('/docs/a'), harness.context);
    gateway.answerWithStatus(REPRESENTATION_PATH, 401);
    await harness.handler.handle(markdownRequest('/docs/b'), harness.context);
    gateway.serveRepresentation(MARKDOWN, manifest);

    const whileRevoked = await harness.handler.handle(
      siteRequest('/docs/a'),
      harness.context,
    );

    await settle(harness);
    const afterRefresh = await harness.handler.handle(
      markdownRequest('/docs/b'),
      harness.context,
    );

    expect(whileRevoked.headers.get('link')).toBeNull();
    expect(await afterRefresh.text()).toBe(MARKDOWN);
  });

  it('stays revoked while the manifest refresh also answers 401', async () => {
    const gateway = servingGateway();

    gateway.answerWithStatus(MANIFEST_PATH, 401);
    const harness = createHarness(gateway);

    await harness.handler.handle(markdownRequest('/docs/a'), harness.context);
    harness.clock.advance(60 * SECOND_MS);

    const response = await harness.handler.handle(
      markdownRequest('/docs/a'),
      harness.context,
    );

    await settle(harness);

    expect(await response.text()).toBe(ORIGIN_HTML);
    expect(gateway.calledPaths()).toEqual([MANIFEST_PATH, MANIFEST_PATH]);
  });
});
