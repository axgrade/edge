import { describe, expect, it, vi } from 'vitest';
import { GATEWAY_PATH, TELEMETRY_LIMITS } from '../contract.js';
import { PAGE, SLOW_TEST_TIMEOUT_MS, WARM_UP_PATH } from '../defaults.js';
import { AgentClass } from '../enums/agent-class.enum.js';
import { AgentConfidence } from '../enums/agent-confidence.enum.js';
import {
  NAMED_AGENTS,
  type NamedAgent,
  PUBLISHED_DIRECTORY_VERSION,
} from '../fixture-text.js';
import { agentMarkdownRequest, telemetryVisits } from '../visitor-requests.js';
import { telemetryBatchOf, type VisitPayload } from '../wire-shapes.js';
import { type ConformanceSuite } from './suite.js';

const UNKNOWN_BOT = 'UnknownBot';

interface ExpectedVisit {
  class: string;
  operator: string | undefined;
  agent: string | undefined;
  confidence: string;
}

interface DeclaredVisit {
  path: string;
  userAgent: string;
  expected: ExpectedVisit;
}

function declaredVisits(): DeclaredVisit[] {
  const named = NAMED_AGENTS.map(
    ({ agentClass, operator, agent }: NamedAgent, index): DeclaredVisit => {
      // Constraint: the User-Agent names the agent in any case; the directory pattern matches it case-insensitively.
      const name = index % 2 === 0 ? agent.toLowerCase() : agent.toUpperCase();

      return {
        path: `${PAGE.telemetry}-${agent.toLowerCase()}`,
        userAgent: `Mozilla/5.0 (compatible; ${name}/1.2)`,
        expected: {
          class: agentClass,
          operator,
          agent,
          confidence: AgentConfidence.Declared,
        },
      };
    },
  );

  return [
    ...named,
    {
      path: `${PAGE.telemetry}-unknown-bot`,
      userAgent: `Mozilla/5.0 (compatible; ${UNKNOWN_BOT}/1.0)`,
      expected: {
        class: AgentClass.Other,
        operator: undefined,
        agent: undefined,
        confidence: AgentConfidence.Declared,
      },
    },
  ];
}

function expectedOf({
  class: agentClass,
  operator,
  agent,
  confidence,
}: VisitPayload): ExpectedVisit {
  return { class: agentClass, operator, agent, confidence };
}

export function describeAgentClassification({
  gateway,
  gatewayServer,
  adapter,
  checks,
}: ConformanceSuite): void {
  const loadDirectory = async (): Promise<void> => {
    // Constraint: WordPress refreshes the manifest via WP-Cron, so it must outlive the test's timeout.
    gateway.serveManifest({
      ttlSeconds: (SLOW_TEST_TIMEOUT_MS * 2) / 1000,
      operatorDirectoryVersion: PUBLISHED_DIRECTORY_VERSION,
    });

    await adapter.prepareManifest();
    // Order: a classified request loads the directory without waiting; the declared visits come once it is in.
    await checks.servesMarkdownAt(WARM_UP_PATH);

    await gatewayServer.untilCalls(
      GATEWAY_PATH.operatorDirectory + PUBLISHED_DIRECTORY_VERSION,
      1,
    );

    await checks.servesMarkdownAt(WARM_UP_PATH);
  };

  const sentPayloads = (): VisitPayload[] =>
    gatewayServer
      .callsTo(GATEWAY_PATH.telemetry)
      .flatMap((call) => telemetryBatchOf(call).events)
      .map(({ payload }) => payload);

  describe('agent classification from the operator directory', () => {
    it(
      'names a declared agent with its directory class, operator and agent, and leaves an unknown bot other',
      async () => {
        const visits = declaredVisits();

        await loadDirectory();

        await adapter.sendAll(
          visits.map(({ path, userAgent }) =>
            agentMarkdownRequest(path, userAgent),
          ),
        );

        // Order: the warm-up, the declared visits and this burst make exactly one full batch.
        await adapter.sendAll(
          telemetryVisits(
            PAGE.telemetry,
            TELEMETRY_LIMITS.maxBatchEvents - visits.length - 1,
          ),
        );

        // Order: a host may send the warm-up visits in a burst flush of their own before the full batch.
        await vi.waitFor(
          () => {
            expect(
              visits.every(({ path }) =>
                sentPayloads().some(
                  ({ pathTemplate }) => pathTemplate === path,
                ),
              ),
            ).toBe(true);
          },
          { timeout: SLOW_TEST_TIMEOUT_MS, interval: 250 },
        );

        const payloads = sentPayloads();

        expect(
          visits.map(({ path }) =>
            payloads
              .filter(({ pathTemplate }) => pathTemplate === path)
              .map(expectedOf),
          ),
        ).toEqual(visits.map(({ expected }) => [expected]));
      },
      SLOW_TEST_TIMEOUT_MS,
    );
  });
}
