import { EDGE_MANIFEST_CONTRACT, type EdgeManifest } from '@axgrade/edge-core';
import {
  GENERATION_ID,
  INSTALLATION_ID,
  representation,
} from './representation.js';

export const GATEWAY_URL = 'https://gateway.example.test';
export const KEY = 'axge_00000000000000000000000000000000_a2V5';
export const AGENT_VISITS_PATH = '/v1/edge/agent-visits';

export const LLMS_PATH = '/llms.txt';
export const LLMS_TEXT = '# Shop\n';
export const LLMS_TYPE = 'text/plain; charset=utf-8';

const REPRESENTATIONS_PATH = '/v1/edge/representations/';
const LLMS_URL = 'https://files.example.test/llms.txt';

const MANIFEST: EdgeManifest = {
  contractVersion: EDGE_MANIFEST_CONTRACT,
  installationId: INSTALLATION_ID,
  generationId: GENERATION_ID,
  approvedPrefixes: ['/docs'],
  // Constraint: only a page listed in pathHashes gets the Link alternate; a prefix alone approves the negotiation.
  // SHA-256 of /docs.
  pathHashes: [
    'a2557b8d5a9637c813b7d4a0495197d3a82844eaf59d376fa3f58c297810bdd5',
  ],
  ttlSeconds: 300,
  staleWindowSeconds: 600,
  classifiedAgentOptIn: [],
  operatorDirectoryVersion: 'dir_1',
  files: [{ path: LLMS_PATH, url: LLMS_URL, contentType: LLMS_TYPE }],
  stepAside: { quotaExhausted: false, renewsAt: null },
};

export class FakeGateway {
  readonly paths: string[] = [];

  constructor(private readonly isUp: boolean) {}

  fetch(input: Parameters<typeof fetch>[0]): Promise<Response> {
    const { url } = new Request(input);
    const { pathname } = new URL(url);

    this.paths.push(pathname);

    if (!this.isUp) {
      return Promise.resolve(new Response(null, { status: 503 }));
    }

    if (url === LLMS_URL) {
      return Promise.resolve(new Response(LLMS_TEXT));
    }

    return Promise.resolve(
      pathname.startsWith(REPRESENTATIONS_PATH)
        ? representation()
        : Response.json(MANIFEST),
    );
  }
}
