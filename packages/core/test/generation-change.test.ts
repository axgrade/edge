import { afterEach, describe, expect, it, vi } from 'vitest';
import { HEADER } from '../src/contract.js';
import { type EdgeManifest } from '../src/index.js';
import {
  type FakeGateway,
  MANIFEST_PATH,
  REPRESENTATIONS_PATH,
} from './support/fake-gateway.js';
import {
  createHarness,
  expectOriginAnswer,
  type Harness,
  manifestFixture,
  markdownRequest,
  ORIGIN_HTML,
  SECOND_MS,
  servingGateway,
  siteRequest,
} from './support/fixtures.js';

const NEW_MARKDOWN = '# New generation\n';

interface LoadedSite {
  gateway: FakeGateway;
  harness: Harness;
}

async function loadedSite(): Promise<LoadedSite> {
  const gateway = servingGateway();
  const harness = createHarness(gateway);

  await harness.serve(siteRequest('/docs/a'));

  return { gateway, harness };
}

function activate(
  gateway: FakeGateway,
  changes: Partial<EdgeManifest> = {},
): void {
  const next = manifestFixture({ generationId: 'gen_2', ...changes });

  gateway.serveManifest(next);
  gateway.serveRepresentation(NEW_MARKDOWN, next);
}

function answerAnotherGeneration(gateway: FakeGateway): void {
  gateway.serveRepresentation(NEW_MARKDOWN, {
    installationId: 'inst_1',
    generationId: 'gen_2',
  });
}

describe('new generation at the gateway while the manifest is fresh', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('answers the same request from the refreshed manifest', async () => {
    const { gateway, harness } = await loadedSite();

    activate(gateway);

    const response = await harness.serve(markdownRequest('/docs/a'));

    expect(await response.text()).toBe(NEW_MARKDOWN);
    expect(response.headers.get(HEADER.generation)).toBe('gen_2');
    expect(harness.origin.requests).toHaveLength(1);

    expect(gateway.calledPaths()).toEqual([
      MANIFEST_PATH,
      REPRESENTATIONS_PATH,
      MANIFEST_PATH,
      REPRESENTATIONS_PATH,
    ]);
  });

  it('shares one refresh between concurrent requests', async () => {
    const { gateway, harness } = await loadedSite();

    activate(gateway);

    const responses = await Promise.all(
      ['/docs/a', '/docs/b', '/docs/c'].map((path) =>
        harness.serve(markdownRequest(path)),
      ),
    );

    const bodies = await Promise.all(
      responses.map((response) => response.text()),
    );

    expect(bodies).toEqual([NEW_MARKDOWN, NEW_MARKDOWN, NEW_MARKDOWN]);
    expect(gateway.callsTo(MANIFEST_PATH)).toBe(2);
  });

  it('refreshes at most once per manifestRetryMs while the generation still differs', async () => {
    const { gateway, harness } = await loadedSite();

    answerAnotherGeneration(gateway);

    const first = await harness.serve(markdownRequest('/docs/a'));

    await harness.serve(markdownRequest('/docs/b'));
    const callsWithinDelay = gateway.callsTo(MANIFEST_PATH);

    harness.clock.advance(31 * SECOND_MS);
    await harness.serve(markdownRequest('/docs/c'));

    await expectOriginAnswer(first);
    expect(callsWithinDelay).toBe(2);
    expect(gateway.callsTo(MANIFEST_PATH)).toBe(3);
  });

  it('retries the representation once at most when it changes generation again', async () => {
    const { gateway, harness } = await loadedSite();

    gateway.serveManifest(manifestFixture({ generationId: 'gen_2' }));

    gateway.serveRepresentation(NEW_MARKDOWN, {
      installationId: 'inst_1',
      generationId: 'gen_3',
    });

    const response = await harness.serve(markdownRequest('/docs/a'));

    await expectOriginAnswer(response);
    expect(gateway.callsTo(MANIFEST_PATH)).toBe(2);
    expect(gateway.callsTo(REPRESENTATIONS_PATH)).toBe(2);
  });

  it('passes through when the refresh fails, and does not ask again at once', async () => {
    const { gateway, harness } = await loadedSite();

    answerAnotherGeneration(gateway);
    gateway.answerWithStatus(MANIFEST_PATH, 503);

    const first = await harness.serve(markdownRequest('/docs/a'));
    const second = await harness.serve(markdownRequest('/docs/b'));

    await expectOriginAnswer(first);
    await expectOriginAnswer(second);
    expect(gateway.callsTo(MANIFEST_PATH)).toBe(2);
  });

  it('stops waiting for a slow refresh after discoveryTimeoutMs', async () => {
    const { gateway, harness } = await loadedSite();

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    answerAnotherGeneration(gateway);
    gateway.answerSlowly(MANIFEST_PATH);

    const serving = harness.serve(markdownRequest('/docs/a'));

    await vi.waitFor(() => {
      expect(vi.getTimerCount()).toBeGreaterThan(0);
    });

    await vi.advanceTimersByTimeAsync(1500);

    const response = await serving;

    expect(await response.text()).toBe(ORIGIN_HTML);
  });

  it('sends a path the new manifest no longer approves to the origin', async () => {
    const { gateway, harness } = await loadedSite();

    activate(gateway, { approvedPrefixes: ['/guides'] });

    const response = await harness.serve(markdownRequest('/docs/a'));

    await expectOriginAnswer(response);
    expect(gateway.callsTo(REPRESENTATIONS_PATH)).toBe(1);
  });

  it('never refreshes for a representation of another installation', async () => {
    const { gateway, harness } = await loadedSite();

    gateway.serveRepresentation(NEW_MARKDOWN, {
      installationId: 'inst_2',
      generationId: 'gen_2',
    });

    const response = await harness.serve(markdownRequest('/docs/a'));

    await expectOriginAnswer(response);
    expect(gateway.callsTo(MANIFEST_PATH)).toBe(1);
  });
});
