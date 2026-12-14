import { type EdgeManifest, HEADER } from '../contract.js';
import { prefersMarkdown } from './accept.js';
import { type AgentClassification, classifyAgent } from './classify-agent.js';
import { hashPath, isUnderPrefix, requestPathOf } from './request-path.js';

export interface Negotiation {
  htmlPath: string;
  pathHash: string;
  format: 'markdown' | 'html';
  classification: AgentClassification;
}

export async function negotiate(
  request: Request,
  manifest: EdgeManifest,
): Promise<Negotiation | undefined> {
  const { htmlPath, isMarkdownTwin } = requestPathOf(new URL(request.url));
  const pathHash = await hashPath(htmlPath);
  const isApproved =
    manifest.pathHashes.includes(pathHash) ||
    manifest.approvedPrefixes.some((prefix) => isUnderPrefix(htmlPath, prefix));

  if (!isApproved) {
    return undefined;
  }

  const classification = classifyAgent(request.headers);
  const isOptedIn =
    classification.level !== 'none' &&
    manifest.classifiedAgentOptIn.includes(classification.agentClass);
  const accept = request.headers.get(HEADER.accept) ?? '';
  const isMarkdown = isMarkdownTwin || isOptedIn || prefersMarkdown(accept);

  return {
    htmlPath,
    pathHash,
    format: isMarkdown ? 'markdown' : 'html',
    classification,
  };
}
