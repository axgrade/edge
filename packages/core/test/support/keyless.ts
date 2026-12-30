import { type FakeGateway } from './fake-gateway.js';
import { createHarness, type Harness } from './fixtures.js';
import { FakeIdentity } from './identity.js';

export interface KeylessHarness extends Harness {
  identity: FakeIdentity;
}

export function createKeylessHarness(
  gateway: FakeGateway,
  clock: Harness['clock'],
): KeylessHarness {
  const identity = new FakeIdentity(clock);

  return {
    ...createHarness(gateway, { key: undefined, identity, clock }),
    clock,
    identity,
  };
}
