import { once } from 'node:events';
import {
  createServer,
  type RequestListener,
  type Server,
  type ServerResponse,
} from 'node:http';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { portOf } from '@axgrade/edge-conformance';
import { createEdgeHandler } from '@axgrade/edge-core';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  ACCEPT,
  KEY,
  LOOPBACK,
  MANIFEST,
  ORIGIN_HTML,
  PATH,
  SITE_URL,
} from './support/fixtures.js';

const COLLECT_EVERY_MS = 50;
// Constraint: the core's representationTimeoutMs (1.5 s) plus room for a busy machine.
const LONGEST_WAIT_MS = 3000;

interface SilentRepresentation {
  name: string;
  hold: (response: ServerResponse) => void;
}

const servers: Server[] = [];

async function gatewayWith(listener: RequestListener): Promise<string> {
  const server = createServer(listener);

  servers.push(server);
  await once(server.listen(0, LOOPBACK), 'listening');

  return `http://${LOOPBACK}:${String(portOf(server))}`;
}

async function whileCollecting<T>(work: Promise<T>): Promise<T> {
  const timer = setInterval(() => {
    runInNewContext('gc()');
  }, COLLECT_EVERY_MS);

  return work.finally(() => {
    clearInterval(timer);
  });
}

describe('a silent gateway on real fetch', () => {
  beforeAll(() => {
    setFlagsFromString('--expose-gc');
  });

  afterEach(() => {
    for (const server of servers.splice(0)) {
      server.closeAllConnections();
      server.close();
    }
  });

  // Constraint: Node's Request holds its signal weakly, so a timeout set on the Request is lost once it is collected.
  it.each<SilentRepresentation>([
    { name: 'never answers', hold: () => undefined },
    {
      name: 'stalls in the middle of the body',
      hold: (response) => {
        response.writeHead(200, { 'content-length': '100' });
        response.write('partial');
      },
    },
  ])(
    'never holds the visitor past the timeout when it $name and garbage is collected meanwhile',
    async ({ hold }) => {
      const gatewayUrl = await gatewayWith((request, response) => {
        if (request.url?.startsWith('/v1/edge/manifest') === true) {
          response.end(JSON.stringify(MANIFEST));
        } else {
          hold(response);
        }
      });

      const handler = createEdgeHandler({
        key: KEY,
        gatewayUrl,
        runtime: 'node',
        version: '0.0.0',
        build: '0'.repeat(64),
      });

      const startedAt = performance.now();

      const response = await whileCollecting(
        handler.handle(
          new Request(`${SITE_URL}${PATH.guide}`, {
            headers: { accept: ACCEPT.markdown },
          }),
          { next: () => Promise.resolve(new Response(ORIGIN_HTML)) },
        ),
      );

      expect(await response.text()).toBe(ORIGIN_HTML);
      expect(performance.now() - startedAt).toBeLessThan(LONGEST_WAIT_MS);
    },
  );
});
