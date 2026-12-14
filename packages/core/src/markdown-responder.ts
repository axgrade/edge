import { type EdgeManifest } from './contract.js';
import { type EdgeDecision, passThrough } from './decision.js';
import { DecisionKind } from './enums/decision-kind.enum.js';
import { PassThroughReason } from './enums/pass-through-reason.enum.js';
import { VisitOutcome } from './enums/visit-outcome.enum.js';
import { type RepresentationLoader } from './representation-loader.js';
import { type VisitTelemetry } from './visit-telemetry.js';
import { type Negotiation } from './web/negotiate.js';
import { markdownResponse } from './web/responses.js';

export interface MarkdownResponderDeps {
  representations: RepresentationLoader;
  telemetry: VisitTelemetry;
}

export interface MarkdownTarget {
  manifest: EdgeManifest;
  negotiation: Negotiation;
}

export class MarkdownResponder {
  constructor(private readonly deps: MarkdownResponderDeps) {}

  async answer(
    request: Request,
    { manifest, negotiation }: MarkdownTarget,
  ): Promise<EdgeDecision> {
    const { representations, telemetry } = this.deps;
    const { htmlPath } = negotiation;

    const representation = await representations.load({
      manifest,
      host: new URL(request.url).host,
      htmlPath,
    });

    if (representation === undefined) {
      telemetry.record(negotiation, VisitOutcome.Fallback);

      return passThrough(PassThroughReason.NoRepresentation);
    }

    const { markdown, isCached } = representation;
    const generation = manifest.generationId;

    telemetry.record(
      negotiation,
      isCached ? VisitOutcome.Cached : VisitOutcome.Served,
    );

    return {
      kind: DecisionKind.Respond,
      response: markdownResponse({ request, markdown, generation, htmlPath }),
    };
  }
}
