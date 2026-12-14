import {
  authorizationFor,
  GATEWAY_PATH,
  GATEWAY_QUERY,
  HEADER,
  MARKDOWN_FORMAT,
  PROBE_CACHE_CONTROL,
  SITE_PROBE_PREFIX,
  TWIN_SUFFIX,
} from '../../src/contract.js';
import { type EdgeManifest } from '../../src/defaults.js';
import { HttpMethod } from '../../src/enums/http-method.enum.js';
import { type AdapterEnvironment, type EdgeAdapter } from '../../src/index.js';
import { forwardToOrigin } from './origin-forward.js';
import {
  htmlPathOf,
  isApproved,
  markdownResponse,
  prefersMarkdown,
  withAlternateLink,
} from './reference-http.js';
import { parseManifest } from './reference-manifest.js';
import { ReferenceTelemetry } from './reference-telemetry.js';

interface CachedManifest {
  manifest: EdgeManifest;
  fetchedAt: number;
}

// Constraint: test-only adapter proving the suite can be passed; the real decisions live in the core.
const GATEWAY_TIMEOUT_MS = 300;
const READ_METHODS = new Set<string>([HttpMethod.Get, HttpMethod.Head]);
const EDGE_BUILD = `conformance-reference/0.0.0+${'0'.repeat(64)}`;

export class ReferenceAdapter implements EdgeAdapter {
  private cached: CachedManifest | undefined;
  private readonly representations = new Map<string, string>();
  private readonly telemetry = new ReferenceTelemetry({
    send: (body) => this.callGateway(GATEWAY_PATH.telemetry, body),
  });

  constructor(private readonly environment: AdapterEnvironment) {}

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith(SITE_PROBE_PREFIX)) {
      return this.probe(request, url);
    }

    const manifest = await this.manifestFor(request.method);
    const isTwin = url.pathname.endsWith(TWIN_SUFFIX);
    const path = htmlPathOf(url.pathname);

    if (manifest === undefined || !isApproved(manifest, path)) {
      return this.passThrough(request);
    }

    const wantsMarkdown = isTwin || prefersMarkdown(request.headers);

    const markdown = wantsMarkdown
      ? await this.representation(manifest, url)
      : undefined;

    if (wantsMarkdown) {
      await this.telemetry.record(path);
    }

    if (markdown !== undefined) {
      return markdownResponse(request, {
        markdown,
        generationId: manifest.generationId,
      });
    }

    const origin = await this.passThrough(request);

    return isTwin || this.cached === undefined
      ? origin
      : withAlternateLink(origin, path);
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

  private async manifestFor(method: string): Promise<EdgeManifest | undefined> {
    if (!READ_METHODS.has(method)) {
      return undefined;
    }

    if (
      this.cached !== undefined &&
      Date.now() - this.cached.fetchedAt <=
        this.cached.manifest.ttlSeconds * 1000
    ) {
      return this.cached.manifest;
    }

    const answer = await this.callGateway(GATEWAY_PATH.manifest);

    const manifest = answer?.ok
      ? parseManifest(await answer.text())
      : undefined;

    this.cached = manifest && { manifest, fetchedAt: Date.now() };

    return manifest;
  }

  private async representation(
    manifest: EdgeManifest,
    url: URL,
  ): Promise<string | undefined> {
    const path = htmlPathOf(url.pathname);

    const key = [
      manifest.installationId,
      url.host,
      path,
      manifest.generationId,
    ].join('|');

    const query = new URLSearchParams({
      [GATEWAY_QUERY.host]: url.host,
      [GATEWAY_QUERY.path]: path,
      [GATEWAY_QUERY.format]: MARKDOWN_FORMAT,
    });

    const answer = this.representations.has(key)
      ? undefined
      : await this.callGateway(
          `${GATEWAY_PATH.representation}?${query.toString()}`,
        );

    const isOwn =
      answer?.status === 200 &&
      answer.headers.get(HEADER.installation) === manifest.installationId &&
      answer.headers.get(HEADER.generation) === manifest.generationId;

    if (isOwn) {
      this.representations.set(key, await answer.text());
    }

    return this.representations.get(key);
  }

  private async callGateway(
    path: string,
    body?: string,
  ): Promise<Response | undefined> {
    try {
      const answer = await fetch(new URL(path, this.environment.gatewayUrl), {
        method: body === undefined ? HttpMethod.Get : HttpMethod.Post,
        body: body ?? null,
        headers: {
          [HEADER.authorization]: authorizationFor(this.environment.credential),
          [HEADER.edge]: EDGE_BUILD,
        },
        signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS),
      });

      if (answer.status === 401) {
        // Constraint: a revoked credential passes everything through until a manifest refresh succeeds.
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
