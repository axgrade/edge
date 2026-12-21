import { type EdgeManifest, HEADER, ROOT_PATH } from '../contract.js';
import {
  ROOT_DISCOVERY_FILE_PATHS,
  WELL_KNOWN_DISCOVERY_PREFIX,
} from '../discovery-paths.js';
import { AgentClass } from '../enums/agent-class.enum.js';
import { AgentLevel } from '../enums/agent-level.enum.js';
import { RepresentationFormat } from '../enums/representation-format.enum.js';
import { prefersMarkdown } from './accept.js';
import type { AgentClassification } from './classify-agent.js';
import { headerText } from './headers.js';
import { sha256Hex, isUnderPrefix, requestPathOf } from './request-path.js';

export interface Negotiation {
  htmlPath: string;
  pathHash: string;
  format: RepresentationFormat;
  classification: AgentClassification;
  // Constraint: only a path listed in pathHashes is known to have a representation; a prefix approves the negotiation only.
  isListed: boolean;
}

export interface NegotiationInput {
  manifest: EdgeManifest;
  classify: () => Promise<AgentClassification>;
}

export async function negotiate(
  request: Request,
  { manifest, classify }: NegotiationInput,
): Promise<Negotiation | undefined> {
  const { htmlPath, isMarkdownTwin } = requestPathOf(new URL(request.url));
  const pathHash = await sha256Hex(htmlPath);

  const isListed = manifest.pathHashes.includes(pathHash);

  if (
    !isListed &&
    !manifest.approvedPrefixes.some((prefix) => isUnderPrefix(htmlPath, prefix))
  ) {
    return undefined;
  }

  // Order: only an approved path is classified, so other requests never wait for the operator directory.
  const classification = await classify();

  // Constraint: ADR-287 — agent_browser is never opted in, whatever the manifest lists.
  const isOptedIn =
    classification.level !== AgentLevel.None &&
    classification.agentClass !== AgentClass.AgentBrowser &&
    manifest.classifiedAgentOptIn.includes(classification.agentClass);

  const accept = headerText(request.headers, HEADER.accept);

  const format =
    isMarkdownTwin || isOptedIn || prefersMarkdown(accept)
      ? RepresentationFormat.Markdown
      : RepresentationFormat.Html;

  return { htmlPath, pathHash, format, classification, isListed };
}

export function isAgentVisit({ format, classification }: Negotiation): boolean {
  // Constraint: a person reading html is not an agent visit; a markdown request always is.
  return (
    format === RepresentationFormat.Markdown ||
    classification.level !== AgentLevel.None
  );
}

export function isHomeMarkdownRequest(request: Request): boolean {
  // Constraint: the q-aware rule every approved page uses; a person's browser never ranks markdown above html.
  return (
    new URL(request.url).pathname === ROOT_PATH &&
    prefersMarkdown(headerText(request.headers, HEADER.accept))
  );
}

export function isAgentOnlyRequest(request: Request): boolean {
  // Constraint: a browser never asks for these, so waiting on them never delays a person.
  const url = new URL(request.url);

  return (
    requestPathOf(url).isMarkdownTwin ||
    ROOT_DISCOVERY_FILE_PATHS.some((path) => path === url.pathname) ||
    url.pathname.startsWith(WELL_KNOWN_DISCOVERY_PREFIX) ||
    prefersMarkdown(headerText(request.headers, HEADER.accept))
  );
}
