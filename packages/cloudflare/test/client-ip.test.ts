import type * as EdgeCore from '@axgrade/edge-core';
import { type EdgeContext } from '@axgrade/edge-core';
import { describe, expect, it, vi } from 'vitest';
import { DOCS_PATH } from './support/fixtures.js';
import { createWorkerHarness, siteRequest } from './support/worker-harness.js';

const contexts = vi.hoisted((): EdgeContext[] => []);

vi.mock('@axgrade/edge-core', async (importOriginal) => {
  const core = await importOriginal<typeof EdgeCore>();

  return {
    ...core,
    createEdgeHandler: (options: EdgeCore.EdgeHandlerOptions) => {
      const handler = core.createEdgeHandler(options);
      const handle = handler.handle.bind(handler);

      vi.spyOn(handler, 'handle').mockImplementation((request, context) => {
        contexts.push(context);

        return handle(request, context);
      });

      return handler;
    },
  };
});

describe('client IP', () => {
  it('passes CF-Connecting-IP to the core', async () => {
    const harness = createWorkerHarness();

    await harness.serve(
      siteRequest(DOCS_PATH, {
        headers: { 'cf-connecting-ip': '2a01:4f8::1' },
      }),
    );

    expect(contexts.at(-1)?.clientIp).toBe('2a01:4f8::1');
  });

  it('passes no IP when the header is absent', async () => {
    const harness = createWorkerHarness();

    await harness.serve(siteRequest(DOCS_PATH));

    expect(contexts.at(-1)?.clientIp).toBeUndefined();
  });
});
