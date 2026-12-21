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

  it('lets the origin win when it has the file itself', async () => {
    const gateway = discoveryGateway();
    const harness = createHarness(gateway);

    const response = await harness.serve(siteRequest('/llms.txt'));

    await expectOriginAnswer(response);
    expect(gateway.calledPaths()).not.toContain(LLMS_ROUTE);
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
