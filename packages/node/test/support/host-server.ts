import { once } from 'node:events';
import {
  request as httpRequest,
  type IncomingMessage,
  type Server,
} from 'node:http';
import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { portOf } from '@axgrade/edge-conformance';
import { LOOPBACK } from './fixtures.js';

export interface RunningHost {
  url: string;
  close: () => Promise<void>;
}

export async function runningHost(server: Server): Promise<RunningHost> {
  await once(server, 'listening');

  return {
    url: `http://${LOOPBACK}:${String(portOf(server))}`,
    close: async () => {
      server.closeAllConnections();

      await new Promise((resolve) => {
        server.close(resolve);
      });
    },
  };
}

export interface RawVisit {
  method: string;
  target: string;
  headers: Record<string, string>;
  body: Buffer;
}

export async function sendRequest(
  host: RunningHost,
  request: Request,
): Promise<Response> {
  const { pathname, search, host: siteHost } = new URL(request.url);

  return sendRaw(host, {
    method: request.method,
    target: `${pathname}${search}`,
    headers: { host: siteHost, ...Object.fromEntries(request.headers) },
    body: Buffer.from(await request.arrayBuffer()),
  });
}

export async function sendRaw(
  host: RunningHost,
  { method, target, headers, body }: RawVisit,
): Promise<Response> {
  const { hostname, port } = new URL(host.url);

  const answer = await new Promise<IncomingMessage>((resolve, reject) => {
    // Order: path is sent as given, so a test can send absolute-form and //host request-targets.
    const outgoing = httpRequest({
      hostname,
      port,
      method,
      path: target,
      headers: {
        ...headers,
        // Order: Node frames a DELETE body only with an explicit length.
        ...(body.length > 0 && { 'content-length': String(body.length) }),
      },
    });

    outgoing.on('response', resolve);
    outgoing.on('error', reject);
    outgoing.end(body);
  });

  // Constraint: an MCP event stream stays open, so it reaches the test as a stream, never buffered.
  const isStream = answer.headers['content-type'] === 'text/event-stream';

  const bytes = isStream ? Buffer.alloc(0) : await buffer(answer);
  const buffered = bytes.length === 0 ? null : bytes;

  return new Response(isStream ? Readable.toWeb(answer) : buffered, {
    status: Number(answer.statusCode),
    statusText: answer.statusMessage ?? '',
    headers: Object.entries(answer.headersDistinct).flatMap(([name, lines]) =>
      (lines ?? []).map((line): [string, string] => [name, line]),
    ),
  });
}
