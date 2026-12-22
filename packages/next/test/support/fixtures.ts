import {
  createEdgeHandler,
  EDGE_MANIFEST_CONTRACT,
  type Clock,
  type EdgeHandler,
  type EdgeManifest,
} from '@axgrade/edge-core';
import { NextFetchEvent } from 'next/dist/server/web/spec-extension/fetch-event.js';
import { type NextMiddleware, NextRequest } from 'next/server.js';
import { AxgradeMiddleware } from '../../src/axgrade-middleware.js';
import { type FetchOrigin } from '../../src/origin-check.js';

export interface HostInput {
  middleware?: NextMiddleware;
  clock?: Clock;
  hosts?: readonly string[];
  fetchOrigin?: FetchOrigin;
}

export const unreachableSite: FetchOrigin = () =>
  Promise.reject(new Error('site unreachable'));

export interface VisitInit {
  method?: string;
  headers: Record<string, string>;
}

export interface MiddlewareCall {
  request: NextRequest;
  event: NextFetchEvent;
}

export const SITE_HOST = 'shop.example.test';
export const SITE = `https://${SITE_HOST}`;
export const APPROVED_PATH = '/docs/guide';
export const OUTSIDE_PATH = '/blog/post';
export const MARKDOWN = '# Guide';
export const KEY = 'axge_00000000000000000000000000000000_test';
export const ALTERNATE_LINK = `<${APPROVED_PATH}.md>; rel="alternate"; type="text/markdown"`;

const MANIFEST: EdgeManifest = {
  contractVersion: EDGE_MANIFEST_CONTRACT,
  installationId: 'installation-a',
  generationId: 'generation-1',
  approvedPrefixes: ['/docs'],
  // Constraint: only a page listed in pathHashes gets the Link alternate; a prefix alone approves the negotiation.
  // SHA-256 of APPROVED_PATH.
  pathHashes: [
    '79f06c4511ce1f5f08c3f200e6a5dfc9b4fe90fd6b5e4a4b5877420f16534350',
  ],
  ttlSeconds: 300,
  staleWindowSeconds: 60,
  classifiedAgentOptIn: [],
  operatorDirectoryVersion: 'directory-1',
  files: [],
  stepAside: { quotaExhausted: false, renewsAt: null },
};

export const WEBMCP_PATH = '/.well-known/axgrade/webmcp.js';

export const WEBMCP_MANIFEST = {
  ...MANIFEST,
  webMcp: { scriptPath: WEBMCP_PATH },
  files: [
    {
      path: WEBMCP_PATH,
      url: 'https://public.axgrade.test/webmcp.js',
      contentType: 'text/javascript; charset=utf-8',
    },
  ],
};

export const gatewayFetch: typeof fetch = (input, init) =>
  Promise.resolve(gatewayAnswer(new Request(input, init)));

export const webMcpGatewayFetch: typeof fetch = (input, init) =>
  Promise.resolve(gatewayAnswer(new Request(input, init), WEBMCP_MANIFEST));

function gatewayAnswer(request: Request, manifest = MANIFEST): Response {
  const { pathname, searchParams } = new URL(request.url);

  // Constraint: the gateway binds the edge key to one site host and refuses any other.
  if (searchParams.has('host') && searchParams.get('host') !== SITE_HOST) {
    return new Response(null, { status: 403 });
  }

  if (pathname === '/v1/edge/manifest') {
    return Response.json(manifest);
  }

  if (pathname.startsWith('/v1/edge/representations/')) {
    return new Response(MARKDOWN, {
      headers: {
        'content-type': 'text/markdown',
        'x-axgrade-installation': MANIFEST.installationId,
        'x-axgrade-generation': MANIFEST.generationId,
      },
    });
  }

  return new Response(null);
}

export function hostWith(input: HostInput = {}): AxgradeMiddleware {
  const {
    middleware,
    clock = Date,
    hosts = [],
    fetchOrigin = unreachableSite,
  } = input;

  const edge = testEdge(clock);

  return new AxgradeMiddleware({ edge, middleware, hosts, fetchOrigin });
}

export function testEdge(
  clock: Clock = Date,
  fetch = gatewayFetch,
): EdgeHandler {
  return createEdgeHandler({
    key: KEY,
    runtime: 'nextjs',
    version: '0.0.0',
    build: '0'.repeat(64),
    fetch,
    clock,
  });
}

export function visit(path: string, init: VisitInit): MiddlewareCall {
  const request = new NextRequest(new URL(path, SITE), init);

  const event = new NextFetchEvent({
    request,
    page: '/middleware',
    context: undefined,
  });

  return { request, event };
}

export const htmlVisit = (path: string): MiddlewareCall =>
  visit(path, { headers: { accept: 'text/html' } });

export const markdownVisit = (path: string): MiddlewareCall =>
  visit(path, { headers: { accept: 'text/markdown, text/html;q=0.5' } });
