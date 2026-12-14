import { isSupportedContractVersion } from '../contract-version.js';
import {
  type DiscoveryFileEntry,
  type EdgeManifest,
  HEADER,
  SECURE_URL,
  type StepAsideSignal,
} from '../contract.js';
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

export function trustedUrlOf(candidate: unknown): string | undefined {
  // Constraint: the boundary for everything the gateway sends: manifest, receipt, file URLs and headers.
  const text = textOf(candidate);
  const url = text !== undefined && URL.canParse(text) ? new URL(text) : null;

  // Constraint: https only; plain http only on a loopback host (local and conformance gateways).
  const isLoopback =
    url?.protocol === SECURE_URL.http &&
    (SECURE_URL.loopbackHosts.has(url.hostname) ||
      SECURE_URL.loopbackIpv4.test(url.hostname));

  return url?.protocol === SECURE_URL.https || isLoopback ? text : undefined;
}

function stepAsideOf(signal: unknown): StepAsideSignal | undefined {
  const { quotaExhausted, renewsAt } = fieldsOf<keyof StepAsideSignal>(signal);

  return completeOf({
    quotaExhausted: flagOf(quotaExhausted),
    renewsAt: renewsAt === null ? null : textOf(renewsAt),
  });
}

function fileOf(entry: unknown): DiscoveryFileEntry | undefined {
  const { path, url, contentType } = fieldsOf<keyof DiscoveryFileEntry>(entry);

  return completeOf({
    path: textOf(path),
    url: trustedUrlOf(url),
    contentType: textOf(contentType),
  });
}

function versionOf(contractVersion: unknown): string | undefined {
  const version = textOf(contractVersion);

  return version !== undefined && isSupportedContractVersion(version)
    ? version
    : undefined;
}

export function parseManifest(text: string): EdgeManifest | undefined {
  const fields = fieldsOf<keyof EdgeManifest>(parseJson(text));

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

  // Constraint: a non-conforming mcpUrl is dropped, not fatal.
  return manifest && { ...manifest, mcpUrl: trustedUrlOf(fields.mcpUrl) };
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

  return Number.isFinite(seconds)
    ? now + seconds * 1000
    : Date.parse(retryAfter) || now;
}

export function isRetryable(status: number | undefined): boolean {
  // Constraint: a network error, a timeout, a 429 or a 5xx may be retried once; any other 4xx is dropped.
  return status === undefined || status === 429 || status >= 500;
}
