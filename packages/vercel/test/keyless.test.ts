import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createVercelMiddleware,
  type VercelEnvironment,
  type VercelMiddlewareOptions,
} from '../src/index.js';
import {
  EXCHANGED_TOKEN,
  type ExchangeAnswer,
  INSTALLATION,
  PLATFORM_TOKEN,
  TOKEN_HEADER,
} from './support/exchange.js';
import { FakeGateway, KEY } from './support/fake-gateway.js';
import { FakeNetwork } from './support/fake-network.js';
import { DOCS_URL, SITE } from './support/fixtures.js';
import { MARKDOWN } from './support/representation.js';

interface Visit {
  env?: VercelEnvironment;
  options?: VercelMiddlewareOptions;
  url?: string;
}

const CONTINUES = 'x-middleware-next';
const PROOF_URL = `${SITE}/.well-known/axgrade-domain-verification.txt`;
const PROOF = 'axgrade-domain=abc123';
const HOSTS = [new URL(SITE).hostname];
const REQUEST_CONTEXT = Symbol.for('@vercel/request-context');
const VISIT: Visit = {};

const PRODUCTION = { VERCEL_ENV: 'production' };

function connect(answer?: ExchangeAnswer): FakeNetwork {
  const gateway = new FakeGateway(true);
  const network = new FakeNetwork((input) => gateway.fetch(input), answer);

  vi.stubGlobal('fetch', network.fetch);

  return network;
}

function answerTo({
  env = PRODUCTION,
  options = { hosts: HOSTS, installation: INSTALLATION },
  url = DOCS_URL,
}: Visit): Promise<Response> {
  const request = new Request(url, {
    headers: { accept: 'text/markdown', [TOKEN_HEADER]: PLATFORM_TOKEN },
  });

  return createVercelMiddleware(env, options)(request, {
    waitUntil: () => undefined,
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(globalThis, REQUEST_CONTEXT);
});

describe('an installation without a key', () => {
  it('exchanges the token of the deployment for one of AxGrade only, at Vercel', async () => {
    const network = connect();

    await answerTo(VISIT);

    const [exchange] = network.exchanges;

    expect(exchange?.method).toBe('POST');
    expect(exchange?.redirect).toBe('manual');

    expect(await exchange?.text()).toBe(
      JSON.stringify({ token: PLATFORM_TOKEN, aud: 'https://axgrade.info' }),
    );
  });

  it('serves the approved page with the exchanged token and the public id', async () => {
    const network = connect();

    const response = await answerTo(VISIT);

    expect(await response.text()).toBe(MARKDOWN);

    expect(
      network.gatewayCalls.map(({ headers }) => [
        headers.get('authorization'),
        headers.get('x-axgrade-installation'),
      ]),
    ).toEqual([
      [`Bearer ${EXCHANGED_TOKEN}`, INSTALLATION],
      [`Bearer ${EXCHANGED_TOKEN}`, INSTALLATION],
    ]);
  });

  it('prefers the token in the request context of the runtime', async () => {
    const network = connect();

    Reflect.set(globalThis, REQUEST_CONTEXT, {
      get: () => ({ headers: { [TOKEN_HEADER]: 'context-token' } }),
    });

    await answerTo(VISIT);

    expect(await network.exchanges[0]?.text()).toContain('context-token');
  });

  it('works as before with a key, without any exchange', async () => {
    const network = connect();

    const response = await answerTo({
      env: { ...PRODUCTION, AXGRADE_EDGE_KEY: KEY },
    });

    expect(await response.text()).toBe(MARKDOWN);
    expect(network.exchanges).toHaveLength(0);
    expect(await network.sentToGateway()).not.toContain(INSTALLATION);
  });
});

describe('a site that cannot identify itself', () => {
  it.each<[string, ExchangeAnswer]>([
    ['is refused', () => new Response(null, { status: 403 })],
    ['is unreachable', () => Promise.reject(new Error('unreachable'))],
    ['never answers', () => new Promise<Response>(() => undefined)],
    ['is not JSON', () => new Response('<html>')],
    ['has no expiry', () => Response.json({ token: EXCHANGED_TOKEN })],
    ['has expired', () => Response.json({ token: EXCHANGED_TOKEN, expiry: 1 })],
    [
      'echoes the token of the deployment',
      () => Response.json({ token: PLATFORM_TOKEN, expiry: 9_999_999_999 }),
    ],
  ])('leaves the site as it is when the exchange %s', async (_, answer) => {
    const network = connect(answer);

    const response = await answerTo(VISIT);

    expect(response.headers.get(CONTINUES)).toBe('1');
    expect(network.gatewayCalls).toHaveLength(0);
  });

  it.each<Visit>([
    { env: { VERCEL_ENV: 'preview' } },
    { env: { VERCEL_ENV: 'development' } },
    { options: {} },
    { url: 'https://preview.example.test/docs' },
  ])('calls nothing for %o', async (visit) => {
    const network = connect();

    const response = await answerTo(visit);

    expect(response.headers.get(CONTINUES)).toBe('1');
    expect(network.exchanges).toHaveLength(0);
    expect(network.gatewayCalls).toHaveLength(0);
  });
});

describe('security', () => {
  it('never sends the token of the deployment to AxGrade', async () => {
    const network = connect();

    await answerTo(VISIT);

    expect(network.gatewayCalls).not.toHaveLength(0);
    expect(await network.sentToGateway()).not.toContain(PLATFORM_TOKEN);
  });
});

describe('the domain proof', () => {
  it('is answered without a key and without a manifest', async () => {
    const network = connect();

    const response = await answerTo({
      env: {},
      options: { hosts: HOSTS, domainProof: PROOF },
      url: PROOF_URL,
    });

    expect(await response.text()).toBe(PROOF);
    expect(network.gatewayCalls).toHaveLength(0);
  });

  it('is left to the site on another host', async () => {
    const response = await answerTo({
      env: {},
      options: { hosts: ['other.example.test'], domainProof: PROOF },
      url: PROOF_URL,
    });

    expect(response.headers.get(CONTINUES)).toBe('1');
  });
});
