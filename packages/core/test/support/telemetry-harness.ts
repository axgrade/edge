import { AgentClass } from '../../src/enums/agent-class.enum.js';
import { AgentLevel } from '../../src/enums/agent-level.enum.js';
import { AgentVisitRepresentation } from '../../src/enums/agent-visit-representation.enum.js';
import { GatewayClient } from '../../src/gateway-client.js';
import { resolveConfig } from '../../src/options.js';
import { StepAside } from '../../src/step-aside.js';
import { VisitBatchSender } from '../../src/visit-batch-sender.js';
import { VisitTelemetry } from '../../src/visit-telemetry.js';
import { type VisitRecord } from '../../src/web/visit-event.js';
import { type FakeGateway } from './fake-gateway.js';
import {
  contextWith,
  createClock,
  MINUTE_MS,
  type MutableClock,
  testOptions,
} from './fixtures.js';

export interface TelemetryUnderTest {
  telemetry: VisitTelemetry;
  clock: MutableClock;
}

export function telemetryFor(
  gateway: FakeGateway,
  maxVisitAggregates: number,
): TelemetryUnderTest {
  const clock = createClock();

  const config = {
    ...resolveConfig(testOptions(gateway, { clock })),
    maxVisitAggregates,
    flushThreshold: Number.MAX_SAFE_INTEGER,
  };

  const telemetry = new VisitTelemetry({
    config,
    sender: new VisitBatchSender({
      config,
      gateway: new GatewayClient(config),
      stepAside: new StepAside(config),
    }),
  });

  return { telemetry, clock };
}

export function visitTo(htmlPath: string): VisitRecord {
  return {
    htmlPath,
    classification: {
      agentClass: AgentClass.SearchCrawler,
      level: AgentLevel.Declared,
    },
    representation: AgentVisitRepresentation.Markdown,
    bytes: 10,
  };
}

export async function flush({
  telemetry,
  clock,
}: TelemetryUnderTest): Promise<void> {
  const pending: Promise<unknown>[] = [];

  clock.advance(MINUTE_MS);

  telemetry.afterResponse({
    visit: undefined,
    status: 200,
    context: {
      ...contextWith(new Response()),
      waitUntil: (work) => pending.push(work),
    },
  });

  clock.wake();
  await Promise.all(pending);
}
