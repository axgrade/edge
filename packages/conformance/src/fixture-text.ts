import {
  CONTRACT_VERSION,
  DISCOVERY_FILE,
  GATEWAY_PATH,
  MEDIA_TYPE,
  UCP_PATH,
} from './contract.js';
import {
  APPROVED_PREFIX,
  BUSINESS_SLUG,
  UCP_PROFILE,
  GENERATION,
  HASH_APPROVED_PATH,
  MANIFEST_TTL_SECONDS,
  MCP_URL,
  OPERATOR_DIRECTORY_VERSION,
  QUOTA,
  sha256Hex,
} from './defaults.js';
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

export function publicFiles(): PublicFile[] {
  return [
    ...Object.values(DISCOVERY_FILE).map(({ fileName, path, contentType }) => ({
      path,
      route: `${GATEWAY_PATH.agentSurface}${BUSINESS_SLUG}/${fileName}`,
      contentType,
      body: discoveryFileBody(fileName),
    })),
    {
      path: UCP_PATH,
      route: `${GATEWAY_PATH.ucp}${BUSINESS_SLUG}${UCP_PATH}`,
      contentType: MEDIA_TYPE.json,
      body: UCP_PROFILE,
    },
  ];
}

export function manifestFor(
  installationId: string,
  publicBase: string,
): EdgeManifest {
  return {
    contractVersion: CONTRACT_VERSION,
    installationId,
    generationId: GENERATION.current,
    approvedPrefixes: [APPROVED_PREFIX],
    pathHashes: [sha256Hex(HASH_APPROVED_PATH)],
    ttlSeconds: MANIFEST_TTL_SECONDS,
    staleWindowSeconds: 0,
    classifiedAgentOptIn: [],
    operatorDirectoryVersion: OPERATOR_DIRECTORY_VERSION,
    mcpUrl: MCP_URL,
    files: publicFiles().map(({ path, route, contentType }) => ({
      path,
      url: `${publicBase}${route}`,
      contentType,
    })),
    stepAside: QUOTA.available,
  };
}
