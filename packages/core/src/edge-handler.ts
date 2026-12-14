import {
  GATEWAY_PATH,
  HEADER,
  PROBE_CACHE_CONTROL,
  PROBE_PATH,
  type EdgeManifest,
} from './contract.js';
import { type GatewayClient } from './gateway-client.js';
import { type ManifestStore } from './manifest-store.js';
import { type EdgeConfig } from './options.js';
import { type EdgeContext } from './ports.js';
import { type RepresentationLoader } from './representation-loader.js';
import { type AgentVisit, type VisitTelemetry } from './visit-telemetry.js';
import { negotiate, type Negotiation } from './web/negotiate.js';
import { markdownResponse, withAlternateLink } from './web/responses.js';

export interface EdgeHandlerDeps {
  config: EdgeConfig;
  gateway: GatewayClient;
  manifests: ManifestStore;
  representations: RepresentationLoader;
  telemetry: VisitTelemetry;
}

export const PASS_THROUGH_REASON = {
  probeRefused: 'probe-refused',
  noManifest: 'manifest-unavailable',
  notApproved: 'path-not-approved',
  noRepresentation: 'representation-unavailable',
  unexpected: 'unexpected-error',
} as const;

export interface PassThrough {
  kind: 'passthrough';
  reason: (typeof PASS_THROUGH_REASON)[keyof typeof PASS_THROUGH_REASON];
}

export interface Respond {
  kind: 'respond';
  response: Response;
}

export interface Alternate {
  kind: 'alternate';
  htmlPath: string;
}

export type EdgeDecision = PassThrough | Respond | Alternate;

interface MarkdownTarget {
  manifest: EdgeManifest;
  negotiation: Negotiation;
}

interface Exchange {
  request: Request;
  context: EdgeContext;
}

// Constraint: ADR-133 — only GET and HEAD are ever answered by the adapter.
const ANSWERED_METHODS = new Set(['GET', 'HEAD']);

export class EdgeHandler {
  constructor(private readonly deps: EdgeHandlerDeps) {}

  async handle(request: Request, context: EdgeContext): Promise<Response> {
    if (!ANSWERED_METHODS.has(request.method)) {
      return context.next(request);
    }

    let decision: EdgeDecision;

    try {
      decision = await this.decide(request, context);
    } catch {
      // Constraint: never break the customer's site; an unexpected error passes through.
      decision = {
        kind: 'passthrough',
        reason: PASS_THROUGH_REASON.unexpected,
      };
    }

    const response = await this.respond(decision, { request, context });

    this.deps.telemetry.flushAfter(context);

    return response;
  }

  private async decide(
    request: Request,
    context: EdgeContext,
  ): Promise<EdgeDecision> {
    const nonce = PROBE_PATH.exec(new URL(request.url).pathname)?.groups?.[
      'nonce'
    ];

    if (nonce !== undefined) {
      return this.forwardProbe(request, nonce);
    }

    const manifest = await this.deps.manifests.read(context);

    if (manifest === undefined) {
      return { kind: 'passthrough', reason: PASS_THROUGH_REASON.noManifest };
    }

    const negotiation = await negotiate(request, manifest);

    if (negotiation === undefined) {
      return { kind: 'passthrough', reason: PASS_THROUGH_REASON.notApproved };
    }

    return negotiation.format === 'html'
      ? this.alternate(negotiation)
      : this.serveMarkdown(request, { manifest, negotiation });
  }

  private async forwardProbe(
    request: Request,
    nonce: string,
  ): Promise<EdgeDecision> {
    const { gateway, config } = this.deps;
    const query = new URLSearchParams({ host: new URL(request.url).host });
    // Constraint: AXG-588 — the gateway checks nonce, credential and host; a revoked credential is not forwarded.
    const reply = gateway.isRevoked()
      ? undefined
      : await gateway.call({
          path: `${GATEWAY_PATH.probe}${nonce}?${query.toString()}`,
          timeoutMs: config.gatewayTimeoutMs,
        });

    if (reply === undefined) {
      return { kind: 'passthrough', reason: PASS_THROUGH_REASON.probeRefused };
    }

    const response = new Response(reply.text, {
      headers: { [HEADER.cacheControl]: PROBE_CACHE_CONTROL },
    });

    return { kind: 'respond', response };
  }

  private alternate(negotiation: Negotiation): EdgeDecision {
    this.record(negotiation, 'served');

    return { kind: 'alternate', htmlPath: negotiation.htmlPath };
  }

  private async serveMarkdown(
    request: Request,
    { manifest, negotiation }: MarkdownTarget,
  ): Promise<EdgeDecision> {
    const { htmlPath } = negotiation;
    const representation = await this.deps.representations.load({
      manifest,
      host: new URL(request.url).host,
      htmlPath,
    });

    if (representation === undefined) {
      this.record(negotiation, 'fallback');

      return {
        kind: 'passthrough',
        reason: PASS_THROUGH_REASON.noRepresentation,
      };
    }

    const { markdown, isCached } = representation;

    this.record(negotiation, isCached ? 'cached' : 'served');

    return {
      kind: 'respond',
      response: markdownResponse({
        request,
        markdown,
        generation: manifest.generationId,
        htmlPath,
      }),
    };
  }

  private record(
    negotiation: Negotiation,
    outcome: AgentVisit['outcome'],
  ): void {
    const { pathHash, format, classification } = negotiation;

    // Order: a person reading html is not an agent visit; markdown requests always are.
    if (format === 'html' && classification.level === 'none') {
      return;
    }

    this.deps.telemetry.record({
      pathHash,
      format,
      outcome,
      ...classification,
    });
  }

  private async respond(
    decision: EdgeDecision,
    { request, context }: Exchange,
  ): Promise<Response> {
    switch (decision.kind) {
      case 'passthrough':
        return context.next(request);
      case 'respond':
        return decision.response;
      case 'alternate':
        return withAlternateLink(
          await context.next(request),
          decision.htmlPath,
        );
    }
  }
}
