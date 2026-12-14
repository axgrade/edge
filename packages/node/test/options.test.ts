import { afterEach, describe, expect, it, vi } from 'vitest';
import { type NodeEdgeConfig, resolveConfig } from '../src/options.js';
import { GATEWAY_URL, KEY, VERIFIED_HOST } from './support/fixtures.js';

const OTHER_GATEWAY = 'https://other-gateway.test';

const EDGE_IDENTITY = {
  runtime: 'node',
  version: '0.0.0',
  build: '0'.repeat(64),
};

describe('configuration', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('reads the edge key and the optional gateway URL from the environment', () => {
    vi.stubEnv('AXGRADE_EDGE_KEY', KEY);
    vi.stubEnv('AXGRADE_EDGE_GATEWAY_URL', GATEWAY_URL);

    expect(resolveConfig({})).toEqual({
      edge: { key: KEY, gatewayUrl: GATEWAY_URL, ...EDGE_IDENTITY },
      hosts: [],
    } satisfies NodeEdgeConfig);
  });

  it('leaves the gateway URL to the core default when none is set', () => {
    vi.stubEnv('AXGRADE_EDGE_KEY', KEY);
    vi.stubEnv('AXGRADE_EDGE_GATEWAY_URL', undefined);

    expect(resolveConfig({})).toEqual({
      edge: { key: KEY, ...EDGE_IDENTITY },
      hosts: [],
    } satisfies NodeEdgeConfig);
  });

  it('lets explicit options override the environment and normalises the verified hosts', () => {
    vi.stubEnv('AXGRADE_EDGE_KEY', KEY);
    vi.stubEnv('AXGRADE_EDGE_GATEWAY_URL', GATEWAY_URL);

    expect(
      resolveConfig({
        gatewayUrl: OTHER_GATEWAY,
        hosts: [` ${VERIFIED_HOST.toUpperCase()} `],
      }),
    ).toEqual({
      edge: { key: KEY, gatewayUrl: OTHER_GATEWAY, ...EDGE_IDENTITY },
      hosts: [VERIFIED_HOST],
    } satisfies NodeEdgeConfig);
  });

  it('stays off without an edge key', () => {
    vi.stubEnv('AXGRADE_EDGE_KEY', undefined);

    expect(resolveConfig({ gatewayUrl: GATEWAY_URL })).toEqual({
      edge: undefined,
      hosts: [],
    } satisfies NodeEdgeConfig);
  });
});
