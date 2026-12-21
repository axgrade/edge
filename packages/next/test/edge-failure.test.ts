import { createEdgeHandler } from '@axgrade/edge-core';
import { NextResponse } from 'next/server.js';
import { describe, expect, it, vi } from 'vitest';
import { AxgradeMiddleware } from '../src/axgrade-middleware.js';
import {
  APPROVED_PATH,
  htmlVisit,
  KEY,
  unreachableSite,
} from './support/fixtures.js';

describe('core failure in the Next host', () => {
  it("returns the customer's continuation, never a 500, when the core throws", async () => {
    const edge = createEdgeHandler({
      key: KEY,
      runtime: 'nextjs',
      version: '0.0.0',
      build: '0'.repeat(64),
      fetch: () => Promise.reject(new TypeError('offline')),
    });

    const continuation = NextResponse.next();

    vi.spyOn(edge, 'handle').mockRejectedValue(new Error('core bug'));

    const host = new AxgradeMiddleware({
      edge,
      middleware: () => continuation,
      hosts: [],
      fetchOrigin: unreachableSite,
    });

    const { request, event } = htmlVisit(APPROVED_PATH);

    const response = await host.handle(request, event);

    expect(response).toBe(continuation);
  });
});
