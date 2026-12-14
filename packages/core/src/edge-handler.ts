import { ANSWERED_METHODS } from './contract.js';
import { type EdgeDecision, passThrough, responseFor } from './decision.js';
import { DecisionKind } from './enums/decision-kind.enum.js';
import { PassThroughReason } from './enums/pass-through-reason.enum.js';
import { RepresentationFormat } from './enums/representation-format.enum.js';
import { VisitOutcome } from './enums/visit-outcome.enum.js';
import { type ManifestStore } from './manifest-store.js';
import { type MarkdownResponder } from './markdown-responder.js';
import { type EdgeContext } from './ports.js';
import { type ProbeResponder } from './probe-responder.js';
import { type VisitTelemetry } from './visit-telemetry.js';
import { negotiate, type Negotiation } from './web/negotiate.js';

export interface EdgeHandlerDeps {
  manifests: ManifestStore;
  probe: ProbeResponder;
  markdown: MarkdownResponder;
  telemetry: VisitTelemetry;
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

    this.deps.telemetry.flushAfter(context);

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

    const negotiation = await negotiate(request, manifest);

    if (negotiation === undefined) {
      return passThrough(PassThroughReason.NotApproved);
    }

    return negotiation.format === RepresentationFormat.Html
      ? this.alternate(negotiation)
      : this.deps.markdown.answer(request, { manifest, negotiation });
  }

  private alternate(negotiation: Negotiation): EdgeDecision {
    this.deps.telemetry.record(negotiation, VisitOutcome.Served);

    return { kind: DecisionKind.Alternate, htmlPath: negotiation.htmlPath };
  }
}
