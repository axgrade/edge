import {
  type InstallationIdentity,
  type IssuedToken,
  parseIssuedToken,
} from '@axgrade/edge-core';
import {
  TOKEN_AUDIENCE,
  TOKEN_EXCHANGE_HEADERS,
  TOKEN_EXCHANGE_METHOD,
  TOKEN_EXCHANGE_REDIRECT,
  TOKEN_EXCHANGE_TIMEOUT_MS,
  TOKEN_EXCHANGE_URL,
} from './contract.js';
import { platformTokenOf } from './platform-token.js';

export class VercelIdentity implements InstallationIdentity {
  private platformToken: string | undefined;

  constructor(readonly installation: string) {}

  observe(request: Request): void {
    // Constraint: the token belongs to the deployment, not to the visitor, and Vercel renews it; the latest one is kept.
    this.platformToken = platformTokenOf(request) ?? this.platformToken;
  }

  async issueToken(): Promise<IssuedToken | undefined> {
    const token = this.platformToken;

    if (!token) {
      return undefined;
    }

    const response = await fetch(TOKEN_EXCHANGE_URL, {
      method: TOKEN_EXCHANGE_METHOD,
      headers: TOKEN_EXCHANGE_HEADERS,
      body: JSON.stringify({ token, aud: TOKEN_AUDIENCE }),
      redirect: TOKEN_EXCHANGE_REDIRECT,
      signal: AbortSignal.timeout(TOKEN_EXCHANGE_TIMEOUT_MS),
    });

    const issued = response.ok
      ? parseIssuedToken(await response.text())
      : undefined;

    // Constraint: the deployment's own token never goes to AxGrade, not even if the exchange echoed it.
    return issued?.token === token ? undefined : issued;
  }
}
