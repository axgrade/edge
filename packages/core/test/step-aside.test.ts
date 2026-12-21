import { describe, expect, it } from 'vitest';
import { AgentVisitRepresentation } from '../src/enums/agent-visit-representation.enum.js';
import { type StepAsideSignal } from '../src/index.js';
import { sha256Hex } from '../src/web/request-path.js';
import { NOT_EXHAUSTED } from './support/fake-gateway.js';
import {
  createHarness,
  expectOriginAnswer,
  manifestFixture,
  MARKDOWN,
  MINUTE_MS,
  servingGateway,
  settle,
  siteRequest,
  startRequest,
} from './support/fixtures.js';

const EXHAUSTED_UNTIL_RENEWAL: StepAsideSignal = {
  quotaExhausted: true,
  renewsAt: '2026-12-14T12:10:00.000Z',
};

const EXHAUSTED_WITHOUT_RENEWAL: StepAsideSignal = {
  quotaExhausted: true,
  renewsAt: null,
};

describe('step-aside (ADR-380)', () => {
  it('passes markdown requests to the origin while the manifest says the quota is exhausted, and still counts them', async () => {
    const gateway = servingGateway(
      manifestFixture({ stepAside: EXHAUSTED_WITHOUT_RENEWAL }),
    );

    const harness = createHarness(gateway);

    const response = await harness.serve(startRequest());

    harness.clock.advance(MINUTE_MS);
    await harness.serve(siteRequest('/cart'));
    await settle(harness);

    await expectOriginAnswer(response);

    expect(gateway.telemetryBatches()).toMatchObject([
      {
        events: [
          {
            payload: {
              representation: AgentVisitRepresentation.Origin,
              status: 200,
              bytes: 0,
            },
          },
        ],
      },
    ]);
  });

  it('keeps adding the Link alternate to html while stepping aside', async () => {
    const harness = createHarness(
      servingGateway(
        manifestFixture({
          stepAside: EXHAUSTED_WITHOUT_RENEWAL,
          pathHashes: [await sha256Hex('/docs/start')],
        }),
      ),
    );

    const response = await harness.serve(siteRequest('/docs/start'));

    expect(response.headers.get('link')).toBe(
      '</docs/start.md>; rel="alternate"; type="text/markdown"',
    );
  });

  it('steps aside after a telemetry receipt says the quota is exhausted, until renewsAt passes', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    gateway.acceptTelemetry(EXHAUSTED_UNTIL_RENEWAL);
    await harness.serve(startRequest());
    harness.clock.advance(MINUTE_MS);
    await harness.serve(siteRequest('/cart'));
    await settle(harness);

    const duringStepAside = await harness.serve(startRequest());

    harness.clock.advance(10 * MINUTE_MS);
    const afterRenewal = await harness.serve(startRequest());

    await expectOriginAnswer(duringStepAside);
    expect(await afterRenewal.text()).toBe(MARKDOWN);
  });

  it('resumes markdown when a later receipt says the quota is no longer exhausted', async () => {
    const gateway = servingGateway();
    const harness = createHarness(gateway);

    gateway.acceptTelemetry(EXHAUSTED_WITHOUT_RENEWAL);
    await harness.serve(startRequest());
    harness.clock.advance(MINUTE_MS);
    await harness.serve(siteRequest('/cart'));
    await settle(harness);
    gateway.acceptTelemetry(NOT_EXHAUSTED);
    harness.clock.advance(MINUTE_MS);
    await harness.serve(startRequest());
    await settle(harness);

    const response = await harness.serve(startRequest());

    expect(await response.text()).toBe(MARKDOWN);
  });
});
