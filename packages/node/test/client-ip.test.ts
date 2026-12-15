import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import { createEdgeHandler, type EdgeContext } from '@axgrade/edge-core';
import { describe, expect, it, vi } from 'vitest';
import { OriginHold } from '../src/http/origin-hold.js';
import { NodeEdge } from '../src/node-edge.js';
import {
  GATEWAY_URL,
  KEY,
  ORIGIN_HTML,
  PATH,
  VERIFIED_HOST,
} from './support/fixtures.js';

const PEER_IP = '203.0.113.7';

async function contextOfVisit(
  headers: Record<string, string>,
): Promise<EdgeContext | undefined> {
  const handler = createEdgeHandler({
    key: KEY,
    gatewayUrl: GATEWAY_URL,
    runtime: 'node',
    version: '0.0.0-test',
    build: 'test',
  });

  const handle = vi
    .spyOn(handler, 'handle')
    .mockResolvedValue(new Response(ORIGIN_HTML));

  const socket = new Socket();

  Object.defineProperty(socket, 'remoteAddress', { value: PEER_IP });

  const incoming = new IncomingMessage(socket);

  incoming.headers = { host: VERIFIED_HOST, ...headers };

  const origin = new OriginHold({
    native: new ServerResponse(incoming),
    start: () => undefined,
    limitBytes: 1024,
    notFoundLimitBytes: 1024,
  });

  await new NodeEdge({ handler, hosts: [VERIFIED_HOST] }).route(
    {
      incoming,
      method: 'GET',
      url: PATH.guide,
      protocol: 'http',
      trustedHostname: VERIFIED_HOST,
    },
    origin,
  );

  return handle.mock.calls[0]?.[1];
}

describe('client IP', () => {
  it('passes the socket peer address to the core', async () => {
    const context = await contextOfVisit({});

    expect(context?.clientIp).toBe(PEER_IP);
  });

  it('ignores X-Forwarded-For, which a visitor can forge', async () => {
    const context = await contextOfVisit({
      'x-forwarded-for': '23.98.142.180',
    });

    expect(context?.clientIp).toBe(PEER_IP);
  });
});
