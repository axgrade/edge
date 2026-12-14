import { EDGE_MANIFEST_CONTRACT, type EdgeManifest } from '@axgrade/edge-core';

export interface RepresentationIdentity {
  installationId: string;
  generationId: string;
}

export const SITE = 'https://shop.example';
export const GATEWAY_URL = 'https://gateway.test';
export const DEFAULT_GATEWAY_URL = 'https://edge.axgrade.info';
export const KEY = 'axge_0123456789abcdef0123456789abcdef_c2VjcmV0';
export const LLMS_PATH = '/llms.txt';
export const LLMS_URL = 'https://files.axgrade.test/inst_1/llms.txt';
export const LLMS_TEXT = '# Shop\n\n- [Docs](/docs/start.md)\n';
export const DOCS_PATH = '/docs/start';
export const MARKDOWN = '# Docs\n\nAgent-ready page.\n';
export const ORIGIN_HTML = '<html><body>origin page</body></html>';
export const OWN_IDENTITY: RepresentationIdentity = {
  installationId: 'inst_1',
  generationId: 'gen_1',
};

export function manifestFixture(): EdgeManifest {
  return {
    contractVersion: EDGE_MANIFEST_CONTRACT,
    ...OWN_IDENTITY,
    approvedPrefixes: ['/docs'],
    pathHashes: [],
    ttlSeconds: 300,
    staleWindowSeconds: 600,
    classifiedAgentOptIn: [],
    operatorDirectoryVersion: 'dir_1',
    files: [{ path: LLMS_PATH, url: LLMS_URL, contentType: 'text/plain' }],
    stepAside: { quotaExhausted: false, renewsAt: null },
  };
}

export function htmlOrigin(): Promise<Response> {
  return Promise.resolve(
    new Response(ORIGIN_HTML, {
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'set-cookie': 'session=abc',
      },
    }),
  );
}
