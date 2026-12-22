import { describe, expect, it } from 'vitest';
import { AgentVisitRepresentation } from '../src/enums/agent-visit-representation.enum.js';
import { type FakeGateway } from './support/fake-gateway.js';
import {
  createHarness,
  expectOriginAnswer,
  manifestFixture,
  MINUTE_MS,
  ORIGIN_HTML,
  servingGateway,
  settle,
  siteRequest,
} from './support/fixtures.js';

const LLMS_TXT = '# Acme\n> agent-ready shop\n';
const UCP_PROFILE = '{"ucp":{"version":"2026-01-11"}}';
const LLMS_ROUTE = '/v1/agent-surface/acme-shop/llms.txt';
const CARD_ROUTE = '/v1/agent-surface/acme-shop/mcp-server-card.json';
const UCP_ROUTE = '/v1/ucp/acme-shop/.well-known/ucp';

const PUBLIC_BASE = 'https://public.axgrade.test';
const JSON_TYPE = 'application/json; charset=utf-8';
const TEXT_TYPE = 'text/plain; charset=utf-8';

const DISCOVERY_MANIFEST = manifestFixture({
  files: [
    {
      path: '/llms.txt',
      url: `${PUBLIC_BASE}${LLMS_ROUTE}`,
      contentType: TEXT_TYPE,
    },
    {
      path: '/.well-known/mcp/server-card.json',
      url: `${PUBLIC_BASE}${CARD_ROUTE}`,
      contentType: JSON_TYPE,
    },
    {
      path: '/.well-known/ucp',
      url: `${PUBLIC_BASE}${UCP_ROUTE}`,
      contentType: JSON_TYPE,
    },
  ],
});

function discoveryGateway(): FakeGateway {
  const gateway = servingGateway(DISCOVERY_MANIFEST);

  gateway.answerWith(LLMS_ROUTE, () =>
    Promise.resolve(
      new Response(LLMS_TXT, {
        headers: { 'content-type': TEXT_TYPE },
      }),
    ),
  );

  gateway.answerWith(UCP_ROUTE, () =>
    Promise.resolve(
      new Response(UCP_PROFILE, {
        headers: { 'content-type': 'application/json' },
      }),
    ),
  );

  return gateway;
}

function originAnswering(status: number): Response {
  return new Response(ORIGIN_HTML, { status });
}

describe('discovery files', () => {
  it('asks for a file at the whole URL of the manifest, its query included', async () => {
    const url = `${PUBLIC_BASE}${LLMS_ROUTE}?mcpOrigin=acme.example`;

    const gateway = servingGateway(
      manifestFixture({
        files: [{ path: '/llms.txt', url, contentType: TEXT_TYPE }],
      }),
    );

    gateway.answerWith(LLMS_ROUTE, () =>
      Promise.resolve(new Response(LLMS_TXT)),
    );

    const response = await createHarness(gateway).handler.handle(
      siteRequest('/llms.txt'),
      { next: () => Promise.resolve(originAnswering(404)) },
    );

    expect(await response.text()).toBe(LLMS_TXT);
    expect(gateway.receivedRequests().map((asked) => asked.url)).toContain(url);
  });

  it('serves a listed file at its path from its public URL when the origin has none, with its content type and no key', async () => {
    const gateway = discoveryGateway();
    const harness = createHarness(gateway);

    const response = await harness.handler.handle(siteRequest('/llms.txt'), {
      next: () => Promise.resolve(originAnswering(404)),
    });

    const fileCall = gateway
      .receivedRequests()
      .find((request) => request.url === `${PUBLIC_BASE}${LLMS_ROUTE}`);

    expect(await response.text()).toBe(LLMS_TXT);

    expect(response.headers.get('content-type')).toBe(TEXT_TYPE);

    expect(fileCall?.headers.get('authorization')).toBeNull();
  });

  it('serves a listed file whatever query a scanner appends', async () => {
    const harness = createHarness(discoveryGateway());

    const response = await harness.handler.handle(
      siteRequest('/llms.txt?x=123'),
      { next: () => Promise.resolve(originAnswering(404)) },
    );

    expect(await response.text()).toBe(LLMS_TXT);
  });

  it('serves /.well-known/ucp when the manifest lists it', async () => {
    const harness = createHarness(discoveryGateway());

    const response = await harness.handler.handle(
      siteRequest('/.well-known/ucp'),
      { next: () => Promise.resolve(originAnswering(404)) },
    );

    expect(await response.text()).toBe(UCP_PROFILE);
  });

  it('lets the origin win when it has the file itself, downloading ours at most once while it is valid', async () => {
    const gateway = discoveryGateway();
    const harness = createHarness(gateway);

    await expectOriginAnswer(await harness.serve(siteRequest('/llms.txt')));
    await expectOriginAnswer(await harness.serve(siteRequest('/llms.txt')));
    await expectOriginAnswer(await harness.serve(siteRequest('/llms.txt')));

    await settle(harness);

    expect(
      gateway.calledPaths().filter((path) => path === LLMS_ROUTE),
    ).toHaveLength(1);
  });

  it('asks the gateway once the origin answers, never in parallel, for a path the origin is known to own', async () => {
    const gateway = discoveryGateway();
    const harness = createHarness(gateway);

    await harness.serve(siteRequest('/llms.txt'));
    await settle(harness);
    harness.clock.advance(DISCOVERY_MANIFEST.ttlSeconds * 1000);

    const before = gateway.calledPaths().length;

    await expectOriginAnswer(await harness.serve(siteRequest('/llms.txt')));
    await settle(harness);

    expect(gateway.calledPaths().slice(before)).not.toContain(LLMS_ROUTE);
  });

  it('loads the file while the origin answers, so a cold start waits for the slower one, not both', async () => {
    const gateway = discoveryGateway();
    const harness = createHarness(gateway);
    const asked: string[] = [];

    await harness.handler.handle(siteRequest('/llms.txt'), {
      next: () => {
        asked.push(...gateway.calledPaths());

        return Promise.resolve(originAnswering(404));
      },
    });

    expect(asked).toContain(LLMS_ROUTE);
  });

  it('serves a new file at the same URL and generation once its max-age is over, and the old one while the gateway fails', async () => {
    const gateway = discoveryGateway();
    const harness = createHarness(gateway);
    const answers = ['v1', 'v2'];

    const serveLlms = async (): Promise<string> =>
      (
        await harness.handler.handle(siteRequest('/llms.txt'), {
          next: () => Promise.resolve(originAnswering(404)),
          waitUntil: (work) => harness.pending.push(work),
        })
      ).text();

    gateway.answerWith(LLMS_ROUTE, () => {
      const text = answers.shift();

      return Promise.resolve(
        text === undefined
          ? new Response(null, { status: 500 })
          : new Response(text, { headers: { 'cache-control': 'max-age=60' } }),
      );
    });

    expect(await serveLlms()).toBe('v1');
    harness.clock.advance(30_000);
    expect(await serveLlms()).toBe('v1');

    harness.clock.advance(31_000);
    // Order: the first request after max-age gets the old file and revalidates it in the background.
    expect(await serveLlms()).toBe('v1');
    await settle(harness);
    expect(await serveLlms()).toBe('v2');

    harness.clock.advance(61_000);
    await serveLlms();
    await settle(harness);
    expect(await serveLlms()).toBe('v2');
  });

  it("answers the origin's 404 when the backend file fails", async () => {
    const gateway = discoveryGateway();
    const harness = createHarness(gateway);

    gateway.answerWithStatus(CARD_ROUTE, 500);

    const response = await harness.handler.handle(
      siteRequest('/.well-known/mcp/server-card.json'),
      { next: () => Promise.resolve(originAnswering(404)) },
    );

    expect(response.status).toBe(404);
    await expectOriginAnswer(response);
  });

  it('passes through a file the manifest does not list', async () => {
    const gateway = discoveryGateway();
    const harness = createHarness(gateway);

    const response = await harness.handler.handle(siteRequest('/agents.md'), {
      next: () => Promise.resolve(originAnswering(404)),
    });

    expect(response.status).toBe(404);
  });

  it('downloads a file once per generation and counts each answer as a file visit', async () => {
    const gateway = discoveryGateway();
    const harness = createHarness(gateway);

    const context = {
      ...harness.context,
      next: () => Promise.resolve(originAnswering(404)),
    };

    await harness.handler.handle(siteRequest('/llms.txt'), context);
    await harness.handler.handle(siteRequest('/llms.txt'), context);
    harness.clock.advance(MINUTE_MS);
    await harness.serve(siteRequest('/cart'));
    await settle(harness);

    expect(gateway.callsTo(LLMS_ROUTE)).toBe(1);

    expect(gateway.telemetryBatches()).toMatchObject([
      {
        events: [
          {
            payload: {
              pathTemplate: '/llms.txt',
              representation: AgentVisitRepresentation.File,
              count: 2,
            },
          },
        ],
      },
    ]);
  });
});
