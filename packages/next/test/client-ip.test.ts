import { createEdgeHandler } from '@axgrade/edge-core';
import { NextResponse } from 'next/server.js';
import { describe, expect, it, vi } from 'vitest';
import { AxgradeMiddleware } from '../src/axgrade-middleware.js';
import { APPROVED_PATH, KEY, visit } from './support/fixtures.js';

describe('client IP in the Next host', () => {
  it('passes no IP, since Next 15 middleware has no trusted one and forwarded headers can be forged', async () => {
    const edge = createEdgeHandler({
      key: KEY,
      runtime: 'nextjs',
      version: '0.0.0',
      build: '0'.repeat(64),
      fetch: () => Promise.reject(new TypeError('offline')),
    });

    const handle = vi
      .spyOn(edge, 'handle')
      .mockResolvedValue(NextResponse.next());

    const host = new AxgradeMiddleware({ edge, middleware: undefined });

    const { request, event } = visit(APPROVED_PATH, {
      headers: {
        accept: 'text/html',
        'x-forwarded-for': '23.98.142.180',
        'x-real-ip': '23.98.142.180',
      },
    });

    await host.handle(request, event);

    expect(handle.mock.calls[0]?.[1].clientIp).toBeUndefined();
  });
});
