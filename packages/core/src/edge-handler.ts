import type { AgentClassifier } from './agent-classifier.js';
import { ANSWERED_METHODS, ROOT_PATH, VARY_VALUE } from './contract.js';
import {
  alternateFor,
  type EdgeDecision,
  passThrough,
  responseFor,
} from './decision.js';
import type {
  DiscoveryResponder,
  DiscoveryTarget,
} from './discovery-responder.js';
import { DecisionKind } from './enums/decision-kind.enum.js';
import { PassThroughReason } from './enums/pass-through-reason.enum.js';
import { RepresentationFormat } from './enums/representation-format.enum.js';
import type { ManifestStore } from './manifest-store.js';
import type { MarkdownResponder } from './markdown-responder.js';
import type { McpProxy } from './mcp-proxy.js';
import type { EdgeContext } from './ports.js';
import type { ProbeResponder } from './probe-responder.js';
import type { VisitTelemetry } from './visit-telemetry.js';
import { type AnnouncedPage, headLinksOf } from './web/head-links.js';
import { isMcpRequest } from './web/mcp-relay.js';
import { isAgentOnlyRequest, negotiate } from './web/negotiate.js';
import { homeLinksOf } from './web/responses.js';

export interface EdgeHandlerDeps {
  manifests: ManifestStore;
  probe: ProbeResponder;
  discovery: DiscoveryResponder;
  markdown: MarkdownResponder;
  mcp: McpProxy;
  telemetry: VisitTelemetry;
  classifier: AgentClassifier;
}

// Constraint: an unapproved page reaches the head links only as the home, which has no listed path of its own.
const HOME_PAGE: AnnouncedPage = { htmlPath: ROOT_PATH, isListed: false };

export class EdgeHandler {
  constructor(private readonly deps: EdgeHandlerDeps) {}

  async handle(request: Request, context: EdgeContext): Promise<Response> {
    // Constraint: ADR-133 — only GET and HEAD are answered, and /mcp, relayed whole to the manifest's MCP server.
    if (!ANSWERED_METHODS.has(request.method) && !isMcpRequest(request)) {
      return context.next(request);
    }

    let decision: EdgeDecision;

    try {
      decision = await this.decide(request, context);
    } catch {
      // Constraint: never break the customer's site; an unexpected error passes through.
      decision = passThrough(PassThroughReason.Unexpected);
    }

    const response = await responseFor(decision, { request, context });

    this.deps.telemetry.afterResponse({
      visit: decision.visit,
      status: response.status,
      context,
    });

    return response;
  }

  private async decide(
    request: Request,
    context: EdgeContext,
  ): Promise<EdgeDecision> {
    const probe = await this.deps.probe.answer(request);

    if (probe !== undefined) {
      return probe;
    }

    const manifest = await this.deps.manifests.read(
      context,
      isAgentOnlyRequest(request),
    );

    if (manifest === undefined) {
      return passThrough(PassThroughReason.NoManifest);
    }

    if (isMcpRequest(request)) {
      return this.deps.mcp.answer(request, { manifest, context });
    }

    const file = await this.deps.discovery.answer(request, {
      manifest,
      context,
    });

    return file ?? this.currentPageAnswer(request, { manifest, context });
  }

  private async currentPageAnswer(
    request: Request,
    { manifest, context }: DiscoveryTarget,
  ): Promise<EdgeDecision> {
    const answer = await this.pageAnswer(request, { manifest, context });

    if (
      answer.kind !== DecisionKind.PassThrough ||
      answer.reason !== PassThroughReason.OutdatedManifest
    ) {
      return answer;
    }

    const newer = await this.deps.manifests.replace(manifest, context);

    // Constraint: one retry per request, decided again from the new manifest, which may no longer approve the path.
    return newer === undefined
      ? answer
      : this.pageAnswer(request, { manifest: newer, context });
  }

  private async pageAnswer(
    request: Request,
    { manifest, context }: DiscoveryTarget,
  ): Promise<EdgeDecision> {
    const negotiation = await negotiate(request, {
      manifest,
      classify: () =>
        this.deps.classifier.classify(request, { manifest, context }),
    });

    if (negotiation?.format === RepresentationFormat.Markdown) {
      return this.deps.markdown.answer(request, {
        manifest,
        negotiation,
        context,
      });
    }

    // Constraint: RFC 8288 — the home points agents at the discovery files the manifest serves.
    const homeLinks =
      new URL(request.url).pathname === ROOT_PATH ? homeLinksOf(manifest) : [];

    const head = headLinksOf(manifest, negotiation ?? HOME_PAGE);

    if (negotiation === undefined) {
      return homeLinks.length > 0
        ? {
            kind: DecisionKind.Alternate,
            links: homeLinks,
            head,
            vary: VARY_VALUE,
          }
        : passThrough(PassThroughReason.NotApproved);
    }

    // Constraint: only a page of an approved path loads the WebMCP script; every other page stays byte for byte.
    return alternateFor(negotiation, {
      homeLinks,
      head: [...head, ...this.deps.discovery.headScripts(manifest)],
    });
  }
}
