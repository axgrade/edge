export interface StepAsideSignal {
  quotaExhausted: boolean;
  renewsAt: string | null;
}

export interface EdgeManifest {
  contractVersion: string;
  installationId: string;
  generationId: string;
  approvedPrefixes: string[];
  pathHashes: string[];
  ttlSeconds: number;
  staleWindowSeconds: number;
  classifiedAgentOptIn: string[];
  operatorDirectoryVersion: string;
  mcpUrl?: string | undefined;
  webMcp?: WebMcp | undefined;
  files: DiscoveryFileEntry[];
  stepAside: StepAsideSignal;
}

export interface WebMcp {
  scriptPath: string;
}

export interface DiscoveryFileEntry {
  path: string;
  url: string;
  contentType: string;
}

export interface PublicFile {
  path: string;
  route: string;
  contentType: string;
  body: string;
}

export interface RepresentationIdentity {
  pathHash: string;
  installationId: string;
  generationId: string;
}
