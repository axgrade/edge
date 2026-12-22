import { describe, expect, it } from 'vitest';
import { AgentClass } from '../src/enums/agent-class.enum.js';
import { AgentLevel } from '../src/enums/agent-level.enum.js';
import { AgentVisitRepresentation } from '../src/enums/agent-visit-representation.enum.js';
import { type AgentVisitPayload } from '../src/web/visit-event.js';
import { type FakeGateway } from './support/fake-gateway.js';
import {
  createHarness,
  type Harness,
  manifestFixture,
  MARKDOWN,
  MINUTE_MS,
  ORIGIN_HTML,
  servingGateway,
  settle,
  siteRequest,
  START_PATH,
} from './support/fixtures.js';
import {
  ASSISTANT_UA,
  type BotKey,
  BROWSER_AGENT_UA,
  createBotKey,
  DIRECTORY_PATH,
  DIRECTORY_VERSION,
  directoryFor,
  serveDirectory,
  signedRequest,
  type SignedRequestInput,
  type WireDirectory,
} from './support/web-bot-auth.js';

interface RangeVisit {
  clientIp: string;
  request?: Request;
}

interface ClassificationSetup {
  gateway: FakeGateway;
  harness: Harness;
  key: BotKey;
}

const HOUR_SECONDS = 3600;

const CHROME_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';

async function classificationSetup(
  classifiedAgentOptIn: string[] = [],
): Promise<ClassificationSetup> {
  const gateway = servingGateway(
    manifestFixture({
      operatorDirectoryVersion: DIRECTORY_VERSION,
      classifiedAgentOptIn,
    }),
  );

  const key = await createBotKey();

  serveDirectory(gateway, directoryFor(key));

  return { gateway, harness: createHarness(gateway), key };
}

function signedBy(
  { harness, key }: ClassificationSetup,
  changes: Partial<SignedRequestInput> = {},
): Promise<Request> {
  return signedRequest({
    key,
    userAgent: ASSISTANT_UA,
    createdSeconds: harness.clock.now() / 1000,
    ...changes,
  });
}

function uaRequest(userAgent: string): Request {
  return siteRequest(START_PATH, { headers: { 'user-agent': userAgent } });
}

interface NamedCase {
  userAgent: string;
  agentClass: AgentClass;
  operator: string;
  agent: string;
}

interface PendingDirectory {
  release: () => void;
}

function pendingDirectory({
  gateway,
  key,
}: ClassificationSetup): PendingDirectory {
  let release: () => void = () => undefined;

  const answer = new Promise<Response>((resolve) => {
    release = () => {
      resolve(Response.json(directoryFor(key)));
    };
  });

  gateway.answerWith(DIRECTORY_PATH, () => answer);

  return {
    release: () => {
      release();
    },
  };
}

async function namedSetup(): Promise<ClassificationSetup> {
  const setup = await classificationSetup();

  // Order: a first request loads the directory in the background; the visits counted after it are named.

  await setup.harness.serve(siteRequest(START_PATH));
  await settle(setup.harness);

  return setup;
}

function assistantRequest(): Request {
  return siteRequest(START_PATH, { headers: { 'user-agent': ASSISTANT_UA } });
}

function serveFrom(
  { harness }: ClassificationSetup,
  { clientIp, request = assistantRequest() }: RangeVisit,
): Promise<Response> {
  return harness.handler.handle(request, { ...harness.context, clientIp });
}

function directoryWithRanges(key: BotKey, ipRanges: string[]): WireDirectory {
  const directory = directoryFor(key);

  return {
    ...directory,
    operators: directory.operators.map((operator) => ({
      ...operator,
      agents: operator.agents.map((agent) => ({ ...agent, ipRanges })),
    })),
  };
}

function singleAgentDirectory(key: BotKey): WireDirectory {
  const directory = directoryFor(key);

  return {
    ...directory,
    operators: directory.operators.map((operator) => ({
      ...operator,
      agents: operator.agents.slice(0, 1),
    })),
  };
}

async function expectDeclaredAfterFailure(
  setup: ClassificationSetup,
): Promise<void> {
  const response = await setup.harness.serve(await signedBy(setup));

  expect(await response.text()).toBe(ORIGIN_HTML);
  expect(await payloadsOf(setup)).toEqual([DECLARED_ASSISTANT]);
}

async function payloadsOf({
  gateway,
  harness,
}: ClassificationSetup): Promise<AgentVisitPayload[]> {
  harness.clock.advance(MINUTE_MS);
  await harness.serve(siteRequest('/cart'));
  await settle(harness);

  return gateway
    .telemetryBatches()
    .flatMap(({ events }) => events.map(({ payload }) => payload));
}

const VERIFIED_ASSISTANT: AgentVisitPayload = {
  class: AgentClass.AssistantUser,
  operator: 'openai',
  agent: 'ChatGPT-User',
  confidence: AgentLevel.Verified,
  pathTemplate: START_PATH,
  representation: AgentVisitRepresentation.Origin,
  status: 200,
  bytes: 0,
  count: 1,
  windowSeconds: 60,
};

// Constraint: a declared agent the cached directory lists carries its operator and agent.
const NAMED_ASSISTANT: AgentVisitPayload = {
  ...VERIFIED_ASSISTANT,
  confidence: AgentLevel.Declared,
};

const DECLARED_ASSISTANT: AgentVisitPayload = {
  ...NAMED_ASSISTANT,
  operator: undefined,
  agent: undefined,
};

describe('Web Bot Auth', () => {
  it('counts a request signed with a directory key as verified, with its operator and agent', async () => {
    const setup = await classificationSetup();

    const response = await setup.harness.serve(await signedBy(setup));

    expect(await response.text()).toBe(ORIGIN_HTML);
    expect(await payloadsOf(setup)).toEqual([VERIFIED_ASSISTANT]);
  });

  it('names the only agent of the operator whose key signed, behind a browser User-Agent', async () => {
    const setup = await classificationSetup();

    serveDirectory(setup.gateway, singleAgentDirectory(setup.key));
    await setup.harness.serve(await signedBy(setup, { userAgent: CHROME_UA }));

    expect(await payloadsOf(setup)).toEqual([VERIFIED_ASSISTANT]);
  });

  it('names only the operator when it has several agents and the User-Agent names none', async () => {
    const setup = await classificationSetup();

    await setup.harness.serve(await signedBy(setup, { userAgent: CHROME_UA }));

    expect(await payloadsOf(setup)).toEqual([
      { ...VERIFIED_ASSISTANT, class: AgentClass.Other, agent: undefined },
    ] satisfies AgentVisitPayload[]);
  });

  it('keeps a tampered signature declared, named by the directory', async () => {
    const setup = await classificationSetup();

    await setup.harness.serve(
      await signedBy(setup, { signedAuthority: 'other.example' }),
    );

    expect(await payloadsOf(setup)).toEqual([NAMED_ASSISTANT]);
  });

  it('keeps an expired signature declared, named by the directory', async () => {
    const setup = await classificationSetup();

    await setup.harness.serve(
      await signedBy(setup, {
        createdSeconds: setup.harness.clock.now() / 1000 - 2 * HOUR_SECONDS,
      }),
    );

    expect(await payloadsOf(setup)).toEqual([NAMED_ASSISTANT]);
  });

  it('keeps a signature created in the future declared, named by the directory', async () => {
    const setup = await classificationSetup();

    await setup.harness.serve(
      await signedBy(setup, {
        createdSeconds: setup.harness.clock.now() / 1000 + HOUR_SECONDS,
      }),
    );

    expect(await payloadsOf(setup)).toEqual([NAMED_ASSISTANT]);
  });

  it('keeps a signature by an unknown key id declared, named by the directory', async () => {
    const setup = await classificationSetup();

    await setup.harness.serve(await signedBy(setup, { keyId: 'unknown-key' }));

    expect(await payloadsOf(setup)).toEqual([NAMED_ASSISTANT]);
  });

  it('keeps a signature that does not cover Signature-Agent declared, named by the directory', async () => {
    const setup = await classificationSetup();

    await setup.harness.serve(
      await signedBy(setup, { components: ['"@authority"'] }),
    );

    expect(await payloadsOf(setup)).toEqual([NAMED_ASSISTANT]);
  });

  it('keeps a signature by a disabled operator declared', async () => {
    const setup = await classificationSetup();

    serveDirectory(setup.gateway, {
      ...directoryFor(setup.key),
      disabledOperators: ['openai'],
    });

    await setup.harness.serve(await signedBy(setup));

    expect(await payloadsOf(setup)).toEqual([DECLARED_ASSISTANT]);
  });

  it('fetches the directory once per version', async () => {
    const setup = await classificationSetup();

    await setup.harness.serve(await signedBy(setup));
    await setup.harness.serve(await signedBy(setup));
    await settle(setup.harness);

    expect(setup.gateway.callsTo(DIRECTORY_PATH)).toBe(1);
  });
});

describe('published IP ranges', () => {
  const IPV4_INSIDE = '23.98.142.180';
  const IPV6_INSIDE = '2a01:4f8:c0c:1::5';
  const OUTSIDE = '198.51.100.9';

  it('counts a declared agent from a published IPv4 range as verified, with its operator and agent', async () => {
    const setup = await classificationSetup();

    const response = await serveFrom(setup, { clientIp: IPV4_INSIDE });

    expect(await response.text()).toBe(ORIGIN_HTML);
    expect(await payloadsOf(setup)).toEqual([VERIFIED_ASSISTANT]);
  });

  it('counts a declared agent from a published IPv6 range as verified', async () => {
    const setup = await classificationSetup();

    await serveFrom(setup, { clientIp: IPV6_INSIDE });

    expect(await payloadsOf(setup)).toEqual([VERIFIED_ASSISTANT]);
  });

  it('matches an IPv4 visitor a dual-stack socket reports as IPv4-mapped IPv6', async () => {
    const setup = await classificationSetup();

    await serveFrom(setup, { clientIp: `::ffff:${IPV4_INSIDE}` });

    expect(await payloadsOf(setup)).toEqual([VERIFIED_ASSISTANT]);
  });

  it('keeps a declared, named by the directory agent outside every range declared, named by the directory', async () => {
    const setup = await classificationSetup();

    await serveFrom(setup, { clientIp: OUTSIDE });

    expect(await payloadsOf(setup)).toEqual([NAMED_ASSISTANT]);
  });

  it.each(['23.98.142.999', '23.98.142', '2a01:4f8::c0c::5', 'not-an-ip', ''])(
    'keeps a declared agent with the malformed IP %j declared',
    async (clientIp) => {
      const setup = await classificationSetup();

      await serveFrom(setup, { clientIp });

      expect(await payloadsOf(setup)).toEqual([DECLARED_ASSISTANT]);
    },
  );

  it('never matches a malformed published range, and names the declared agent', async () => {
    const setup = await classificationSetup();

    serveDirectory(
      setup.gateway,
      directoryWithRanges(setup.key, [
        '23.98.142.176/33',
        '23.98.142.176',
        '23.98.142.176/x',
        '2a01:4f8::/129',
      ]),
    );

    await serveFrom(setup, { clientIp: IPV4_INSIDE });

    expect(await payloadsOf(setup)).toEqual([NAMED_ASSISTANT]);
  });

  it('keeps a declared agent from the range of a disabled operator declared', async () => {
    const setup = await classificationSetup();

    serveDirectory(setup.gateway, {
      ...directoryFor(setup.key),
      disabledOperators: ['openai'],
    });

    await serveFrom(setup, { clientIp: IPV4_INSIDE });

    expect(await payloadsOf(setup)).toEqual([DECLARED_ASSISTANT]);
  });

  it('keeps a declared agent without a client IP declared, never waits for the directory, and names it once cached', async () => {
    const setup = await classificationSetup();
    const directory = pendingDirectory(setup);

    const response = await setup.harness.serve(assistantRequest());

    expect(await response.text()).toBe(ORIGIN_HTML);

    directory.release();
    await settle(setup.harness);
    await setup.harness.serve(assistantRequest());

    expect(await payloadsOf(setup)).toEqual([
      DECLARED_ASSISTANT,
      NAMED_ASSISTANT,
    ]);
  });

  it('never makes a human from a published range wait for the directory', async () => {
    const setup = await classificationSetup();

    const directory = pendingDirectory(setup);

    const response = await serveFrom(setup, {
      clientIp: IPV4_INSIDE,
      request: siteRequest(START_PATH),
    });

    expect(await response.text()).toBe(ORIGIN_HTML);
    directory.release();
  });

  it('verifies by range after a tampered signature', async () => {
    const setup = await classificationSetup();

    await serveFrom(setup, {
      clientIp: IPV4_INSIDE,
      request: await signedBy(setup, { signedAuthority: 'other.example' }),
    });

    expect(await payloadsOf(setup)).toEqual([VERIFIED_ASSISTANT]);
  });
});

describe('declared agents', () => {
  it('keeps an agent User-Agent with an ordinary Accept declared and never waits for the directory', async () => {
    const setup = await classificationSetup();

    const directory = pendingDirectory(setup);

    const response = await setup.harness.serve(assistantRequest());

    expect(await response.text()).toBe(ORIGIN_HTML);

    directory.release();

    expect(await payloadsOf(setup)).toEqual([DECLARED_ASSISTANT]);
  });

  it.each<NamedCase>([
    {
      userAgent:
        'Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)',
      agentClass: AgentClass.TrainingCrawler,
      operator: 'openai',
      agent: 'GPTBot',
    },
    {
      userAgent: 'Mozilla/5.0 (compatible; gptbot/1.2)',
      agentClass: AgentClass.TrainingCrawler,
      operator: 'openai',
      agent: 'GPTBot',
    },
    {
      userAgent: 'Mozilla/5.0 (compatible; OAI-SearchBot/1.0)',
      agentClass: AgentClass.SearchCrawler,
      operator: 'openai',
      agent: 'OAI-SearchBot',
    },
    {
      userAgent:
        'Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)',
      agentClass: AgentClass.TrainingCrawler,
      operator: 'anthropic',
      agent: 'ClaudeBot',
    },
    {
      userAgent: 'Mozilla/5.0 (compatible; bingbot/2.0)',
      agentClass: AgentClass.SearchCrawler,
      operator: 'microsoft',
      agent: 'bingbot',
    },
  ])(
    'names $userAgent from the cached directory, whatever its case',
    async ({ userAgent, agentClass, operator, agent }) => {
      const setup = await namedSetup();

      await setup.harness.serve(uaRequest(userAgent));

      expect(await payloadsOf(setup)).toEqual([
        {
          ...NAMED_ASSISTANT,
          class: agentClass,
          operator,
          agent,
        } satisfies AgentVisitPayload,
      ]);
    },
  );

  it('counts an unknown bot as other, with no operator or agent', async () => {
    const setup = await namedSetup();

    await setup.harness.serve(
      siteRequest(START_PATH, {
        headers: { 'user-agent': 'UnknownBot/1.0', accept: 'text/markdown' },
      }),
    );

    expect(await payloadsOf(setup)).toEqual([
      {
        ...DECLARED_ASSISTANT,
        class: AgentClass.Other,
        representation: AgentVisitRepresentation.Markdown,
        bytes: new TextEncoder().encode(MARKDOWN).byteLength,
      } satisfies AgentVisitPayload,
    ]);
  });

  it('classifies a token bot without the directory, with no operator or agent', async () => {
    const setup = await classificationSetup();

    const directory = pendingDirectory(setup);

    await setup.harness.serve(
      uaRequest('Mozilla/5.0 (compatible; GPTBot/1.2)'),
    );

    directory.release();

    expect(await payloadsOf(setup)).toEqual([
      {
        ...DECLARED_ASSISTANT,
        class: AgentClass.TrainingCrawler,
      } satisfies AgentVisitPayload,
    ]);
  });
});

describe('classification and negotiation', () => {
  it('serves markdown to a verified agent whose class the manifest opted in', async () => {
    const setup = await classificationSetup([AgentClass.AssistantUser]);

    const response = await setup.harness.serve(await signedBy(setup));

    expect(await response.text()).toBe(MARKDOWN);
  });

  it('never opts in a verified agent_browser', async () => {
    const setup = await classificationSetup([AgentClass.AgentBrowser]);

    const response = await setup.harness.serve(
      await signedBy(setup, { userAgent: BROWSER_AGENT_UA }),
    );

    expect(await response.text()).toBe(ORIGIN_HTML);
  });
});

describe('operator directory failures', () => {
  it('keeps the declared classification and serves the page after a 500', async () => {
    const setup = await classificationSetup();

    setup.gateway.answerWithStatus(DIRECTORY_PATH, 500);

    await expectDeclaredAfterFailure(setup);
  });

  it('keeps the declared classification and serves the page after a garbage body', async () => {
    const setup = await classificationSetup();

    setup.gateway.answerGarbage(DIRECTORY_PATH, '{"operators":');

    await expectDeclaredAfterFailure(setup);
  });

  it('keeps the declared classification and serves the page while the gateway is slow', async () => {
    const setup = await classificationSetup();

    setup.gateway.answerSlowly(DIRECTORY_PATH);

    await expectDeclaredAfterFailure(setup);
  });

  it('keeps the declared classification when the directory is of another version', async () => {
    const setup = await classificationSetup();

    serveDirectory(setup.gateway, { ...directoryFor(setup.key), version: 8 });

    await expectDeclaredAfterFailure(setup);
  });

  it('never asks for an unpublished directory version', async () => {
    const gateway = servingGateway(
      manifestFixture({ operatorDirectoryVersion: 'none' }),
    );

    const harness = createHarness(gateway);
    const setup = { gateway, harness, key: await createBotKey() };

    await harness.serve(await signedBy(setup));
    await settle(harness);

    expect(
      gateway
        .calledPaths()
        .filter((path) => path.includes('operator-directory')),
    ).toEqual([]);
  });
});

describe('security', () => {
  it('never sends the signature headers or the User-Agent to the gateway', async () => {
    const setup = await classificationSetup();

    await setup.harness.serve(await signedBy(setup));

    await payloadsOf(setup);

    const sent = setup.gateway.receivedRequests();

    expect(
      sent.filter(
        ({ headers }) =>
          headers.has('signature') ||
          headers.has('signature-input') ||
          headers.has('signature-agent'),
      ),
    ).toEqual([]);

    expect(JSON.stringify(setup.gateway.telemetryBatches())).not.toContain(
      ASSISTANT_UA,
    );
  });

  it('never sends the client IP to the gateway, in a request or in telemetry', async () => {
    const setup = await classificationSetup();
    const clientIp = '23.98.142.180';

    await serveFrom(setup, { clientIp });

    await payloadsOf(setup);

    const sent = setup.gateway.receivedRequests();

    expect(
      sent.filter(
        ({ url, headers }) =>
          url.includes(clientIp) ||
          [...headers.values()].some((header) => header.includes(clientIp)),
      ),
    ).toEqual([]);

    expect(JSON.stringify(setup.gateway.telemetryBatches())).not.toContain(
      clientIp,
    );
  });
});
