import type { EdgeManifest } from './contract.js';
import { type EdgeDecision, passThrough } from './decision.js';
import { AgentVisitRepresentation } from './enums/agent-visit-representation.enum.js';
import { DecisionKind } from './enums/decision-kind.enum.js';
import { PassThroughReason } from './enums/pass-through-reason.enum.js';
import type { EdgeContext } from './ports.js';
import type { RepresentationLoader } from './representation-loader.js';
import type { StepAside } from './step-aside.js';
import type { Negotiation } from './web/negotiate.js';
import { bodyBytesOf, markdownResponse } from './web/responses.js';
import type { VisitRecord } from './web/visit-event.js';

export interface MarkdownResponderDeps {
  representations: RepresentationLoader;
  stepAside: StepAside;
}

export interface MarkdownTarget {
  manifest: EdgeManifest;
  negotiation: Negotiation;
  context: EdgeContext;
}

export class MarkdownResponder {
  constructor(private readonly deps: MarkdownResponderDeps) {}

  async answer(
    request: Request,
    { manifest, negotiation, context }: MarkdownTarget,
  ): Promise<EdgeDecision> {
    const { htmlPath, pathHash, classification, vary, contentType } =
      negotiation;

    const fallback: VisitRecord = {
      htmlPath,
      classification,
      representation: AgentVisitRepresentation.Origin,
      bytes: 0,
    };

    // Constraint: ADR-380 — while the quota is used up, agents get the origin and the visit still counts.
    if (this.deps.stepAside.isActive()) {
      return passThrough(PassThroughReason.QuotaExhausted, fallback);
    }

    const loaded = await this.deps.representations.load({
      manifest,
      host: new URL(request.url).host,
      htmlPath,
      pathHash,
      context,
    });

    const { markdown, isManifestOutdated } = loaded;

    if (markdown === undefined) {
      return passThrough(
        isManifestOutdated
          ? PassThroughReason.OutdatedManifest
          : PassThroughReason.NoRepresentation,
        fallback,
      );
    }

    const response = markdownResponse({
      request,
      markdown,
      generation: manifest.generationId,
      htmlPath,
      vary,
      contentType,
    });

    return {
      kind: DecisionKind.Respond,
      response,
      visit: {
        ...fallback,
        representation: AgentVisitRepresentation.Markdown,
        bytes: response.body ? bodyBytesOf(request, markdown) : 0,
      },
    };
  }
}
