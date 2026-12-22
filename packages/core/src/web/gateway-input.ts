import { isSupportedContractVersion } from '../contract-version.js';
import {
  DISCOVERY_CONTENT_TYPE,
  type DiscoveryFileEntry,
  type EdgeManifest,
  HEADER,
  SECURE_URL,
  type StepAsideSignal,
} from '../contract.js';
import { DEFAULTS } from '../defaults.js';
import { SITEMAP_PATH } from '../discovery-paths.js';
import { WebMcpScript } from '../enums/web-mcp-script.enum.js';
import {
  completeOf,
  entriesOf,
  fieldsOf,
  flagOf,
  parseJson,
  secondsOf,
  textOf,
  textsOf,
} from './parse-json.js';
import {
  filesAllowedBy,
  isWebMcpScript,
  type WebMcpFields,
} from './web-mcp.js';

// Constraint: RFC 9111 §5.2.2.1 — max-age=<delta-seconds>.
const MAX_AGE = /\bmax-age=(\d+)/i;

export function isLoopbackHost(hostname: string): boolean {
  return (
    SECURE_URL.loopbackHosts.has(hostname) ||
    SECURE_URL.loopbackIpv4.test(hostname)
  );
}

function mappedIpv4Of(hostname: string): string | undefined {
  const hex = SECURE_URL.mappedIpv4Hex.exec(hostname)?.slice(1);

  const octets = hex?.flatMap((group) => {
    const word = Number.parseInt(group, 16);

    return [word >> 8, word & 255];
  });

  return (
    octets?.join(SECURE_URL.ipv4Separator) ??
    SECURE_URL.mappedIpv4.exec(hostname)?.[1]
  );
}

export function isInternalHost(hostname: string): boolean {
  const mapped = mappedIpv4Of(hostname);

  return (
    (mapped !== undefined && isInternalHost(mapped)) ||
    isLoopbackHost(hostname) ||
    SECURE_URL.internalIpv4.test(hostname) ||
    SECURE_URL.internalIpv6.test(hostname)
  );
}

export function trustedUrlOf(candidate: unknown): string | undefined {
  // Constraint: the boundary for everything the gateway sends: manifest, receipt, file URLs and headers.
  const text = textOf(candidate);
  const url = text !== undefined && URL.canParse(text) ? new URL(text) : null;

  // Constraint: https only; plain http only on a loopback host (local and conformance gateways).
  const isLoopback =
    url?.protocol === SECURE_URL.http && isLoopbackHost(url.hostname);

  return url?.protocol === SECURE_URL.https || isLoopback ? text : undefined;
}

function stepAsideOf(signal: unknown): StepAsideSignal | undefined {
  const { quotaExhausted, renewsAt } = fieldsOf<keyof StepAsideSignal>(signal);

  return completeOf({
    quotaExhausted: flagOf(quotaExhausted),
    renewsAt: renewsAt === null ? null : textOf(renewsAt),
  });
}

function discoveryTypeOf(
  candidate: unknown,
  path: string | undefined,
): string | undefined {
  const type = textOf(candidate);

  // Constraint: only the script's path takes JavaScript, and it takes nothing else.
  if (isWebMcpScript(path)) {
    return type === WebMcpScript.ContentType.valueOf() ? type : undefined;
  }

  if (type === undefined || type === DISCOVERY_CONTENT_TYPE.apiCatalog) {
    return type;
  }

  // Constraint: the anchored closed pattern rejects CR, LF and any other header text.
  const pattern =
    path === SITEMAP_PATH
      ? DISCOVERY_CONTENT_TYPE.sitemap
      : DISCOVERY_CONTENT_TYPE.inert;

  const media = pattern.exec(type)?.[1];

  return media && media.toLowerCase() + DISCOVERY_CONTENT_TYPE.charset;
}

function fileOf(entry: unknown): DiscoveryFileEntry | undefined {
  const { path, url, contentType } = fieldsOf<keyof DiscoveryFileEntry>(entry);

  return completeOf({
    path: textOf(path),
    url: trustedUrlOf(url),
    contentType: discoveryTypeOf(contentType, textOf(path)),
  });
}

function versionOf(contractVersion: unknown): string | undefined {
  const version = textOf(contractVersion);

  return version !== undefined && isSupportedContractVersion(version)
    ? version
    : undefined;
}

export function parseManifest(text: string): EdgeManifest | undefined {
  const fields = fieldsOf<keyof EdgeManifest | keyof WebMcpFields>(
    parseJson(text),
  );

  const manifest = completeOf({
    contractVersion: versionOf(fields.contractVersion),
    installationId: textOf(fields.installationId),
    generationId: textOf(fields.generationId),
    operatorDirectoryVersion: textOf(fields.operatorDirectoryVersion),
    approvedPrefixes: textsOf(fields.approvedPrefixes),
    pathHashes: textsOf(fields.pathHashes),
    classifiedAgentOptIn: textsOf(fields.classifiedAgentOptIn),
    ttlSeconds: secondsOf(fields.ttlSeconds),
    staleWindowSeconds: secondsOf(fields.staleWindowSeconds),
    files: entriesOf(fields.files, fileOf),
    stepAside: stepAsideOf(fields.stepAside),
  });

  // Constraint: a non-conforming mcpUrl or webMcp is dropped, not fatal.
  return (
    manifest && {
      ...manifest,
      mcpUrl: trustedUrlOf(fields.mcpUrl),
      files: filesAllowedBy(fields.webMcp, manifest.files),
    }
  );
}

export function parseReceipt(text: string): StepAsideSignal | undefined {
  return stepAsideOf(parseJson(text));
}

export function retryAtOf(headers: Headers, now: number): number {
  const retryAfter = headers.get(HEADER.retryAfter);

  if (retryAfter === null) {
    return now;
  }

  // Constraint: RFC 9110 §10.2.3 — Retry-After is delay seconds or an HTTP date.
  const seconds = Number(retryAfter);

  const delayMs = Number.isFinite(seconds)
    ? seconds * 1000
    : (Date.parse(retryAfter) || now) - now;

  // Constraint: a far-off Retry-After waits at most retryAfterMaxMs, so telemetry is never parked for days.
  return now + Math.min(delayMs, DEFAULTS.retryAfterMaxMs);
}

export function maxAgeOf(headers: Headers | undefined): number | undefined {
  const maxAge = MAX_AGE.exec(headers?.get(HEADER.cacheControl) ?? '')?.[1];

  return maxAge === undefined ? undefined : Number(maxAge);
}

export function isRetryable(status: number | undefined): boolean {
  // Constraint: a network error, a timeout, a 429 or a 5xx may be retried once; any other 4xx is dropped.
  return status === undefined || status === 429 || status >= 500;
}
