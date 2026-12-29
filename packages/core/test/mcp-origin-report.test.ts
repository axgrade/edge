import { describe, expect, it } from 'vitest';
import { OriginStatus } from '../src/enums/origin-report.enum.js';
import { type FakeGateway } from './support/fake-gateway.js';
import {
  AUTHORIZATION,
  createHarness,
  type Harness,
  manifestFixture,
  ORIGIN_HTML,
  servingGateway,
  settle,
  siteRequest,
} from './support/fixtures.js';

const MCP_ROUTE = '/mcp/acme-shop';
const REPORT_ROUTE = '/v1/edge/mcp-origin';
const HOST = 'shop.example';

interface McpOriginReport {
  host: string;
  status: OriginStatus;
}

const SERVED: McpOriginReport = { host: HOST, status: OriginStatus.Served };

const OWNED: McpOriginReport = {
  host: HOST,
  status: OriginStatus.OriginOwned,
};

const HOUR_MS = 60 * 60 * 1000;

interface SentReport {
  method: string;
  authorization: string | null;
  body: unknown;
}

function reportingGateway(reportStatus = 204): FakeGateway {
  const gateway = servingGateway(
    manifestFixture({ mcpUrl: `https://mcp.axgrade.test${MCP_ROUTE}` }),
  );

  gateway.answerWith(MCP_ROUTE, () =>
    Promise.resolve(Response.json({ jsonrpc: '2.0', id: 1, result: {} })),
  );

  gateway.answerWith(REPORT_ROUTE, () =>
    Promise.resolve(
      new Response(null, {
        status: reportStatus,
        headers: { 'retry-after': '120' },
      }),
    ),
  );

  return gateway;
}

interface McpVisit {
  originStatus: number;
  headStatus?: number;
  method?: string;
}

async function visitMcp(
  harness: Harness,
  { originStatus, headStatus = originStatus, method = 'POST' }: McpVisit,
): Promise<void> {
  const response = await harness.handler.handle(
    siteRequest('/mcp', {
      method,
      headers: {
        'content-type': 'application/json',
        cookie: 'session=visitor',
        'user-agent': 'visitor-agent',
      },
      ...(method === 'POST' && { body: '{"jsonrpc":"2.0","id":1}' }),
    }),
    {
      ...harness.context,
      next: (asked) =>
        Promise.resolve(
          new Response(ORIGIN_HTML, {
            status: asked.method === 'HEAD' ? headStatus : originStatus,
          }),
        ),
    },
  );

  await response.body?.cancel();
  await settle(harness);
}

async function reportsTo(gateway: FakeGateway): Promise<SentReport[]> {
  const reports = gateway
    .receivedRequests()
    .filter((request) => new URL(request.url).pathname === REPORT_ROUTE);

  return Promise.all(
    reports.map(async (request) => {
      const body: unknown = JSON.parse(await request.clone().text());

      return {
        method: request.method,
        authorization: request.headers.get('authorization'),
        body,
      };
    }),
  );
}

describe('reporting who answers /mcp to the backend', () => {
  it('reports served, with the edge key and only the host and status, once the edge relays /mcp', async () => {
    const gateway = reportingGateway();
    const harness = createHarness(gateway);

    await visitMcp(harness, { originStatus: 404 });

    expect(await reportsTo(gateway)).toEqual([
      {
        method: 'PUT',
        authorization: AUTHORIZATION,
        body: SERVED,
      } satisfies SentReport,
    ]);
  });

  it('reports origin_owned when the site answers /mcp itself', async () => {
    const gateway = reportingGateway();
    const harness = createHarness(gateway);

    await visitMcp(harness, { originStatus: 405 });

    const [report] = await reportsTo(gateway);

    expect(report?.body).toEqual(OWNED);
  });

  it('reports served when a static site refuses the POST and has nothing at /mcp', async () => {
    const gateway = reportingGateway();
    const harness = createHarness(gateway);

    await visitMcp(harness, { originStatus: 405, headStatus: 404 });

    const [report] = await reportsTo(gateway);

    expect(report?.body).toEqual(SERVED);
  });

  it.each(['GET', 'DELETE'])(
    'reports nothing on a refused %s, which does not tell who owns /mcp',
    async (method) => {
      const gateway = reportingGateway();
      const harness = createHarness(gateway);

      await visitMcp(harness, { originStatus: 405, headStatus: 404, method });

      expect(await reportsTo(gateway)).toEqual([]);
    },
  );

  it('reports on HEAD /mcp without relaying it', async () => {
    const gateway = reportingGateway();
    const harness = createHarness(gateway);

    await visitMcp(harness, { originStatus: 404, method: 'HEAD' });

    expect(await reportsTo(gateway)).toHaveLength(1);
    expect(gateway.callsTo(MCP_ROUTE)).toBe(0);
  });

  it('sends an unchanged state again only after the interval, and a change at once', async () => {
    const gateway = reportingGateway();
    const harness = createHarness(gateway);

    await visitMcp(harness, { originStatus: 404 });
    await visitMcp(harness, { originStatus: 404 });
    harness.clock.advance(6 * HOUR_MS);
    await visitMcp(harness, { originStatus: 404 });
    await visitMcp(harness, { originStatus: 200 });

    const reports = await reportsTo(gateway);

    expect(reports.map(({ body }) => body)).toEqual([SERVED, SERVED, OWNED]);
  });

  it('waits for Retry-After before retrying a throttled report', async () => {
    const gateway = reportingGateway(429);
    const harness = createHarness(gateway);

    await visitMcp(harness, { originStatus: 404 });
    harness.clock.advance(60_000);
    await visitMcp(harness, { originStatus: 404 });
    harness.clock.advance(60_001);
    await visitMcp(harness, { originStatus: 404 });

    expect(await reportsTo(gateway)).toHaveLength(2);
  });

  it('retries a failed report after the backoff, never on the next visit', async () => {
    const gateway = reportingGateway(503);
    const harness = createHarness(gateway);

    await visitMcp(harness, { originStatus: 404 });
    await visitMcp(harness, { originStatus: 404 });

    expect(await reportsTo(gateway)).toHaveLength(1);
  });

  it('never reports without an MCP server in the manifest', async () => {
    const gateway = servingGateway(manifestFixture({ mcpUrl: undefined }));
    const harness = createHarness(gateway);

    await visitMcp(harness, { originStatus: 404 });

    expect(gateway.callsTo(REPORT_ROUTE)).toBe(0);
  });

  it('answers the visitor even when the report fails', async () => {
    const gateway = reportingGateway();
    const harness = createHarness(gateway);

    gateway.answerWith(REPORT_ROUTE, () =>
      Promise.reject(new TypeError('fetch failed')),
    );

    const response = await harness.handler.handle(
      siteRequest('/mcp', { method: 'POST', body: '{}' }),
      {
        ...harness.context,
        next: () => Promise.resolve(new Response(null, { status: 404 })),
      },
    );

    expect(response.status).toBe(200);
    await settle(harness);
  });
});
