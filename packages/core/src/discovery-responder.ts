import type { AgentClassifier } from './agent-classifier.js';
import {
  type DiscoveryFileEntry,
  type EdgeManifest,
  MARKDOWN_TWIN,
} from './contract.js';
import type { Respond } from './decision.js';
import type { DiscoveryFiles } from './discovery-files.js';
import type { DiscoveryOrigins } from './discovery-origins.js';
import { AgentVisitRepresentation } from './enums/agent-visit-representation.enum.js';
import { DecisionKind } from './enums/decision-kind.enum.js';
import type { EdgeContext } from './ports.js';
import { isHomeMarkdownRequest } from './web/negotiate.js';
import {
  bodyBytesOf,
  type DiscoveryFile,
  discoveryResponse,
  replacing,
} from './web/responses.js';
import { type VisitRecord } from './web/visit-event.js';

export interface DiscoveryResponderDeps {
  files: DiscoveryFiles;
  classifier: AgentClassifier;
  origins: DiscoveryOrigins;
}

export interface DiscoveryTarget {
  manifest: EdgeManifest;
  context: EdgeContext;
}

export class DiscoveryResponder {
  constructor(private readonly deps: DiscoveryResponderDeps) {}

  async answer(
    request: Request,
    target: DiscoveryTarget,
  ): Promise<Respond | undefined> {
    const { manifest, context } = target;

    const isHomeMarkdown = isHomeMarkdownRequest(request);
    const { hostname, pathname } = new URL(request.url);

    // Constraint: the home asked for markdown is served the /index.md file.
    const entry = manifest.files.find(
      ({ path }) => path === (isHomeMarkdown ? MARKDOWN_TWIN.root : pathname),
    );

    const early = entry && this.earlyLoad(entry, target);

    // Constraint: the home asked for markdown is never sent to the origin, whose home is html.
    const origin =
      entry === undefined || isHomeMarkdown
        ? undefined
        : await context.next(request);

    const file =
      entry &&
      (await replacing(
        origin,
        () => early ?? this.deps.files.load(entry, target),
      ));

    // Constraint: any request may carry a new manifest or a due interval to the report.
    this.deps.origins.observe(
      { host: hostname, files: manifest.files, context },
      entry &&
        origin && {
          path: entry.path,
          originStatus: origin.status,
          isServed: file !== undefined,
        },
    );

    return file === undefined
      ? origin && { kind: DecisionKind.Respond, response: origin }
      : {
          kind: DecisionKind.Respond,
          response: discoveryResponse(request, { ...file, isHomeMarkdown }),
          visit: {
            ...(await this.visitOf(request, target)),
            bytes: bodyBytesOf(request, file.body),
          },
        };
  }

  private earlyLoad(
    entry: DiscoveryFileEntry,
    target: DiscoveryTarget,
  ): Promise<DiscoveryFile | undefined> | undefined {
    // Order: our file loads while the origin answers, so a cold start waits for the slower of the two, not both;
    // a path the origin is known to own waits for its answer, and an unknown one costs a download per validity.
    return this.deps.origins.owns(entry.path)
      ? undefined
      : this.deps.files.load(entry, target);
  }

  private async visitOf(
    request: Request,
    target: DiscoveryTarget,
  ): Promise<VisitRecord> {
    return {
      htmlPath: new URL(request.url).pathname,
      classification: await this.deps.classifier.classify(request, target),
      representation: AgentVisitRepresentation.File,
      bytes: 0,
    };
  }
}
