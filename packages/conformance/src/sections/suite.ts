import { type AdapterUnderTest } from '../adapter-under-test.js';
import { type ContractChecks } from '../contract-checks.js';
import { type ConformanceProfile } from '../enums/conformance-profile.enum.js';
import { type FakeGateway } from '../fake-gateway.js';
import { type FixtureOrigin } from '../fixture-origin.js';
import { type GatewayServer } from '../gateway-server.js';

export interface ConformanceSuite {
  gateway: FakeGateway;
  origin: FixtureOrigin;
  gatewayServer: GatewayServer;
  adapter: AdapterUnderTest;
  checks: ContractChecks;
  siteUrl: string;
  profile: ConformanceProfile;
  // Constraint: only a JS adapter can be started twice, with two keys.
  startsTwoInstallations: boolean;
}
