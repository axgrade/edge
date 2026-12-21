import { createEdgeHandler } from '@axgrade/edge-core';
import { NextResponse } from 'next/server.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AxgradeMiddleware } from '../src/axgrade-middleware.js';
import {
  APPROVED_PATH,
  KEY,
  unreachableSite,
  visit,
} from './support/fixtures.js';

const FORWARDED_IP = '23.98.142.180';

async function clientIpSeen(): Promise<string | undefined> {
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

  const host = new AxgradeMiddleware({
    edge,
    middleware: undefined,
    hosts: [],
    fetchOrigin: unreachableSite,
  });

  const { request, event } = visit(APPROVED_PATH, {
    headers: {
      accept: 'text/html',
      'x-forwarded-for': FORWARDED_IP,
      'x-real-ip': FORWARDED_IP,
    },
  });

  await host.handle(request, event);

  return handle.mock.calls[0]?.[1].clientIp;
}

describe('client IP in the Next host', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('passes x-real-ip on Vercel, which sets it itself', async () => {
    vi.stubEnv('VERCEL', '1');

    expect(await clientIpSeen()).toBe(FORWARDED_IP);
  });

  it('passes no IP elsewhere, where forwarded headers can be forged', async () => {
    vi.stubEnv('VERCEL', '');

    expect(await clientIpSeen()).toBeUndefined();
  });
});
