import { describe, expect, it } from 'vitest';
import { FakeNetwork } from './support/fake-network.js';
import { DOCS_PATH, MARKDOWN } from './support/fixtures.js';
import { MemoryCacheApi } from './support/memory-cache-api.js';
import {
  createWorkerHarness,
  markdownRequest,
} from './support/worker-harness.js';

const NEW_MARKDOWN = '# Docs\n\nNew generation.\n';

describe('representation cache', () => {
  it('serves the second request from the cache without asking the gateway again', async () => {
    const harness = createWorkerHarness();

    await harness.serve(markdownRequest(DOCS_PATH));
    // Order: the cache write runs after the response, in waitUntil.
    await Promise.all(harness.pending);
    const second = await harness.serve(markdownRequest(DOCS_PATH));

    expect(await second.text()).toBe(MARKDOWN);
    expect(harness.network.representationCalls()).toHaveLength(1);
  });

  it('does not serve an entry of an old generation after the generation changes', async () => {
    const network = new FakeNetwork();
    const store = new MemoryCacheApi();

    await createWorkerHarness({ network, store }).serve(
      markdownRequest(DOCS_PATH),
    );

    network.publishGeneration('gen_2', NEW_MARKDOWN);

    const response = await createWorkerHarness({ network, store }).serve(
      markdownRequest(DOCS_PATH),
    );

    expect(await response.text()).toBe(NEW_MARKDOWN);
    expect(response.headers.get('x-axgrade-generation')).toBe('gen_2');
    expect(network.representationCalls()).toHaveLength(2);
  });
});
