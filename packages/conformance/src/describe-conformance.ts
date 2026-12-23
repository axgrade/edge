import { afterAll, beforeAll, beforeEach, describe } from 'vitest';
import { type AdapterFactory, AdapterUnderTest } from './adapter-under-test.js';
import { ContractChecks } from './contract-checks.js';
import { SITE_URL } from './defaults.js';
import { ConformanceProfile } from './enums/conformance-profile.enum.js';
import { FakeGateway } from './fake-gateway.js';
import { FixtureOrigin } from './fixture-origin.js';
import { GatewayServer } from './gateway-server.js';
import { describeDiscoveryFiles } from './sections/discovery-files.js';
import { describeDiscoveryReport } from './sections/discovery-report.js';
import { describeGatewayFailures } from './sections/gateway-failures.js';
import { describeGenerationChange } from './sections/generation-change.js';
import { describeLlmsTxt } from './sections/llms-txt.js';
import { describeMarkdown } from './sections/markdown.js';
import { describePassThrough } from './sections/pass-through.js';
import { describeSecurity } from './sections/security.js';
import { describeTelemetrySplit } from './sections/telemetry-split.js';
import { describeTelemetry } from './sections/telemetry.js';
import { describeWebMcp } from './sections/web-mcp.js';

export interface ConformanceOptions {
  profile?: ConformanceProfile;
}

export interface ConformanceRun {
  createAdapter: AdapterFactory;
  profile: ConformanceProfile;
  siteUrl: string;
  originPort: number;
  gatewayPort: number;
  // Constraint: an adapter reached over HTTP lives across tests; the suite asks it here to drop its state before each one.
  resetUrl: string | undefined;
  refreshUrl?: string | undefined;
}

export function describeConformance(
  createAdapter: AdapterFactory,
  options: ConformanceOptions = {},
): void {
  defineConformance({
    createAdapter,
    profile: options.profile ?? ConformanceProfile.Default,
    siteUrl: SITE_URL,
    originPort: 0,
    gatewayPort: 0,
    resetUrl: undefined,
  });
}

export function defineConformance(run: ConformanceRun): void {
  const {
    createAdapter,
    profile,
    siteUrl,
    originPort,
    gatewayPort,
    resetUrl,
    refreshUrl,
  } = run;

  const origin = new FixtureOrigin();
  const gateway = new FakeGateway();
  const gatewayServer = new GatewayServer({ gateway });

  const adapter = new AdapterUnderTest({
    createAdapter,
    origin,
    gatewayServer,
    siteUrl,
    resetUrl,
    refreshUrl,
  });

  const checks = new ContractChecks({
    adapter,
    origin,
    gatewayServer,
    siteUrl,
  });

  const suite = {
    gateway,
    origin,
    gatewayServer,
    adapter,
    checks,
    siteUrl,
    profile,
    startsTwoInstallations: resetUrl === undefined,
    loadsManifestOnRequest: resetUrl === undefined,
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

      // Constraint: a background report of the previous case is not this case's call, and it may still be on its way
      // after a reset. An adapter over HTTP keeps its fixed gateway and dropped its state above; any other gets a new
      // gateway address, which the previous case's adapter does not know.
      if (resetUrl === undefined) {
        await gatewayServer.moveToNewPort();
      } else {
        gatewayServer.reset();
      }
    });

    for (const describeSection of [
      describePassThrough,
      describeMarkdown,
      describeGatewayFailures,
      describeGenerationChange,
      describeDiscoveryFiles,
      describeLlmsTxt,
      describeDiscoveryReport,
      describeWebMcp,
      describeTelemetry,
      describeTelemetrySplit,
      describeSecurity,
    ]) {
      describeSection(suite);
    }
  });
}
