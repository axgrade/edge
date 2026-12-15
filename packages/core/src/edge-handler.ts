import { type AgentClassifier } from './agent-classifier.js';
import { ANSWERED_METHODS } from './contract.js';
import {
  alternateFor,
  type EdgeDecision,
  passThrough,
  responseFor,
} from './decision.js';
import {
  type DiscoveryResponder,
  type DiscoveryTarget,
} from './discovery-responder.js';
import { PassThroughReason } from './enums/pass-through-reason.enum.js';
import { RepresentationFormat } from './enums/representation-format.enum.js';
import { type ManifestStore } from './manifest-store.js';
import { type MarkdownResponder } from './markdown-responder.js';
import { type EdgeContext } from './ports.js';
import { type ProbeResponder } from './probe-responder.js';
import { type VisitTelemetry } from './visit-telemetry.js';
import { negotiate } from './web/negotiate.js';

export interface EdgeHandlerDeps {
  manifests: ManifestStore;
  probe: ProbeResponder;
  discovery: DiscoveryResponder;
  markdown: MarkdownResponder;
  telemetry: VisitTelemetry;
  classifier: AgentClassifier;
}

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

    const manifest = await this.deps.manifests.read(context);

    if (manifest === undefined) {
      return passThrough(PassThroughReason.NoManifest);
    }

    const file = await this.deps.discovery.answer(request, {
      manifest,
      context,
    });

    return file ?? this.pageAnswer(request, { manifest, context });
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

    if (negotiation === undefined) {
      return passThrough(PassThroughReason.NotApproved);
    }

    return negotiation.format === RepresentationFormat.Html
      ? alternateFor(negotiation)
      : this.deps.markdown.answer(request, {
          manifest,
          negotiation,
          context,
        });
  }
}
