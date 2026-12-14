import { type EdgeManifest, HEADER } from '../contract.js';
import { AgentLevel } from '../enums/agent-level.enum.js';
import { RepresentationFormat } from '../enums/representation-format.enum.js';
import { prefersMarkdown } from './accept.js';
import { type AgentClassification, classifyAgent } from './classify-agent.js';
import { headerText } from './headers.js';
import { sha256Hex, isUnderPrefix, requestPathOf } from './request-path.js';

export interface Negotiation {
  htmlPath: string;
  pathHash: string;
  format: RepresentationFormat;
  classification: AgentClassification;
}

export async function negotiate(
  request: Request,
  manifest: EdgeManifest,
): Promise<Negotiation | undefined> {
  const { htmlPath, isMarkdownTwin } = requestPathOf(new URL(request.url));
  const pathHash = await sha256Hex(htmlPath);

  const isApproved =
    manifest.pathHashes.includes(pathHash) ||
    manifest.approvedPrefixes.some((prefix) => isUnderPrefix(htmlPath, prefix));

  if (!isApproved) {
    return undefined;
  }

  const classification = classifyAgent(request.headers);

  const isOptedIn =
    classification.level !== AgentLevel.None &&
    manifest.classifiedAgentOptIn.includes(classification.agentClass);

  const accept = headerText(request.headers, HEADER.accept);

  const format =
    isMarkdownTwin || isOptedIn || prefersMarkdown(accept)
      ? RepresentationFormat.Markdown
      : RepresentationFormat.Html;

  return { htmlPath, pathHash, format, classification };
}

export function isAgentVisit({ format, classification }: Negotiation): boolean {
  // Constraint: a person reading html is not an agent visit; a markdown request always is.
  return (
    format === RepresentationFormat.Markdown ||
    classification.level !== AgentLevel.None
  );
}
