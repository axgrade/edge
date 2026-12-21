import { type IncomingMessage, request as plainRequest } from 'node:http';
import { request as tlsRequest } from 'node:https';
import { TLSSocket } from 'node:tls';
import {
  ERROR_EVENT,
  HEADER,
  ORIGIN_CHECK_HEADER,
  ORIGIN_CHECK_PROTOCOL,
  ORIGIN_CHECK_VALUE,
  REQUEST_DUPLEX,
  TIMEOUT_EVENT,
} from '../contract.js';
import { DEFAULTS } from '../defaults.js';
import { type McpBody } from './mcp-body.js';

export function isOriginCheck(incoming: IncomingMessage): boolean {
  return incoming.headers[ORIGIN_CHECK_HEADER] === ORIGIN_CHECK_VALUE;
}

export function isRelayableBody({ headers }: IncomingMessage): boolean {
  const length = Number(headers[HEADER.contentLength] ?? 0);

  // Constraint: only a body announced within the limit is ever read; any other stays whole for the app.
  return (
    headers[HEADER.transferEncoding] === undefined &&
    length <= DEFAULTS.mcpMaxBodyBytes
  );
}

export function withBody(request: Request, body: McpBody): Request {
  return Number(request.headers.get(HEADER.contentLength) ?? 0) > 0
    ? new Request(request, { body: body.stream(), duplex: REQUEST_DUPLEX })
    : request;
}

export function originStatusOf(
  incoming: IncomingMessage,
  site: URL,
): Promise<number | undefined> {
  const { socket } = incoming;

  const isTls = socket instanceof TLSSocket;
  const send = isTls ? tlsRequest : plainRequest;

  return new Promise((resolve) => {
    // Constraint: the app is asked on its own socket address, so no DNS, proxy or second host is involved.
    const check = send(
      {
        protocol: isTls
          ? ORIGIN_CHECK_PROTOCOL.tls
          : ORIGIN_CHECK_PROTOCOL.plain,
        host: socket.localAddress,
        port: socket.localPort,
        method: incoming.method,
        path: site.pathname,
        headers: {
          [HEADER.host]: site.host,
          [HEADER.contentLength]: 0,
          [ORIGIN_CHECK_HEADER]: ORIGIN_CHECK_VALUE,
        },
        timeout: DEFAULTS.originCheckTimeoutMs,
      },
      (answer) => {
        resolve(answer.statusCode);
        // Order: the status is all the check needs; an event stream of the app's own /mcp is closed at once.
        check.destroy();
      },
    );

    check.once(TIMEOUT_EVENT, () => {
      check.destroy();
    });

    check.once(ERROR_EVENT, () => {
      resolve(undefined);
    });

    check.end();
  });
}
