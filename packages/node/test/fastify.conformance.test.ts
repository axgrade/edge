import { describeConformance } from '@axgrade/edge-conformance';
import { afterAll } from 'vitest';
import { ConformanceHosts } from './support/conformance-hosts.js';
import { startFastify } from './support/framework-hosts.js';

// Constraint: AXG-592 — the host passes the same suite as every adapter, on a real Fastify server.
const hosts = new ConformanceHosts(startFastify);

afterAll(() => hosts.closeAll());

describeConformance((environment) => hosts.adapterFor(environment));
