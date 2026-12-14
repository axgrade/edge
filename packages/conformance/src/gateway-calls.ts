import {
  authorizationFor,
  EDGE_HEADER_VALUE,
  HEADER,
  isPublicRoute,
} from './contract.js';
import { KEY } from './defaults.js';
import { type GatewayCall } from './gateway-server.js';

export function sentTextsOf(calls: GatewayCall[]): string[] {
  return calls.flatMap(({ url, headers, body }) => [
    url.href,
    ...url.searchParams.values(),
    body,
    ...Object.values(headers).flat().map(String),
  ]);
}

export function keyedCallsWithoutKey(calls: GatewayCall[]): GatewayCall[] {
  return calls.filter(
    ({ url, headers }) =>
      !isPublicRoute(url) &&
      (headers.authorization !== authorizationFor(KEY) ||
        !EDGE_HEADER_VALUE.test(String(headers[HEADER.edge]))),
  );
}

export function publicCallsWithKey(calls: GatewayCall[]): GatewayCall[] {
  return calls.filter(
    ({ url, headers }) =>
      isPublicRoute(url) && headers.authorization !== undefined,
  );
}
