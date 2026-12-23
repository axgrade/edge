import {
  CONTRACT_VERSION,
  DISCOVERY_FILE,
  GATEWAY_PATH,
  MEDIA_TYPE,
  OFF_SITEMAP_XML_PATH,
  SITEMAP_PATH,
  UCP_PATH,
  XML_UTF8,
} from './contract.js';
import {
  APPROVED_PREFIX,
  BUSINESS_SLUG,
  EMPTY_TEXT,
  UCP_PROFILE,
  GENERATION,
  HASH_APPROVED_PATH,
  ORIGIN_PATH,
  PAGE,
  MANIFEST_TTL_SECONDS,
  OPERATOR_DIRECTORY_VERSION,
  QUOTA,
  sha256Hex,
  SITE_URL,
} from './defaults.js';
import { AgentClass } from './enums/agent-class.enum.js';
import { AgentsFile } from './enums/agents-file.enum.js';
import { DirectoryAgent } from './enums/directory-agent.enum.js';
import { DirectoryOperator } from './enums/directory-operator.enum.js';
import { HeadDocument } from './enums/head-document.enum.js';
import { HomeFile } from './enums/home-file.enum.js';
import { McpExchange } from './enums/mcp-exchange.enum.js';
import {
  type EdgeManifest,
  type PublicFile,
  type RepresentationIdentity,
} from './gateway-types.js';

export function representationBody({
  pathHash,
  installationId,
  generationId,
}: RepresentationIdentity): string {
  return `# ${pathHash}\n\nRepresentation for ${installationId}, ${generationId}.\n`;
}

export function discoveryFileBody(fileName: string): string {
  return `${fileName} of ${BUSINESS_SLUG}\n`;
}

const SITEMAP_ROOT =
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">';

export const SITEMAP_ROUTE = `${GATEWAY_PATH.agentSurface}${BUSINESS_SLUG}${SITEMAP_PATH}`;

export const SITEMAP_BODY = `<?xml version="1.0" encoding="UTF-8"?>\n${SITEMAP_ROOT}<url><loc>${SITE_URL}/</loc></url></urlset>\n`;

// Constraint: an XSLT stylesheet would run script on the customer's origin, so this body is never served.
export const UNSAFE_SITEMAP_BODY = `<?xml version="1.0"?><?xml-stylesheet type="text/xsl" href="/x.xsl"?>${SITEMAP_ROOT}</urlset>`;

// Constraint: the manifest's mcpUrl is this route on the fake gateway, as the backend's is on its MCP host.
export const MCP_ROUTE = `${McpExchange.Path}/${BUSINESS_SLUG}`;

export function publicFiles(): PublicFile[] {
  return [
    ...[HomeFile, AgentsFile].map(({ FileName, Path, ContentType }) => ({
      path: Path,
      route: `${GATEWAY_PATH.agentSurface}${BUSINESS_SLUG}/${FileName}`,
      contentType: ContentType,
      body: discoveryFileBody(FileName),
    })),
    ...Object.values(DISCOVERY_FILE).map(({ fileName, path, contentType }) => ({
      path,
      route: `${GATEWAY_PATH.agentSurface}${BUSINESS_SLUG}/${fileName}`,
      contentType,
      body: discoveryFileBody(fileName),
    })),
    ...[SITEMAP_PATH, OFF_SITEMAP_XML_PATH].map((path) => ({
      path,
      route: SITEMAP_ROUTE,
      contentType: XML_UTF8,
      body: SITEMAP_BODY,
    })),
    {
      path: UCP_PATH,
      route: `${GATEWAY_PATH.ucp}${BUSINESS_SLUG}${UCP_PATH}`,
      contentType: MEDIA_TYPE.json,
      body: UCP_PROFILE,
    },
  ];
}

// Constraint: pages listed in pathHashes besides HASH_APPROVED_PATH; only a listed page gets the Link alternate, PAGE.unlisted never.
const LISTED_PATHS = [
  PAGE.html,
  PAGE.stepAside,
  ORIGIN_PATH.linked,
  HeadDocument.Listed,
  HeadDocument.Tagged,
  HeadDocument.NoTransform,
];

export function manifestFor(
  installationId: string,
  publicBase: string,
): EdgeManifest {
  return {
    contractVersion: CONTRACT_VERSION,
    installationId,
    generationId: GENERATION.current,
    approvedPrefixes: [APPROVED_PREFIX],
    pathHashes: [HASH_APPROVED_PATH, ...LISTED_PATHS].map(sha256Hex),
    ttlSeconds: MANIFEST_TTL_SECONDS,
    staleWindowSeconds: 0,
    classifiedAgentOptIn: [],
    operatorDirectoryVersion: OPERATOR_DIRECTORY_VERSION,
    mcpUrl: `${publicBase}${MCP_ROUTE}`,
    files: publicFiles().map(({ path, route, contentType }) => ({
      path,
      url: `${publicBase}${route}`,
      contentType,
    })),
    stepAside: QUOTA.available,
  };
}

// Constraint: a published operator directory version is a decimal integer; the default manifest publishes none.
export const PUBLISHED_DIRECTORY_VERSION = '1';

export interface NamedAgent {
  agentClass: AgentClass;
  operator: DirectoryOperator;
  agent: DirectoryAgent;
}

export const NAMED_AGENTS: NamedAgent[] = [
  {
    agentClass: AgentClass.TrainingCrawler,
    operator: DirectoryOperator.OpenAi,
    agent: DirectoryAgent.GptBot,
  },
  {
    agentClass: AgentClass.TrainingCrawler,
    operator: DirectoryOperator.Anthropic,
    agent: DirectoryAgent.ClaudeBot,
  },
];

export function operatorDirectoryBody(): string {
  // Constraint: GET /v1/edge/operator-directory/<version>; each agent's User-Agent pattern is its name.
  return JSON.stringify({
    version: Number(PUBLISHED_DIRECTORY_VERSION),
    operators: NAMED_AGENTS.map(({ agentClass, operator, agent }) => ({
      operatorKey: operator,
      signatureKeys: [],
      agents: [
        { name: agent, agentClass, userAgentPatterns: [agent], ipRanges: [] },
      ],
    })),
    disabledOperators: [],
  });
}

export function originDocument(path: string, headTags = EMPTY_TEXT): string {
  return `<!doctype html><html><head><title>Origin ${path}</title>${headTags}</head><body><h1>Origin ${path}</h1></body></html>`;
}

export function twinTagOf(path: string): string {
  return `<link rel="alternate" type="text/markdown" href="${path}.md">`;
}
