import { AUTH_SCHEME, HEADER, MEDIA_TYPE } from './contract.js';
import { type EdgeConfig } from './options.js';

export interface GatewayCall {
  path: string;
  timeoutMs: number;
  body?: string;
}

export interface GatewayReply {
  headers: Headers;
  text: string;
}

export class GatewayClient {
  private revoked = false;

  constructor(private readonly config: EdgeConfig) {}

  async call(call: GatewayCall): Promise<GatewayReply | undefined> {
    try {
      const response = await this.config.fetch(this.requestFor(call));

      // Constraint: ADR-287 §5 — a 401 means the credential was revoked.
      this.revoked ||= response.status === 401;

      // Constraint: ADR-287 §5 — any answer but 200 means pass-through.
      if (response.status !== 200) {
        await response.body?.cancel();

        return undefined;
      }

      return { headers: response.headers, text: await response.text() };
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

  private requestFor({ path, timeoutMs, body }: GatewayCall): Request {
    const { gatewayUrl, credential, edgeHeader } = this.config;
    const headers = new Headers({
      [HEADER.authorization]: `${AUTH_SCHEME} ${credential}`,
      [HEADER.edge]: edgeHeader,
    });

    if (body !== undefined) {
      headers.set(HEADER.contentType, MEDIA_TYPE.json);
    }

    return new Request(gatewayUrl + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers,
      body: body ?? null,
      signal: AbortSignal.timeout(timeoutMs),
    });
  }
}
