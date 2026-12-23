import { describe, expect, it } from 'vitest';
import { type FakeGateway } from './support/fake-gateway.js';
import {
  createHarness,
  expectOriginAnswer,
  type Harness,
  manifestFixture,
  servingGateway,
  settle,
  siteRequest,
} from './support/fixtures.js';

const LLMS_PATH = '/llms.txt';
const LLMS_ROUTE = '/v1/agent-surface/acme-shop/llms.txt';
const REPORT_ROUTE = '/v1/edge/discovery-origin';
const LLMS_TXT = '# Acme\n> agent-ready shop\n';
const SHORT_WAIT_MS = 5;

const MANIFEST = manifestFixture({
  files: [
    {
      path: LLMS_PATH,
      url: `https://public.axgrade.test${LLMS_ROUTE}`,
      contentType: 'text/plain; charset=utf-8',
    },
  ],
});

interface SlowFile {
  harness: Harness;
  arrive: () => void;
}

function llmsGateway(): FakeGateway {
  const gateway = servingGateway(MANIFEST);

  gateway.answerWith(LLMS_ROUTE, () => Promise.resolve(new Response(LLMS_TXT)));

  gateway.answerWith(REPORT_ROUTE, () =>
    Promise.resolve(new Response(null, { status: 204 })),
  );

  return gateway;
}

async function slowFile(): Promise<SlowFile> {
  const gateway = llmsGateway();
  const harness = createHarness(gateway, { manifestWaitMs: SHORT_WAIT_MS });
  let arrive = (): void => undefined;

  gateway.answerWith(
    LLMS_ROUTE,
    () =>
      new Promise((resolve) => {
        arrive = () => {
          resolve(new Response(LLMS_TXT));
        };
      }),
  );

  // Order: the manifest is loaded first, so only the file is late.
  await harness.serve(siteRequest('/cart'));

  return {
    harness,
    arrive: () => {
      arrive();
    },
  };
}

function scanRequest(userAgent: string): Request {
  return siteRequest(LLMS_PATH, { headers: { 'user-agent': userAgent } });
}

// Constraint: the harness origin answers 200 on every path, so this site has its own /llms.txt.
describe('/llms.txt of a site that has its own', () => {
  it('serves ours without asking the origin', async () => {
    const harness = createHarness(llmsGateway());
    const asked: string[] = [];

    const response = await harness.handler.handle(siteRequest(LLMS_PATH), {
      ...harness.context,
      next: (request) => {
        asked.push(request.url);

        return harness.context.next(request);
      },
    });

    expect(await response.text()).toBe(LLMS_TXT);
    expect(asked).toEqual([]);
  });

  it('serves the one of the site while ours is late, and ours once it arrived', async () => {
    const { harness, arrive } = await slowFile();

    await expectOriginAnswer(await harness.serve(siteRequest(LLMS_PATH)));
    arrive();
    await settle(harness);

    const later = await harness.serve(siteRequest(LLMS_PATH));

    expect(await later.text()).toBe(LLMS_TXT);
  });

  it('serves the one of the site when our download fails', async () => {
    const gateway = llmsGateway();
    const harness = createHarness(gateway);

    gateway.answerWithStatus(LLMS_ROUTE, 500);

    await expectOriginAnswer(await harness.serve(siteRequest(LLMS_PATH)));
  });

  it.each(['AxGradeBot/1.0 (+https://axgrade.example/bot)', 'axgrade/1.0'])(
    'lets the AxGrade scan read the one of the site: %s',
    async (userAgent) => {
      const harness = createHarness(llmsGateway());

      await expectOriginAnswer(await harness.serve(scanRequest(userAgent)));
    },
  );

  it.each(['NotAxGradeBot/1.0', 'Reader/2 (about axgrade)', 'axgrader/1.0'])(
    'serves ours to a User-Agent that only resembles the scan: %s',
    async (userAgent) => {
      const harness = createHarness(llmsGateway());

      const response = await harness.serve(scanRequest(userAgent));

      expect(await response.text()).toBe(LLMS_TXT);
    },
  );

  it('never reports the path as origin_owned, whoever answered it', async () => {
    const gateway = llmsGateway();
    const harness = createHarness(gateway);

    await harness.serve(scanRequest('AxGradeBot/1.0'));
    await settle(harness);

    expect(gateway.callsTo(REPORT_ROUTE)).toBe(0);

    await harness.serve(siteRequest(LLMS_PATH));
    await settle(harness);
    await harness.serve(scanRequest('AxGradeBot/1.0'));
    await settle(harness);

    expect(gateway.callsTo(REPORT_ROUTE)).toBe(1);
  });
});
