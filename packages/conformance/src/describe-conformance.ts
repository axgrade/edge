import { afterAll, beforeAll, beforeEach, describe } from 'vitest';
import { type AdapterFactory, AdapterUnderTest } from './adapter-under-test.js';
import { ContractChecks } from './contract-checks.js';
import { SITE_URL } from './defaults.js';
import { FakeGateway } from './fake-gateway.js';
import { FixtureOrigin } from './fixture-origin.js';
import { GatewayServer } from './gateway-server.js';
import { describeDiscoveryFiles } from './sections/discovery-files.js';
import { describeGatewayFailures } from './sections/gateway-failures.js';
import { describeMarkdown } from './sections/markdown.js';
import { describePassThrough } from './sections/pass-through.js';
import { describeSecurity } from './sections/security.js';
import { describeTelemetrySplit } from './sections/telemetry-split.js';
import { describeTelemetry } from './sections/telemetry.js';

export interface ConformanceRun {
  createAdapter: AdapterFactory;
  siteUrl: string;
  originPort: number;
  gatewayPort: number;
  // Constraint: an adapter reached over HTTP lives across tests; the suite asks it here to drop its state before each one.
  resetUrl: string | undefined;
}

export function describeConformance(createAdapter: AdapterFactory): void {
  defineConformance({
    createAdapter,
    siteUrl: SITE_URL,
    originPort: 0,
    gatewayPort: 0,
    resetUrl: undefined,
  });
}

export function defineConformance(run: ConformanceRun): void {
  const { createAdapter, siteUrl, originPort, gatewayPort, resetUrl } = run;

  const origin = new FixtureOrigin();
  const gateway = new FakeGateway();
  const gatewayServer = new GatewayServer({ gateway });

  const adapter = new AdapterUnderTest({
    createAdapter,
    origin,
    gatewayServer,
    siteUrl,
    resetUrl,
  });

  const checks = new ContractChecks({
    adapter,
    origin,
    gatewayServer,
    siteUrl,
  });

  const suite = {
    gateway,
    gatewayServer,
    adapter,
    checks,
    siteUrl,
    startsTwoInstallations: resetUrl === undefined,
  };

  describe('edge conformance', () => {
    beforeAll(() =>
      Promise.all([origin.start(originPort), gatewayServer.start(gatewayPort)]),
    );

    afterAll(() => Promise.all([origin.close(), gatewayServer.close()]));

    beforeEach(async () => {
      origin.reset();
      gateway.reset();
      gatewayServer.reset();
      await adapter.restart();
    });

    describePassThrough(suite);
    describeMarkdown(suite);
    describeGatewayFailures(suite);
    describeDiscoveryFiles(suite);
    describeTelemetry(suite);
    describeTelemetrySplit(suite);
    describeSecurity(suite);
  });
}
