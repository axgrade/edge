import { AUTH_SCHEME, HEADER, HTTP_METHOD, MEDIA_TYPE } from './contract.js';
import { GatewayAccess } from './enums/gateway-access.enum.js';
import { type EdgeConfig } from './options.js';

export interface GatewayCall {
  route: string;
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

  constructor(private readonly config: EdgeConfig) {}

  async call(call: GatewayCall): Promise<GatewayReply | undefined> {
    try {
      const response = await this.config.fetch(this.requestFor(call));
      const { status, headers } = response;

      // Constraint: ADR-287 §5 — a 401 means the credential was revoked.
      this.revoked ||=
        status === 401 && call.access === GatewayAccess.Revocable;

      const ok = response.ok || status === 304;

      return { status, ok, headers, text: await response.text() };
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

  private requestFor(call: GatewayCall): Request {
    const { route, query, timeoutMs, body, access } = call;

    // Constraint: a public file comes with its absolute URL in the manifest; keyed routes live under gatewayUrl.
    const url = new URL(
      access === GatewayAccess.Public ? route : this.config.gatewayUrl + route,
    );

    url.search = new URLSearchParams(query).toString();

    return new Request(url, {
      method: body === undefined ? HTTP_METHOD.get : HTTP_METHOD.post,
      headers: this.headersFor(call),
      body: body ?? null,
      signal: AbortSignal.timeout(timeoutMs),
    });
  }

  private headersFor({ body, etag, access }: GatewayCall): Headers {
    const { key, edgeHeader } = this.config;
    const headers = new Headers({ [HEADER.edge]: edgeHeader });

    if (access !== GatewayAccess.Public) {
      headers.set(HEADER.authorization, `${AUTH_SCHEME} ${key}`);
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
