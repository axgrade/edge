import { type IncomingMessage } from 'node:http';
import {
  HEADER,
  HOSTNAME_SCHEME,
  ORIGIN_FORM_TARGET,
  URL_SCHEME_SEPARATOR,
} from '../contract.js';

export interface NativeVisit {
  incoming: IncomingMessage;
  method: string;
  url: string;
  protocol: string;
  trustedHostname: string;
  clientIp?: string | undefined;
}

export interface SiteHostInput {
  hostHeader: string;
  trustedHostname: string;
  hosts: readonly string[];
}

export interface SiteUrlInput {
  protocol: string;
  host: string;
  target: string;
}

export function toFetchRequest(
  visit: NativeVisit,
  hosts: readonly string[],
): Request | undefined {
  const { incoming, method, url, protocol, trustedHostname } = visit;

  const hostHeader = incoming.headers[HEADER.host] ?? '';
  const host = siteHost({ hostHeader, trustedHostname, hosts });

  const site =
    host === undefined ? undefined : siteUrl({ protocol, host, target: url });

  if (site === undefined) {
    return undefined;
  }

  // Constraint: no body; the core never reads one, and the origin gets the untouched native request.
  return new Request(site, { method, headers: headersOf(incoming) });
}

export function siteHost({
  hostHeader,
  trustedHostname,
  hosts,
}: SiteHostInput): string | undefined {
  const trusted = hostnameOf(trustedHostname);
  const isForwarded = trusted !== hostnameOf(hostHeader);

  // Constraint: AXG-592 — a forwarded host (trust proxy) counts only when it is a verified host of the installation.
  const host =
    isForwarded && hosts.includes(trusted) ? trustedHostname : hostHeader;

  // Constraint: with verified hosts configured, any other host passes through, so random hosts never reach the gateway or the cache.
  const isVerified = hosts.length === 0 || hosts.includes(hostnameOf(host));

  return isVerified ? host : undefined;
}

export function siteUrl({
  protocol,
  host,
  target,
}: SiteUrlInput): URL | undefined {
  // Constraint: only an origin-form target; absolute-form, //host or /\host would replace the chosen host.
  if (!ORIGIN_FORM_TARGET.test(target)) {
    return undefined;
  }

  const origin = new URL(`${protocol}${URL_SCHEME_SEPARATOR}${host}`);
  const site = new URL(target, origin);

  const isChosenHost =
    origin.host === host.toLowerCase() && site.host === origin.host;

  return isChosenHost ? site : undefined;
}

function hostnameOf(host: string): string {
  return new URL(`${HOSTNAME_SCHEME}${URL_SCHEME_SEPARATOR}${host}`).hostname;
}

function headersOf(incoming: IncomingMessage): Headers {
  return new Headers(
    Object.entries(incoming.headersDistinct).flatMap(([name, values]) =>
      (values ?? []).map((line): [string, string] => [name, line]),
    ),
  );
}
