import { type AdapterUnderTest } from '../adapter-under-test.js';
import { type ContractChecks } from '../contract-checks.js';
import { type FakeGateway } from '../fake-gateway.js';
import { type GatewayServer } from '../gateway-server.js';

export interface ConformanceSuite {
  gateway: FakeGateway;
  gatewayServer: GatewayServer;
  adapter: AdapterUnderTest;
  checks: ContractChecks;
  siteUrl: string;
  // Constraint: only a JS adapter can be started twice, with two credentials.
  startsTwoInstallations: boolean;
}
