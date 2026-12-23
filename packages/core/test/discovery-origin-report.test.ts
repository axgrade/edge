import { describe, expect, it, vi } from 'vitest';
import { type DiscoveryFileEntry } from '../src/contract.js';
import { type ReportedFile } from '../src/discovery-origins.js';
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

const REPORT_ROUTE = '/v1/edge/discovery-origin';
const HOST = 'shop.example';
const PUBLIC_BASE = 'https://public.axgrade.test/v1/agent-surface/acme-shop';
const HOUR_MS = 60 * 60 * 1000;
const LLMS = '/llms.txt';
const AGENTS = '/agents.md';
const CARD = '/.well-known/mcp/server-card.json';
const PAGE = '/docs/page';

interface DiscoveryOriginReport {
  host: string;
  files: ReportedFile[];
}

interface SentReport {
  method: string;
  authorization: string | null;
  body: unknown;
}

function entryOf(path: string): DiscoveryFileEntry {
  return {
    path,
    url: `${PUBLIC_BASE}${path}`,
    contentType: 'text/plain; charset=utf-8',
  };
}

function reportingGateway(
  paths: string[] = [LLMS, AGENTS, CARD],
  reportStatus = 204,
): FakeGateway {
  const gateway = servingGateway(
    manifestFixture({ files: paths.map(entryOf) }),
  );

  for (const path of [LLMS, AGENTS, CARD]) {
    gateway.answerWith(new URL(`${PUBLIC_BASE}${path}`).pathname, () =>
      Promise.resolve(new Response(`file ${path}`)),
    );
  }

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

interface DiscoveryVisit {
  path: string;
  originStatus?: number;
}

async function visit(
  harness: Harness,
  { path, originStatus = 200 }: DiscoveryVisit,
): Promise<Response> {
  const response = await harness.handler.handle(
    siteRequest(path, {
      headers: { cookie: 'session=visitor', 'user-agent': 'visitor-agent' },
    }),
    {
      ...harness.context,
      next: () =>
        Promise.resolve(new Response(ORIGIN_HTML, { status: originStatus })),
    },
  );

  await response.text();
  await settle(harness);

  return response;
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

function reportOf(...files: [string, OriginStatus][]): DiscoveryOriginReport {
  return {
    host: HOST,
    files: files.map(([path, status]) => ({ path, status })),
  };
}

describe('reporting which discovery files the edge serves to the backend', () => {
  it('reports served for a file it serves on the origin 404, with the edge key and only the host and files', async () => {
    const gateway = reportingGateway();
    const harness = createHarness(gateway);

    await visit(harness, { path: CARD, originStatus: 404 });

    expect(await reportsTo(gateway)).toEqual([
      {
        method: 'PUT',
        authorization: AUTHORIZATION,
        body: reportOf([CARD, OriginStatus.Served]),
      } satisfies SentReport,
    ]);
  });

  it('reports origin_owned for a path the origin answers, and every known path in manifest order', async () => {
    const gateway = reportingGateway();
    const harness = createHarness(gateway);

    await visit(harness, { path: CARD, originStatus: 404 });
    await visit(harness, { path: AGENTS, originStatus: 302 });

    const reports = await reportsTo(gateway);

    expect(reports.at(-1)?.body).toEqual(
      reportOf([AGENTS, OriginStatus.OriginOwned], [CARD, OriginStatus.Served]),
    );
  });

  it('reports nothing before a status is known, and omits a path whose download failed', async () => {
    const gateway = reportingGateway();
    const harness = createHarness(gateway);

    gateway.answerWith(new URL(`${PUBLIC_BASE}${AGENTS}`).pathname, () =>
      Promise.resolve(new Response('down', { status: 503 })),
    );

    await visit(harness, { path: PAGE });
    await visit(harness, { path: AGENTS, originStatus: 404 });

    expect(await reportsTo(gateway)).toEqual([]);
  });

  it('sends a new report when a path flips between the origin and the edge', async () => {
    const gateway = reportingGateway();
    const harness = createHarness(gateway);

    await visit(harness, { path: CARD, originStatus: 404 });
    await visit(harness, { path: CARD, originStatus: 404 });
    await visit(harness, { path: CARD, originStatus: 200 });

    const reports = await reportsTo(gateway);

    expect(reports.map(({ body }) => body)).toEqual([
      reportOf([CARD, OriginStatus.Served]),
      reportOf([CARD, OriginStatus.OriginOwned]),
    ]);
  });

  it('drops a path the new manifest no longer lists, on any request', async () => {
    const gateway = reportingGateway();
    const harness = createHarness(gateway);

    await visit(harness, { path: LLMS, originStatus: 404 });
    await visit(harness, { path: CARD, originStatus: 404 });

    gateway.serveManifest(
      manifestFixture({ generationId: 'gen_2', files: [entryOf(CARD)] }),
    );

    harness.clock.advance(301_000);
    await visit(harness, { path: PAGE });
    await visit(harness, { path: PAGE });

    const reports = await reportsTo(gateway);

    expect(reports.at(-1)?.body).toEqual(reportOf([CARD, OriginStatus.Served]));
  });

  it('sends an unchanged snapshot again only after the interval, on any request', async () => {
    const gateway = reportingGateway();
    const harness = createHarness(gateway);

    await visit(harness, { path: LLMS, originStatus: 404 });
    await visit(harness, { path: PAGE });
    harness.clock.advance(6 * HOUR_MS);
    await visit(harness, { path: PAGE });

    expect(await reportsTo(gateway)).toHaveLength(2);
  });

  it('waits for Retry-After before retrying a throttled report', async () => {
    const gateway = reportingGateway(undefined, 429);
    const harness = createHarness(gateway);

    await visit(harness, { path: LLMS, originStatus: 404 });
    harness.clock.advance(60_000);
    await visit(harness, { path: LLMS, originStatus: 404 });
    harness.clock.advance(60_001);
    await visit(harness, { path: LLMS, originStatus: 404 });

    expect(await reportsTo(gateway)).toHaveLength(2);
  });

  it('sends a status learned while a report was in flight right after it, never dropping it', async () => {
    const gateway = reportingGateway();
    const harness = createHarness(gateway);
    let release = (): void => undefined;

    gateway.answerWith(
      REPORT_ROUTE,
      () =>
        new Promise((resolve) => {
          release = () => {
            resolve(new Response(null, { status: 204 }));
          };
        }),
    );

    const pending = harness.handler.handle(siteRequest(CARD), {
      ...harness.context,
      next: () => Promise.resolve(new Response(ORIGIN_HTML, { status: 404 })),
    });

    await (await pending).text();

    await vi.waitFor(() => {
      expect(gateway.callsTo(REPORT_ROUTE)).toBe(1);
    });

    gateway.answerWith(REPORT_ROUTE, () =>
      Promise.resolve(new Response(null, { status: 204 })),
    );

    const owned = await harness.handler.handle(siteRequest(AGENTS), {
      ...harness.context,
      next: () => Promise.resolve(new Response(ORIGIN_HTML, { status: 200 })),
    });

    await owned.text();
    release();
    await settle(harness);

    const reports = await reportsTo(gateway);

    expect(reports.map(({ body }) => body)).toEqual([
      reportOf([CARD, OriginStatus.Served]),
      reportOf([AGENTS, OriginStatus.OriginOwned], [CARD, OriginStatus.Served]),
    ]);
  });

  it('answers the visitor with the file even when the report fails', async () => {
    const gateway = reportingGateway();
    const harness = createHarness(gateway);

    gateway.answerWith(REPORT_ROUTE, () =>
      Promise.reject(new TypeError('fetch failed')),
    );

    const response = await harness.handler.handle(siteRequest(LLMS), {
      ...harness.context,
      next: () => Promise.resolve(new Response(ORIGIN_HTML, { status: 404 })),
    });

    expect(response.status).toBe(200);
    expect(await response.text()).toBe(`file ${LLMS}`);
    await settle(harness);
  });
});
