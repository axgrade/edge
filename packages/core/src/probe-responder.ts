import {
  GATEWAY_PATH,
  HEADER,
  PROBE_CACHE_CONTROL,
  PROBE_PATH,
} from './contract.js';
import { type EdgeDecision, passThrough } from './decision.js';
import { DecisionKind } from './enums/decision-kind.enum.js';
import { GatewayAccess } from './enums/gateway-access.enum.js';
import { PassThroughReason } from './enums/pass-through-reason.enum.js';
import type { GatewayClient } from './gateway-client.js';
import type { EdgeConfig } from './options.js';

export interface ProbeResponderDeps {
  config: EdgeConfig;
  gateway: GatewayClient;
}

export class ProbeResponder {
  constructor(private readonly deps: ProbeResponderDeps) {}

  async answer(request: Request): Promise<EdgeDecision | undefined> {
    const url = new URL(request.url);
    const nonce = PROBE_PATH.exec(url.pathname)?.groups?.['nonce'];

    if (nonce === undefined) {
      return undefined;
    }

    const reply = await this.forward(url.host, nonce);

    if (reply === undefined) {
      return passThrough(PassThroughReason.ProbeRefused);
    }

    return {
      kind: DecisionKind.Respond,
      response: new Response(reply, {
        headers: { [HEADER.cacheControl]: PROBE_CACHE_CONTROL },
      }),
    };
  }

  private async forward(
    host: string,
    nonce: string,
  ): Promise<string | undefined> {
    const { gateway, config } = this.deps;

    // Constraint: AXG-588 — the gateway checks nonce, credential and host; a revoked credential is not forwarded.
    if (gateway.isRevoked()) {
      return undefined;
    }

    const reply = await gateway.call({
      route: GATEWAY_PATH.probe + nonce,
      query: { host },
      timeoutMs: config.gatewayTimeoutMs,
      access: GatewayAccess.Credential,
    });

    return reply?.ok ? reply.text : undefined;
  }
}
