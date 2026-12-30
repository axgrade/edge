import {
  AUTH_SCHEME,
  GATEWAY_REDIRECT,
  HEADER,
  HTTP_METHOD,
  MEDIA_TYPE,
} from './contract.js';
import { GatewayAccess } from './enums/gateway-access.enum.js';
import type { InstallationToken } from './installation-token.js';
import type { EdgeConfig } from './options.js';
import { cappedBody } from './web/capped-body.js';
import { isInternalHost, isLoopbackHost } from './web/gateway-input.js';

export interface GatewayCall {
  route: string;
  method?: string;
  query?: Record<string, string>;
  timeoutMs: number;
  body?: string;
  etag?: string | undefined;
  access: GatewayAccess;
}

export interface GatewayReply {
  status: number;
  // Constraint: ADR-287 §5 — only a 2xx or a 304 is an answer; anything else means pass-through.
  ok: boolean;
  headers: Headers;
  text: string;
}

export class GatewayClient {
  private revoked = false;

  constructor(
    private readonly config: EdgeConfig,
    private readonly token?: InstallationToken,
  ) {}

  async call(call: GatewayCall): Promise<GatewayReply | undefined> {
    try {
      // Order: only a site without a key waits here; every other call starts at once.
      const bearer = this.isTokenNeeded(call.access)
        ? await this.token?.read()
        : this.config.key;

      const request = this.requestFor(call, bearer);

      if (request === undefined) {
        return undefined;
      }

      // Constraint: the timeout goes to fetch itself; Node's Request holds its signal weakly, so once garbage-collected
      // a timeout set on the Request never fires and the visitor waits on a silent gateway.
      const response = await this.config.fetch(request, {
        signal: AbortSignal.timeout(call.timeoutMs),
      });

      const { status, headers } = response;

      // Constraint: ADR-287 §5 — a 401 means the credential was revoked.
      this.revoked ||=
        status === 401 && call.access === GatewayAccess.Revocable;

      return {
        status,
        ok: response.ok || status === 304,
        headers,
        text: await this.textOf(response, call),
      };
    } catch {
      return undefined;
    }
  }

  isRevoked(): boolean {
    return this.revoked;
  }

  restore(): void {
    this.revoked = false;
  }

  private urlFor({ route, query, access }: GatewayCall): URL {
    // Constraint: a public file comes with its absolute URL in the manifest; keyed routes live under gatewayUrl.
    const url = new URL(
      access === GatewayAccess.Public ? route : this.config.gatewayUrl + route,
    );

    // Constraint: a public file's own query is part of its address: it tells the gateway which site the links name.
    if (query) {
      url.search = new URLSearchParams(query).toString();
    }

    return url;
  }

  private isForbidden({ hostname }: URL, access: GatewayAccess): boolean {
    // Constraint: a public file never comes from an internal host; loopback only in a loopback (test) setup.
    const isTestSetup =
      isLoopbackHost(new URL(this.config.gatewayUrl).hostname) &&
      isLoopbackHost(hostname);

    return (
      access === GatewayAccess.Public &&
      isInternalHost(hostname) &&
      !isTestSetup
    );
  }

  private isTokenNeeded(access: GatewayAccess): boolean {
    return access !== GatewayAccess.Public && this.config.key === undefined;
  }

  private requestFor(
    call: GatewayCall,
    bearer: string | undefined,
  ): Request | undefined {
    const { body, access } = call;

    const url = this.urlFor(call);
    const isPublic = access === GatewayAccess.Public;

    // Constraint: with no credential the gateway is not called at all.
    if (this.isForbidden(url, access) || (!isPublic && bearer === undefined)) {
      return undefined;
    }

    const sent = body === undefined ? HTTP_METHOD.get : HTTP_METHOD.post;

    return new Request(url, {
      method: call.method ?? sent,
      headers: this.headersFor(call, bearer),
      body: body ?? null,
      redirect: GATEWAY_REDIRECT,
    });
  }

  private textOf(response: Response, { access }: GatewayCall): Promise<string> {
    // Constraint: a public file over discoveryMaxBytes errors the read, so a truncated body is never kept.
    return access === GatewayAccess.Public
      ? new Response(
          cappedBody(response.body, this.config.discoveryMaxBytes),
        ).text()
      : response.text();
  }

  private headersFor(
    { body, etag, access }: GatewayCall,
    bearer: string | undefined,
  ): Headers {
    const headers = new Headers({ [HEADER.edge]: this.config.edgeHeader });

    if (access !== GatewayAccess.Public) {
      headers.set(HEADER.authorization, `${AUTH_SCHEME} ${String(bearer)}`);
    }

    if (this.token && this.isTokenNeeded(access)) {
      headers.set(HEADER.installation, this.token.installation);
    }

    if (etag !== undefined) {
      headers.set(HEADER.ifNoneMatch, etag);
    }

    if (body !== undefined) {
      headers.set(HEADER.contentType, MEDIA_TYPE.json);
    }

    return headers;
  }
}
