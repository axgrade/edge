import { NextResponse } from 'next/server.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type AxgradeOptions, withAxgrade } from '../src/index.js';
import {
  EXCHANGED_TOKEN,
  type ExchangeAnswer,
  INSTALLATION,
  PLATFORM_TOKEN,
  TOKEN_HEADER,
} from './support/exchange.js';
import { FakeNetwork } from './support/fake-network.js';
import {
  APPROVED_PATH,
  gatewayFetch,
  KEY,
  MARKDOWN,
  SITE,
  SITE_HOST,
  visit,
} from './support/fixtures.js';

const CONTINUES = 'x-middleware-next';
const PROOF_PATH = '/.well-known/axgrade-domain-verification.txt';
const PROOF = 'axgrade-domain=abc123';
const OPTIONS = { hosts: [SITE_HOST], installation: INSTALLATION };

const VISIT = {
  headers: { accept: 'text/markdown', [TOKEN_HEADER]: PLATFORM_TOKEN },
};

function connect(answer?: ExchangeAnswer): FakeNetwork {
  const network = new FakeNetwork(gatewayFetch, answer);

  vi.stubGlobal('fetch', network.fetch);

  return network;
}

async function answerTo(
  init: typeof VISIT,
  options: AxgradeOptions = OPTIONS,
): Promise<Response> {
  const { request, event } = visit(APPROVED_PATH, init);
  const answer = await withAxgrade(undefined, options)(request, event);

  return answer ?? Response.error();
}

beforeEach(() => {
  vi.stubEnv('AXGRADE_EDGE_KEY', undefined);
  vi.stubEnv('VERCEL', '1');
  vi.stubEnv('VERCEL_ENV', 'production');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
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

  it('exchanges once for concurrent visits', async () => {
    const network = connect();
    const site = withAxgrade(undefined, OPTIONS);

    await Promise.all(
      [1, 2, 3].map(async () => {
        const { request, event } = visit(APPROVED_PATH, VISIT);

        await site(request, event);
      }),
    );

    expect(network.exchanges).toHaveLength(1);
  });

  it('works as before with a key, without any exchange', async () => {
    const network = connect();

    const response = await answerTo(VISIT, { ...OPTIONS, key: KEY });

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

  it.each(['preview', 'development'])(
    'calls nothing in a %s deployment',
    async (deployment) => {
      vi.stubEnv('VERCEL_ENV', deployment);
      const network = connect();

      const response = await answerTo(VISIT);

      expect(response.headers.get(CONTINUES)).toBe('1');
      expect(network.exchanges).toHaveLength(0);
      expect(network.gatewayCalls).toHaveLength(0);
    },
  );
});

describe('security', () => {
  it('never sends the token of the deployment to AxGrade', async () => {
    const network = connect();

    await answerTo(VISIT);

    expect(network.gatewayCalls).not.toHaveLength(0);
    expect(await network.sentToGateway()).not.toContain(PLATFORM_TOKEN);
  });

  it('ignores the header outside Vercel, where a visitor could send it', async () => {
    vi.stubEnv('VERCEL', undefined);
    const network = connect();

    await answerTo(VISIT);

    expect(network.exchanges).toHaveLength(0);
    expect(network.gatewayCalls).toHaveLength(0);
  });
});

describe('the domain proof', () => {
  it('is answered without a key, before a customer middleware that redirects', async () => {
    const network = connect();
    const customer = vi.fn(() => NextResponse.redirect(`${SITE}/login`));

    const site = withAxgrade(customer, {
      hosts: [SITE_HOST],
      domainProof: PROOF,
    });

    const { request, event } = visit(PROOF_PATH, { headers: {} });

    const response = await site(request, event);

    expect(await response?.text()).toBe(PROOF);
    expect(customer).not.toHaveBeenCalled();
    expect(network.gatewayCalls).toHaveLength(0);
  });

  it('is left to the site on another host', async () => {
    const site = withAxgrade(undefined, {
      hosts: ['other.example.test'],
      domainProof: PROOF,
    });

    const { request, event } = visit(PROOF_PATH, { headers: {} });

    const response = await site(request, event);

    expect(response?.headers.get(CONTINUES)).toBe('1');
  });
});
