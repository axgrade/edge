import {
  authorizationFor,
  DISCOVERY_CSP,
  GATEWAY_PATH,
  GATEWAY_QUERY,
  HEADER,
  MARKDOWN_CACHE_CONTROL,
  MARKDOWN_FORMAT,
  NOSNIFF,
  PROBE_CACHE_CONTROL,
  SITE_PROBE_PREFIX,
  TWIN_SUFFIX,
} from '../../src/contract.js';
import { sha256Hex } from '../../src/defaults.js';
import { HomeFile } from '../../src/enums/home-file.enum.js';
import { HomeLink } from '../../src/enums/home-link.enum.js';
import { HttpMethod } from '../../src/enums/http-method.enum.js';
import { McpExchange } from '../../src/enums/mcp-exchange.enum.js';
import { DiscoveryReport } from '../../src/enums/origin-report.enum.js';
import { WebMcpScript } from '../../src/enums/web-mcp-script.enum.js';
import {
  type DiscoveryFileEntry,
  type EdgeManifest,
} from '../../src/gateway-types.js';
import { type AdapterEnvironment, type EdgeAdapter } from '../../src/index.js';
import { type ReportedFile } from '../../src/wire-shapes.js';
import { forwardToOrigin, methodOf } from './origin-forward.js';
import { isPublishedVersion, referenceAgentOf } from './reference-agents.js';
import {
  discoveryFileAt,
  isLlmsTxt,
  isScanner,
  isServableBody,
  scriptResponse,
} from './reference-discovery.js';
import {
  htmlPathOf,
  isAgentOnly,
  isApproved,
  isListed,
  isOptedIn,
  markdownResponse,
  prefersMarkdown,
  varyOf,
  withAlternateLink,
} from './reference-http.js';
import { isQuotaExhausted, parseManifest } from './reference-manifest.js';
import {
  homeLinksOf,
  isMcpPath,
  relayMcp,
  withHomeLinks,
} from './reference-same-origin.js';
import { ReferenceTelemetry } from './reference-telemetry.js';

const CHARSET_PARAMETER = 'charset=utf-8';

interface GatewayOptions {
  body?: string;
  method?: HttpMethod;
  timeoutMs?: number;
  isPublic?: boolean;
  etag?: string | null | undefined;
}

interface ReferenceDirectory {
  version: string;
  text: string;
}

interface LoadedRepresentation {
  markdown?: string | undefined;
  isManifestOutdated?: boolean;
}

interface CachedManifest {
  manifest: EdgeManifest;
  fetchedAt: number;
  etag: string | null;
}

// Constraint: test-only adapter proving the suite can be passed; the real decisions live in the core.
const GATEWAY_TIMEOUT_MS = 300;
// Constraint: a request only agents make waits this long for a cold manifest.
const AGENT_MANIFEST_WAIT_MS = 1500;
// Constraint: a gateway that keeps answering another generation costs one manifest download per interval.
const MANIFEST_REPLACE_INTERVAL_MS = 30_000;
// Constraint: a telemetry batch may be held by the suite until it releases it.
const TELEMETRY_TIMEOUT_MS = 10_000;
const READ_METHODS = new Set<string>([HttpMethod.Get, HttpMethod.Head]);
const EDGE_BUILD = `conformance-reference/0.0.0+${'0'.repeat(64)}`;

export class ReferenceAdapter implements EdgeAdapter {
  private cached: CachedManifest | undefined;
  private isExhausted = false;
  private replaceAt = 0;
  private directory: ReferenceDirectory | undefined;
  private readonly representations = new Map<string, string>();
  private readonly discoveryStatuses = new Map<string, string>();
  private readonly telemetry = new ReferenceTelemetry({
    adapterVersion: EDGE_BUILD,
    send: async (body) => {
      const answer = await this.callGateway(GATEWAY_PATH.telemetry, {
        body,
        timeoutMs: TELEMETRY_TIMEOUT_MS,
      });

      this.isExhausted ||=
        answer?.ok === true && isQuotaExhausted(await answer.text());

      return answer?.ok === true;
    },
  });

  constructor(private readonly environment: AdapterEnvironment) {}

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith(SITE_PROBE_PREFIX)) {
      return this.probe(request, url);
    }

    if (isMcpPath(url.pathname)) {
      return this.mcp(request);
    }

    const manifest = await this.manifestFor(request);

    const isHomeMarkdown =
      url.pathname === '/' && prefersMarkdown(request.headers);

    const file =
      manifest &&
      discoveryFileAt(manifest, isHomeMarkdown ? HomeFile.Path : url.pathname);

    if (file !== undefined && isHomeMarkdown) {
      return this.homeMarkdown(file);
    }

    if (file !== undefined) {
      return this.discoveryFile(request, file);
    }

    return manifest === undefined
      ? this.passThrough(request)
      : this.page(request, manifest);
  }

  private async page(
    request: Request,
    manifest: EdgeManifest,
  ): Promise<Response> {
    const { pathname } = new URL(request.url);
    const isTwin = pathname.endsWith(TWIN_SUFFIX);
    const path = htmlPathOf(pathname);

    const homeLinks = pathname === '/' ? homeLinksOf(manifest) : [];

    if (!isApproved(manifest, path)) {
      const origin = await this.passThrough(request);

      return homeLinks.length > 0 ? withHomeLinks(origin, homeLinks) : origin;
    }

    if (
      isTwin ||
      prefersMarkdown(request.headers) ||
      isOptedIn(manifest, request.headers)
    ) {
      return this.markdownPage(request, manifest);
    }

    const origin = await this.passThrough(request);

    return this.cached === undefined || !isListed(manifest, path)
      ? origin
      : withAlternateLink(origin, { path, vary: varyOf(manifest) });
  }

  private async markdownPage(
    request: Request,
    manifest: EdgeManifest,
  ): Promise<Response> {
    const url = new URL(request.url);
    const path = htmlPathOf(url.pathname);
    const isStepAside = this.isExhausted || manifest.stepAside.quotaExhausted;

    const { markdown, isManifestOutdated }: LoadedRepresentation = isStepAside
      ? {}
      : await this.representation(manifest, url);

    const newer = isManifestOutdated
      ? await this.replaceManifest(manifest)
      : undefined;

    // Order: decided again from the new manifest, which may no longer approve the path.
    if (newer !== undefined) {
      return this.page(request, newer);
    }

    this.telemetry.record(path, {
      representation: markdown === undefined ? 'origin' : 'markdown',
      agent: referenceAgentOf(
        await this.directoryFor(manifest),
        request.headers.get(HEADER.userAgent) ?? '',
      ),
    });

    return markdown === undefined
      ? this.passThrough(request)
      : markdownResponse(request, {
          markdown,
          generationId: manifest.generationId,
          vary: varyOf(manifest),
        });
  }

  private async mcp(request: Request): Promise<Response> {
    // Constraint: every /mcp method reads the manifest, as a GET does.
    const manifest = await this.manifestFor(new Request(request.url));
    const copy = request.clone();
    const origin = await this.passThrough(request);

    if (manifest?.mcpUrl === undefined) {
      return origin;
    }

    // Constraint: a test-only adapter may report before answering; the real ones report after the response.
    await this.callGateway(McpExchange.ReportRoute, {
      method: HttpMethod.Put,
      body: JSON.stringify({
        host: new URL(request.url).hostname,
        status:
          origin.status === 404 ? McpExchange.Served : McpExchange.OriginOwned,
      }),
    });

    if (origin.status !== 404) {
      return origin;
    }

    return (await relayMcp(copy, manifest.mcpUrl)) ?? origin;
  }

  private async homeMarkdown({
    url,
    contentType,
  }: DiscoveryFileEntry): Promise<Response> {
    const answer = await this.callGateway(url, { isPublic: true });

    return new Response(await answer?.text(), {
      status: answer?.status ?? 502,
      headers: {
        [HEADER.contentType]: contentType,
        [HEADER.cacheControl]: MARKDOWN_CACHE_CONTROL,
        [HEADER.vary]: HomeLink.VaryAccept,
      },
    });
  }

  private async discoveryFile(
    request: Request,
    entry: DiscoveryFileEntry,
  ): Promise<Response> {
    const isOurs = isLlmsTxt(entry.path);

    // Constraint: /llms.txt is ours even when the site has one; AxGrade's scan still reads the site's own.
    const early =
      isOurs && !isScanner(request.headers)
        ? await this.ownFile(request, entry)
        : undefined;

    if (early !== undefined) {
      return early;
    }

    const origin = await this.passThrough(request);

    if (origin.status === 404) {
      return (await this.ownFile(request, entry)) ?? origin;
    }

    if (!isOurs) {
      await this.reportDiscovery(request, {
        path: entry.path,
        status: DiscoveryReport.OriginOwned,
      });
    }

    return origin;
  }

  private async ownFile(
    request: Request,
    { path, url, contentType }: DiscoveryFileEntry,
  ): Promise<Response | undefined> {
    const answer = await this.callGateway(url, { isPublic: true });
    const body = answer?.status === 200 ? await answer.text() : undefined;

    if (body === undefined || !isServableBody(path, body)) {
      return undefined;
    }

    await this.reportDiscovery(request, {
      path,
      status: DiscoveryReport.Served,
    });

    // Constraint: like the core, an inert type without a charset is served as UTF-8.
    const servedType = contentType.includes(CHARSET_PARAMETER)
      ? contentType
      : `${contentType}; ${CHARSET_PARAMETER}`;

    const isHead = request.method === HttpMethod.Head.valueOf();

    const served = new Response(isHead ? null : body, {
      headers: {
        [HEADER.contentType]: servedType,
        [HEADER.contentTypeOptions]: NOSNIFF,
        [HEADER.contentSecurityPolicy]: DISCOVERY_CSP,
      },
    });

    return path === WebMcpScript.Path.valueOf()
      ? scriptResponse(request, served)
      : served;
  }

  private async reportDiscovery(
    request: Request,
    { path, status }: ReportedFile,
  ): Promise<void> {
    if (this.discoveryStatuses.get(path) === status) {
      return;
    }

    this.discoveryStatuses.set(path, status);

    // Constraint: a test-only adapter may report before answering, and every change; the real ones report after the response.
    await this.callGateway(DiscoveryReport.Route, {
      method: HttpMethod.Put,
      body: JSON.stringify({
        host: new URL(request.url).hostname,
        files: [...this.discoveryStatuses].map(([file, known]) => ({
          path: file,
          status: known,
        })),
      }),
    });
  }

  private async probe(request: Request, url: URL): Promise<Response> {
    const nonce = url.pathname.slice(SITE_PROBE_PREFIX.length);
    const query = new URLSearchParams({ [GATEWAY_QUERY.host]: url.host });

    const answer = await this.callGateway(
      `${GATEWAY_PATH.probe}${nonce}?${query.toString()}`,
    );

    return answer?.ok
      ? new Response(await answer.text(), {
          headers: { [HEADER.cacheControl]: PROBE_CACHE_CONTROL },
        })
      : this.passThrough(request);
  }

  private async manifestFor(
    request: Request,
  ): Promise<EdgeManifest | undefined> {
    if (!READ_METHODS.has(request.method)) {
      return undefined;
    }

    const cached = this.cached;

    if (
      cached !== undefined &&
      Date.now() - cached.fetchedAt <= cached.manifest.ttlSeconds * 1000
    ) {
      return cached.manifest;
    }

    return this.refreshManifest(
      cached,
      isAgentOnly(request) ? AGENT_MANIFEST_WAIT_MS : GATEWAY_TIMEOUT_MS,
    );
  }

  private async refreshManifest(
    cached: CachedManifest | undefined,
    timeoutMs: number,
  ): Promise<EdgeManifest | undefined> {
    const answer = await this.callGateway(GATEWAY_PATH.manifest, {
      etag: cached?.etag,
      timeoutMs,
    });

    if (answer?.status === 304 && cached !== undefined) {
      this.cached = { ...cached, fetchedAt: Date.now() };

      return cached.manifest;
    }

    const manifest = answer?.ok
      ? parseManifest(await answer.text())
      : undefined;

    const etag = answer?.headers.get(HEADER.etag) ?? null;

    this.cached = manifest && { manifest, fetchedAt: Date.now(), etag };

    return manifest;
  }

  private async replaceManifest({
    generationId,
  }: EdgeManifest): Promise<EdgeManifest | undefined> {
    if (Date.now() < this.replaceAt) {
      return undefined;
    }

    this.replaceAt = Date.now() + MANIFEST_REPLACE_INTERVAL_MS;

    const manifest = await this.refreshManifest(
      this.cached,
      AGENT_MANIFEST_WAIT_MS,
    );

    return manifest?.generationId === generationId ? undefined : manifest;
  }

  private async directoryFor(
    manifest: EdgeManifest,
  ): Promise<string | undefined> {
    const version = manifest.operatorDirectoryVersion;

    if (!isPublishedVersion(version) || this.directory?.version === version) {
      return this.directory?.text;
    }

    const answer = await this.callGateway(
      GATEWAY_PATH.operatorDirectory + version,
    );

    this.directory = answer?.ok
      ? { version, text: await answer.text() }
      : undefined;

    return this.directory?.text;
  }

  private async representation(
    manifest: EdgeManifest,
    url: URL,
  ): Promise<LoadedRepresentation> {
    const path = htmlPathOf(url.pathname);

    const key = [
      manifest.installationId,
      url.host,
      path,
      manifest.generationId,
    ].join('|');

    const query = new URLSearchParams({
      [GATEWAY_QUERY.host]: url.host,
      [GATEWAY_QUERY.format]: MARKDOWN_FORMAT,
    });

    const answer = this.representations.has(key)
      ? undefined
      : await this.callGateway(
          `${GATEWAY_PATH.representations}${sha256Hex(path)}?${query.toString()}`,
        );

    const isSameInstallation =
      answer?.status === 200 &&
      answer.headers.get(HEADER.installation) === manifest.installationId;

    const isOwn =
      isSameInstallation &&
      answer.headers.get(HEADER.generation) === manifest.generationId;

    if (isOwn) {
      this.representations.set(key, await answer.text());
    }

    return {
      markdown: this.representations.get(key),
      isManifestOutdated: isSameInstallation && !isOwn,
    };
  }

  private async callGateway(
    path: string,
    {
      body,
      method,
      isPublic,
      etag,
      timeoutMs = GATEWAY_TIMEOUT_MS,
    }: GatewayOptions = {},
  ): Promise<Response | undefined> {
    const headers = new Headers({ [HEADER.edge]: EDGE_BUILD });

    if (isPublic !== true) {
      headers.set(HEADER.authorization, authorizationFor(this.environment.key));
    }

    if (etag) {
      headers.set(HEADER.ifNoneMatch, etag);
    }

    try {
      const answer = await fetch(new URL(path, this.environment.gatewayUrl), {
        method: methodOf(body, method),
        body: body ?? null,
        headers,
        signal: AbortSignal.timeout(timeoutMs),
      });

      // Constraint: a revoked key passes everything through until a manifest refresh succeeds; the probe never revokes.
      if (answer.status === 401 && !path.startsWith(GATEWAY_PATH.probe)) {
        this.cached = undefined;
      }

      return answer;
    } catch {
      return undefined;
    }
  }

  private passThrough(request: Request): Promise<Response> {
    return forwardToOrigin(request, this.environment.originUrl);
  }
}
