import {
  AUTHORITY_PREFIX,
  FORWARDED_HOST_HEADER,
  FORWARDED_PROTO_HEADER,
  HEADER_LIST_SEPARATOR,
  HOST_HEADER,
  STREAMED_BODY,
  SITE_PROTOCOLS,
  PROTOCOL_SEPARATOR,
} from './contract.js';
import { isVercel } from './options.js';

export function siteUrl(
  request: Request,
  hosts: readonly string[],
): URL | undefined {
  const url = new URL(request.url);

  // Constraint: Vercel builds request.url from the visitor's real host; `next start` builds it from its own
  // listening hostname (http://localhost:<port>), so there the host comes from the request headers.
  const origin = isVercel() ? url : selfHostedOrigin(request, hosts);

  // Constraint: with verified hosts configured, any other host passes through, so random hosts never reach the gateway or the cache.
  const isVerified =
    origin !== undefined &&
    (hosts.length === 0 || hosts.includes(origin.hostname));

  if (!isVerified) {
    return undefined;
  }

  // Constraint: the hostname and port setters keep the path as it is; a path such as //other cannot change the host.
  const site = new URL(url);

  site.protocol = origin.protocol;
  site.hostname = origin.hostname;
  site.port = origin.port;

  return site;
}

export function siteRequest(
  request: Request,
  hosts: readonly string[],
): Request | undefined {
  const site = siteUrl(request, hosts);

  if (site === undefined) {
    return undefined;
  }

  // Constraint: the body only reaches the core for /mcp, which relays it; Next renders a route from the untouched original request.
  return site.href === request.url
    ? request
    : new Request(site, {
        ...STREAMED_BODY,
        method: request.method,
        headers: request.headers,
        body: request.body,
      });
}

function selfHostedOrigin(
  request: Request,
  hosts: readonly string[],
): URL | undefined {
  const { headers } = request;

  const url = new URL(request.url);
  const proto = `${firstOf(headers.get(FORWARDED_PROTO_HEADER))}${PROTOCOL_SEPARATOR}`;

  const forwarded = originOf(
    SITE_PROTOCOLS.includes(proto) ? proto : url.protocol,
    firstOf(headers.get(FORWARDED_HOST_HEADER)),
  );

  // Constraint: a visitor can send X-Forwarded-Host, so it counts only when it names a verified host of the
  // installation (the `hosts` option), as in the Node host (AXG-592); otherwise the Host header decides.
  if (forwarded !== undefined && hosts.includes(forwarded.hostname)) {
    return forwarded;
  }

  return originOf(url.protocol, headers.get(HOST_HEADER) ?? url.host);
}

function originOf(protocol: string, host: string): URL | undefined {
  const text = `${protocol}${AUTHORITY_PREFIX}${host}`;
  const origin = URL.canParse(text) ? new URL(text) : undefined;

  // Constraint: only http or https and a bare host[:port]; userinfo, a path or a second host is refused.
  return SITE_PROTOCOLS.includes(protocol) &&
    origin?.host === host.toLowerCase()
    ? origin
    : undefined;
}

function firstOf(list: string | null): string {
  return (list ?? '').split(HEADER_LIST_SEPARATOR)[0]?.trim() ?? '';
}
