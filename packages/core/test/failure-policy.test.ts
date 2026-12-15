import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { DEFAULTS } from '../src/defaults.js';
import { MANIFEST_PATH, REPRESENTATIONS_PATH } from './support/fake-gateway.js';
import {
  createHarness,
  expectOriginAnswer,
  manifestFixture,
  MARKDOWN,
  markdownRequest,
  SECOND_MS,
  servingGateway,
  settle,
  siteRequest,
  startRequest,
  UNKNOWN_MAJOR_MANIFEST,
  ORIGIN_HTML,
} from './support/fixtures.js';

describe('representation failures fall back to the origin', () => {
  it('falls back when the gateway is down', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    await harness.serve(siteRequest('/docs/a'));
    gateway.goDown();
    const request = startRequest();

    const response = await harness.serve(request);

    expect(harness.origin.requests).toContain(request);
    await expectOriginAnswer(response);
  });

  it('falls back when the gateway answers 5xx, and never answers 503 itself', async () => {
    const gateway = servingGateway();

    gateway.answerWithStatus(REPRESENTATIONS_PATH, 503);
    const harness = createHarness(gateway);

    const response = await harness.serve(startRequest());

    expect(response.status).toBe(200);
    await expectOriginAnswer(response);
  });

  it('falls back when the gateway answers 404', async () => {
    const gateway = servingGateway();

    gateway.answerWithStatus(REPRESENTATIONS_PATH, 404);
    const harness = createHarness(gateway);

    const response = await harness.serve(startRequest());

    expect(await response.text()).toBe(ORIGIN_HTML);
  });

  it('falls back when the representation exceeds its timeout', async () => {
    const gateway = servingGateway();

    // Order: only the representation timer elapses, at once, so the test never waits for real time.
    const timeouts = vi
      .spyOn(AbortSignal, 'timeout')
      .mockImplementation((ms) =>
        ms === DEFAULTS.representationTimeoutMs
          ? AbortSignal.abort()
          : new AbortController().signal,
      );

    onTestFinished(() => {
      timeouts.mockRestore();
    });

    gateway.answerSlowly(REPRESENTATIONS_PATH);
    const harness = createHarness(gateway);

    const response = await harness.serve(startRequest());

    expect(timeouts).toHaveBeenCalledWith(DEFAULTS.representationTimeoutMs);
    expect(await response.text()).toBe(ORIGIN_HTML);
  });

  it.each([
    {
      get: () => Promise.reject(new Error('cache down')),
      put: () => Promise.resolve(),
    },
    {
      get: () => Promise.resolve(undefined),
      put: () => Promise.reject(new Error('cache full')),
    },
  ])('serves the downloaded markdown when the cache fails', async (cache) => {
    const harness = createHarness(servingGateway(), { cache });

    const response = await harness.serve(startRequest());

    expect(await response.text()).toBe(MARKDOWN);
    await expect(settle(harness)).resolves.toBeUndefined();
  });
});

describe('manifest failures pass everything through', () => {
  it('passes through when the gateway is down', async () => {
    const gateway = servingGateway();

    gateway.goDown();
    const harness = createHarness(gateway);

    const response = await harness.serve(startRequest());

    await expectOriginAnswer(response);
    expect(gateway.calledPaths()).toEqual([MANIFEST_PATH]);
  });

  it('passes through when the manifest call answers 5xx', async () => {
    const gateway = servingGateway();

    gateway.answerWithStatus(MANIFEST_PATH, 500);
    const harness = createHarness(gateway);

    const response = await harness.serve(startRequest());

    expect(await response.text()).toBe(ORIGIN_HTML);
  });

  it('passes through when the manifest is not JSON', async () => {
    const gateway = servingGateway();

    gateway.answerGarbage(MANIFEST_PATH, '{not json');
    const harness = createHarness(gateway);

    const response = await harness.serve(startRequest());

    expect(await response.text()).toBe(ORIGIN_HTML);
  });

  it('passes through when the manifest has an unknown contract major', async () => {
    const gateway = servingGateway();

    gateway.serveManifest(UNKNOWN_MAJOR_MANIFEST);

    const harness = createHarness(gateway);

    const response = await harness.serve(startRequest());

    await expectOriginAnswer(response);
    expect(gateway.calledPaths()).toEqual([MANIFEST_PATH]);
  });

  it('does not ask for the manifest again while the retry delay runs', async () => {
    const gateway = servingGateway();

    gateway.answerWithStatus(MANIFEST_PATH, 500);
    const harness = createHarness(gateway);

    await harness.serve(markdownRequest('/docs/a'));

    await harness.serve(markdownRequest('/docs/b'));

    expect(gateway.calledPaths()).toEqual([MANIFEST_PATH]);
  });
});

describe('revoked credential', () => {
  it('passes everything through after a 401 until a manifest refresh succeeds', async () => {
    const manifest = manifestFixture();
    const gateway = servingGateway(manifest);
    const harness = createHarness(gateway);

    await harness.serve(markdownRequest('/docs/a'));
    gateway.answerWithStatus(REPRESENTATIONS_PATH, 401);
    await harness.serve(markdownRequest('/docs/b'));
    gateway.serveRepresentation(MARKDOWN, manifest);

    const whileRevoked = await harness.serve(siteRequest('/docs/a'));

    await settle(harness);

    const afterRefresh = await harness.serve(markdownRequest('/docs/b'));

    expect(whileRevoked.headers.get('link')).toBeNull();
    expect(await afterRefresh.text()).toBe(MARKDOWN);
  });

  it('stays revoked while the manifest refresh also answers 401', async () => {
    const gateway = servingGateway();

    gateway.answerWithStatus(MANIFEST_PATH, 401);
    const harness = createHarness(gateway);

    await harness.serve(markdownRequest('/docs/a'));
    harness.clock.advance(60 * SECOND_MS);

    const response = await harness.serve(markdownRequest('/docs/a'));

    await settle(harness);

    await expectOriginAnswer(response);
    expect(gateway.calledPaths()).toEqual([MANIFEST_PATH, MANIFEST_PATH]);
  });
});
