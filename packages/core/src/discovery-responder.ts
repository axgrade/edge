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
import { type EdgeConfig } from './options.js';
import type { EdgeContext } from './ports.js';
import { type HeadScript } from './web/head-links.js';
import { isHomeMarkdownRequest, isOurLlmsTxtRequest } from './web/negotiate.js';
import {
  bodyBytesOf,
  type DiscoveryFile,
  discoveryResponse,
  replacing,
} from './web/responses.js';
import { type VisitRecord } from './web/visit-event.js';
import { waitAtMost } from './web/wait.js';
import { isWebMcpScript } from './web/web-mcp.js';

export interface DiscoveryResponderDeps {
  config: EdgeConfig;
  files: DiscoveryFiles;
  classifier: AgentClassifier;
  origins: DiscoveryOrigins;
}

export interface DiscoveryTarget {
  manifest: EdgeManifest;
  context: EdgeContext;
}

interface ServedDiscovery {
  target: DiscoveryTarget;
  file: DiscoveryFile;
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

    const isOurs = await this.isOurs(request, early);

    const origin =
      entry === undefined || isOurs ? undefined : await context.next(request);

    const file =
      entry &&
      (await replacing(
        origin,
        () => early ?? this.deps.files.load(entry, target),
      ));

    // Constraint: any request may carry a new manifest or a due interval to the report.
    this.deps.origins.observe(
      { host: hostname, files: manifest.files, context },
      entry === undefined || isHomeMarkdown
        ? undefined
        : {
            path: entry.path,
            originStatus: origin?.status,
            isServed: file !== undefined,
          },
    );

    return file === undefined
      ? origin && { kind: DecisionKind.Respond, response: origin }
      : {
          kind: DecisionKind.Respond,
          response: discoveryResponse(request, { ...file, isHomeMarkdown }),
          visit: await this.visitOf(request, { target, file }),
        };
  }

  headScripts({ files }: EdgeManifest): HeadScript[] {
    const script = files.find(({ path }) => isWebMcpScript(path));

    // Constraint: a path the origin is known to answer itself would run the origin's file (an app's html fallback) as script.
    return script === undefined || this.deps.origins.owns(script.path)
      ? []
      : [{ src: script.path }];
  }

  private async isOurs(
    request: Request,
    early: Promise<DiscoveryFile | undefined> | undefined,
  ): Promise<boolean> {
    // Constraint: the home asked for markdown is never sent to the origin, whose home is html. Neither is
    // /llms.txt once ours is here; late or failed, it goes on like any other file and the download continues.
    return (
      isHomeMarkdownRequest(request) ||
      (isOurLlmsTxtRequest(request) &&
        (await waitAtMost(early, this.deps.config.manifestWaitMs)) !==
          undefined)
    );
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
    { target, file }: ServedDiscovery,
  ): Promise<VisitRecord | undefined> {
    const { pathname } = new URL(request.url);

    // Constraint: every browser loads the page's script; it is no agent visit, and counting it would bill people.
    return isWebMcpScript(pathname)
      ? undefined
      : {
          htmlPath: pathname,
          classification: await this.deps.classifier.classify(request, target),
          representation: AgentVisitRepresentation.File,
          bytes: bodyBytesOf(request, file.body),
        };
  }
}
