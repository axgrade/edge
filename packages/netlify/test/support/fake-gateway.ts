import { EDGE_MANIFEST_CONTRACT, type EdgeManifest } from '@axgrade/edge-core';
import {
  GENERATION_ID,
  INSTALLATION_ID,
  representation,
} from './representation.js';

export const GATEWAY_URL = 'https://gateway.example.test';
export const KEY = 'axge_00000000000000000000000000000000_a2V5';
export const AGENT_VISITS_PATH = '/v1/edge/agent-visits';

const REPRESENTATIONS_PATH = '/v1/edge/representations/';

const MANIFEST: EdgeManifest = {
  contractVersion: EDGE_MANIFEST_CONTRACT,
  installationId: INSTALLATION_ID,
  generationId: GENERATION_ID,
  approvedPrefixes: ['/docs'],
  pathHashes: [],
  ttlSeconds: 300,
  staleWindowSeconds: 600,
  classifiedAgentOptIn: [],
  operatorDirectoryVersion: 'dir_1',
  files: [],
  stepAside: { quotaExhausted: false, renewsAt: null },
};

export class FakeGateway {
  readonly paths: string[] = [];

  constructor(private readonly isUp: boolean) {}

  fetch(input: Parameters<typeof fetch>[0]): Promise<Response> {
    const { pathname } = new URL(new Request(input).url);

    this.paths.push(pathname);

    if (!this.isUp) {
      return Promise.resolve(new Response(null, { status: 503 }));
    }

    return Promise.resolve(
      pathname.startsWith(REPRESENTATIONS_PATH)
        ? representation()
        : Response.json(MANIFEST),
    );
  }
}
