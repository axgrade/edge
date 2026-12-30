import {
  GATEWAY_PATH,
  HEADER,
  PROBE_CACHE_CONTROL,
  PROBE_PATH,
} from './contract.js';
import { type EdgeDecision, passThrough } from './decision.js';
import { DecisionKind } from './enums/decision-kind.enum.js';
import { GatewayAccess } from './enums/gateway-access.enum.js';
import type { GatewayClient } from './gateway-client.js';
import type { ManifestStore } from './manifest-store.js';
import type { EdgeConfig } from './options.js';

export interface ProbeResponderDeps {
  config: EdgeConfig;
  gateway: GatewayClient;
  manifests: ManifestStore;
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
      return passThrough();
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
    const { gateway, config, manifests } = this.deps;
    const isKeyless = config.key === undefined;

    // Constraint: AXG-588 — the gateway checks nonce, credential and host; a revoked key is not forwarded.
    // Without a key the gateway refuses the manifest until this very probe connects the installation, so it always goes.
    if (gateway.isRevoked() && !isKeyless) {
      return undefined;
    }

    const reply = await gateway.call({
      route: GATEWAY_PATH.probe + nonce,
      query: { host },
      timeoutMs: config.gatewayTimeoutMs,
      access: GatewayAccess.Credential,
    });

    if (!reply?.ok) {
      return undefined;
    }

    // Order: the gateway connects the installation once it reads our answer, so the next request asks for the manifest, not this one.
    if (isKeyless) {
      manifests.forget();
    }

    return reply.text;
  }
}
