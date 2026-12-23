import { describe, expect, it } from 'vitest';
import { AgentClassifier } from '../src/agent-classifier.js';
import { type DiscoveryFileEntry } from '../src/contract.js';
import { DiscoveryFiles } from '../src/discovery-files.js';
import { DiscoveryOrigins } from '../src/discovery-origins.js';
import { DiscoveryResponder } from '../src/discovery-responder.js';
import { OriginReportRoute } from '../src/enums/origin-report.enum.js';
import { GatewayClient } from '../src/gateway-client.js';
import { MemoryRepresentationCache } from '../src/memory-cache.js';
import { OperatorDirectoryStore } from '../src/operator-directory-store.js';
import { resolveConfig } from '../src/options.js';
import { OriginReporter } from '../src/origin-reporter.js';
import { isInternalHost, parseManifest } from '../src/web/gateway-input.js';
import { type FakeGateway } from './support/fake-gateway.js';
import {
  createHarness,
  manifestFixture,
  ORIGIN_HTML,
  servingGateway,
  siteRequest,
  testOptions,
} from './support/fixtures.js';

const LLMS_PATH = '/llms.txt';
const LLMS_ROUTE = '/v1/agent-surface/acme-shop/llms.txt';
const PUBLIC_URL = `https://public.axgrade.test${LLMS_ROUTE}`;
const TEXT_TYPE = 'text/plain; charset=utf-8';

const API_CATALOG_TYPE =
  'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"';

const OLD_TEXT = '# old generation\n';
const NEW_TEXT = '# new generation\n';
const ONE_MIB = 1024 * 1024;

interface Deferred {
  promise: Promise<Response>;
  resolve: (response: Response) => void;
}

function deferred(): Deferred {
  let resolve: (response: Response) => void = () => undefined;

  const promise = new Promise<Response>((settle) => {
    resolve = settle;
  });

  return { promise, resolve };
}

function fileEntry(overrides: Partial<DiscoveryFileEntry>): DiscoveryFileEntry {
  return {
    path: LLMS_PATH,
    url: PUBLIC_URL,
    contentType: TEXT_TYPE,
    ...overrides,
  };
}

function contentTypesKept(contentTypes: string[]): string[] | undefined {
  const manifest = parseManifest(
    JSON.stringify(
      manifestFixture({
        files: contentTypes.map((contentType) => fileEntry({ contentType })),
      }),
    ),
  );

  return manifest?.files.map(({ contentType }) => contentType);
}

function fileGateway(url: string): FakeGateway {
  return servingGateway(manifestFixture({ files: [fileEntry({ url })] }));
}

function originNotFound(): Promise<Response> {
  return Promise.resolve(new Response(ORIGIN_HTML, { status: 404 }));
}

describe('discovery content type', () => {
  it('keeps only inert types, normalised to utf-8, and the exact api-catalog type', () => {
    expect(
      contentTypesKept([
        'text/plain',
        'TEXT/Markdown; charset=UTF-8',
        'application/json;charset=utf-8',
        API_CATALOG_TYPE,
        'text/html; charset=utf-8',
        'image/svg+xml',
        'text/plain; charset=utf-8\r\nSet-Cookie: a=b',
        'text/plain\n',
        'application/linkset+json',
      ]),
    ).toEqual([
      TEXT_TYPE,
      'text/markdown; charset=utf-8',
      'application/json; charset=utf-8',
      API_CATALOG_TYPE,
    ]);
  });

  it('serves a discovery file with nosniff', async () => {
    const gateway = fileGateway(PUBLIC_URL);
    const harness = createHarness(gateway);

    gateway.answerWith(LLMS_ROUTE, () =>
      Promise.resolve(new Response(NEW_TEXT)),
    );

    const response = await harness.handler.handle(siteRequest(LLMS_PATH), {
      next: originNotFound,
    });

    expect(response.headers.get('content-type')).toBe(TEXT_TYPE);
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  });
});

describe('discovery fetch hardening', () => {
  it('never follows a redirect and answers the origin on a 3xx', async () => {
    const gateway = fileGateway(PUBLIC_URL);
    const harness = createHarness(gateway);

    gateway.answerWith(LLMS_ROUTE, () =>
      Promise.resolve(
        new Response(null, {
          status: 302,
          headers: { location: 'http://169.254.169.254/latest' },
        }),
      ),
    );

    const response = await harness.handler.handle(siteRequest(LLMS_PATH), {
      next: originNotFound,
    });

    const [fileCall] = gateway
      .receivedRequests()
      .filter(({ url }) => url === PUBLIC_URL);

    expect(response.status).toBe(404);
    expect(fileCall?.redirect).toBe('manual');
    expect(gateway.callsTo(LLMS_ROUTE)).toBe(1);
  });

  it('discards a file over 1 MiB and answers the origin', async () => {
    const gateway = fileGateway(PUBLIC_URL);
    const harness = createHarness(gateway);

    gateway.answerWith(LLMS_ROUTE, () =>
      Promise.resolve(new Response('x'.repeat(ONE_MIB + 1))),
    );

    const response = await harness.handler.handle(siteRequest(LLMS_PATH), {
      next: originNotFound,
    });

    expect(response.status).toBe(404);
    expect(await response.text()).toBe(ORIGIN_HTML);
  });

  it('serves a file of exactly 1 MiB', async () => {
    const gateway = fileGateway(PUBLIC_URL);
    const harness = createHarness(gateway);

    gateway.answerWith(LLMS_ROUTE, () =>
      Promise.resolve(new Response('x'.repeat(ONE_MIB))),
    );

    const response = await harness.handler.handle(siteRequest(LLMS_PATH), {
      next: originNotFound,
    });

    expect(response.status).toBe(200);
  });

  it.each([
    'https://10.1.2.3/llms.txt',
    'https://172.20.0.1/llms.txt',
    'https://192.168.1.1/llms.txt',
    'https://169.254.169.254/llms.txt',
    'https://127.0.0.1/llms.txt',
    'https://localhost/llms.txt',
    'https://[::1]/llms.txt',
    'https://[fd00::1]/llms.txt',
    'https://[fe80::1]/llms.txt',
    'https://0.0.0.0/llms.txt',
    'https://0.1.2.3/llms.txt',
    'https://100.64.0.1/llms.txt',
    'https://100.127.255.254/llms.txt',
    'https://[::]/llms.txt',
    'https://[::ffff:10.0.0.1]/llms.txt',
    'https://[::ffff:a9fe:a9fe]/llms.txt',
    'https://[::ffff:127.0.0.1]/llms.txt',
  ])('never fetches a file from the internal host of %s', async (url) => {
    const gateway = fileGateway(url);
    const harness = createHarness(gateway);

    const response = await harness.handler.handle(siteRequest(LLMS_PATH), {
      next: originNotFound,
    });

    expect(response.status).toBe(404);

    expect(
      gateway.receivedRequests().map((request) => request.url),
    ).not.toContain(url);
  });

  it('fetches a loopback file when the gateway itself is on loopback (test setups)', async () => {
    const url = `http://127.0.0.1:4802${LLMS_ROUTE}`;
    const gateway = fileGateway(url);

    const harness = createHarness(gateway, {
      gatewayUrl: 'http://127.0.0.1:4802',
    });

    gateway.answerWith(LLMS_ROUTE, () =>
      Promise.resolve(new Response(NEW_TEXT)),
    );

    const response = await harness.handler.handle(siteRequest(LLMS_PATH), {
      next: originNotFound,
    });

    expect(await response.text()).toBe(NEW_TEXT);
  });
});

describe('internal hosts', () => {
  it.each([
    '0.0.0.0',
    '0.255.255.255',
    '100.64.0.0',
    '100.127.255.255',
    '[::]',
    '[::ffff:192.168.1.1]',
    '[::ffff:c0a8:101]',
    '[::ffff:0.0.0.0]',
    '[::ffff:6440:1]',
  ])('rejects %s', (hostname) => {
    expect(isInternalHost(hostname)).toBe(true);
  });

  it.each([
    '100.63.255.255',
    '100.128.0.0',
    '1.0.0.0',
    '[::ffff:8.8.8.8]',
    '[::ffff:808:808]',
    '[2001:db8::1]',
  ])('accepts the public host %s', (hostname) => {
    expect(isInternalHost(hostname)).toBe(false);
  });

  it('judges a mapped host the URL parser rewrote to hex by its IPv4', () => {
    expect(new URL('https://[::ffff:10.0.0.1]/').hostname).toBe(
      '[::ffff:a00:1]',
    );

    expect(isInternalHost('[::ffff:a00:1]')).toBe(true);
  });
});

describe('discovery generations', () => {
  it('never caches a download of an old generation into the new one', async () => {
    const gateway = servingGateway();
    const config = resolveConfig(testOptions(gateway));

    const client = new GatewayClient(config);

    const responder = new DiscoveryResponder({
      config,
      files: new DiscoveryFiles({ config, gateway: client }),
      classifier: new AgentClassifier({
        config,
        directories: new OperatorDirectoryStore({
          config,
          gateway: client,
          cache: new MemoryRepresentationCache(config.cacheBytes),
        }),
      }),
      origins: new DiscoveryOrigins(
        new OriginReporter({
          config,
          gateway: client,
          route: OriginReportRoute.Discovery,
        }),
      ),
    });

    const slow = deferred();
    const answers = [slow.promise, Promise.resolve(new Response(NEW_TEXT))];

    gateway.answerWith(
      LLMS_ROUTE,
      () => answers.shift() ?? Promise.resolve(new Response(NEW_TEXT)),
    );

    const target = (generationId: string) => ({
      manifest: manifestFixture({ generationId, files: [fileEntry({})] }),
      context: { next: originNotFound },
    });

    const old = responder.answer(siteRequest(LLMS_PATH), target('gen_1'));

    await responder.answer(siteRequest(LLMS_PATH), target('gen_2'));
    slow.resolve(new Response(OLD_TEXT));
    await old;

    const later = await responder.answer(
      siteRequest(LLMS_PATH),
      target('gen_2'),
    );

    expect(await later?.response.text()).toBe(NEW_TEXT);
    expect(gateway.callsTo(LLMS_ROUTE)).toBe(2);
  });
});
