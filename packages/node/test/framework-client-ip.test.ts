import { afterEach, describe, expect, it, vi } from 'vitest';
import { NodeEdge } from '../src/node-edge.js';
import { KEY, LOOPBACK, PATH, VERIFIED_HOST } from './support/fixtures.js';
import {
  startExpress,
  startFastify,
  startKoa,
  type HostStarter,
} from './support/framework-hosts.js';
import { sendRaw } from './support/host-server.js';
import { answerAsOrigin } from './support/origin.js';

const FORWARDED_IP = '23.98.142.180';

const FRAMEWORKS: [string, HostStarter][] = [
  ['Express', startExpress],
  ['Koa', startKoa],
  ['Fastify', startFastify],
];

async function clientIpSeen(
  start: HostStarter,
  trustProxy: boolean,
): Promise<string | undefined> {
  const route = vi.spyOn(NodeEdge.prototype, 'route');

  const host = await start({
    options: { key: KEY, hosts: [VERIFIED_HOST] },
    origin: answerAsOrigin,
    trustProxy,
  });

  try {
    await sendRaw(host, {
      method: 'GET',
      target: PATH.outside,
      headers: { host: VERIFIED_HOST, 'x-forwarded-for': FORWARDED_IP },
      body: Buffer.alloc(0),
    });
  } finally {
    await host.close();
  }

  return route.mock.calls[0]?.[0].clientIp;
}

describe.each(FRAMEWORKS)('client IP in %s', (_name, start) => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('passes the forwarded IP when the framework trusts the proxy', async () => {
    expect(await clientIpSeen(start, true)).toBe(FORWARDED_IP);
  });

  it('passes the socket address when the framework does not trust the proxy', async () => {
    const seen = await clientIpSeen(start, false);

    expect(seen).not.toBe(FORWARDED_IP);
    expect(seen).toContain(LOOPBACK);
  });
});
