import { describe, expect, it } from 'vitest';
import { DEFAULTS } from '../src/defaults.js';
import { type FakeGateway, MANIFEST_PATH } from './support/fake-gateway.js';
import {
  AUTHORIZATION,
  createClock,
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
import {
  FakeIdentity,
  INSTALLATION,
  TOKEN_LIFETIME_MS,
} from './support/identity.js';
import { createKeylessHarness } from './support/keyless.js';

const PROBE = '/_axgrade/probe/nonce_123';
const NOT_CONNECTED = 401;
const FIRST_BEARER = 'Bearer token-1';
const EXCHANGE_DOWN = 'exchange down';

function credentialsAt(gateway: FakeGateway): (string | null)[][] {
  return gateway
    .receivedRequests()
    .map(({ headers }) => [
      headers.get('authorization'),
      headers.get('x-axgrade-installation'),
    ]);
}

function connect(gateway: FakeGateway): void {
  gateway.serveManifest(manifestFixture());
  gateway.serveProbe('nonce_123', 'ok');
}

describe('an installation without a key', () => {
  it('sends the exchanged token and its public id on every call', async () => {
    const gateway = servingGateway();
    const harness = createKeylessHarness(gateway, createClock());

    const response = await harness.serve(startRequest());

    expect(await response.text()).toBe(MARKDOWN);

    expect(credentialsAt(gateway)).toEqual([
      [FIRST_BEARER, INSTALLATION],
      [FIRST_BEARER, INSTALLATION],
    ]);
  });

  it('ignores the identity while there is a key', async () => {
    const gateway = servingGateway();
    const identity = new FakeIdentity(createClock());

    await createHarness(gateway, { identity }).serve(startRequest());

    expect(identity.exchanges).toBe(0);

    expect(credentialsAt(gateway)).toEqual([
      [AUTHORIZATION, null],
      [AUTHORIZATION, null],
    ]);
  });

  it('never calls the gateway without a token', async () => {
    const gateway = servingGateway();
    const harness = createKeylessHarness(gateway, createClock());

    harness.identity.loseToken();

    await expectOriginAnswer(await harness.serve(startRequest()));
    await expectOriginAnswer(await harness.serve(siteRequest(PROBE)));

    expect(gateway.receivedRequests()).toHaveLength(0);
  });
});

describe('the exchange', () => {
  it('is shared by concurrent requests', async () => {
    const harness = createKeylessHarness(servingGateway(), createClock());

    const answers = await Promise.all(
      Array.from({ length: 5 }, () => harness.serve(startRequest())),
    );

    const texts = await Promise.all(answers.map((answer) => answer.text()));

    expect(texts).toEqual(Array.from({ length: 5 }, () => MARKDOWN));
    expect(harness.identity.exchanges).toBe(1);
  });

  it('is shared by concurrent probes, which do not wait for a manifest', async () => {
    const gateway = servingGateway();

    gateway.serveProbe('nonce_123', 'ok');
    const harness = createKeylessHarness(gateway, createClock());

    await Promise.all([
      harness.serve(siteRequest(PROBE)),
      harness.serve(siteRequest(PROBE)),
    ]);

    expect(harness.identity.exchanges).toBe(1);
  });

  it('is repeated only near the end of the token', async () => {
    const gateway = servingGateway();
    const harness = createKeylessHarness(gateway, createClock());

    await harness.serve(startRequest());

    harness.clock.advance(TOKEN_LIFETIME_MS - 2 * MINUTE_MS);
    await harness.serve(startRequest());
    const beforeTheMargin = harness.identity.exchanges;

    harness.clock.advance(MINUTE_MS);
    await harness.serve(siteRequest(PROBE));

    expect(beforeTheMargin).toBe(1);
    expect(harness.identity.exchanges).toBe(2);
    expect(credentialsAt(gateway).at(-1)).toContain('Bearer token-2');
  });

  it('passes every request to the origin when it fails, and waits before the next try', async () => {
    const gateway = servingGateway();
    const harness = createKeylessHarness(gateway, createClock());

    harness.identity.failWith(new Error(EXCHANGE_DOWN));

    await expectOriginAnswer(await harness.serve(startRequest()));
    await expectOriginAnswer(await harness.serve(siteRequest(PROBE)));

    expect(gateway.receivedRequests()).toHaveLength(0);
    expect(harness.identity.exchanges).toBe(1);
  });

  it('recovers after a failure', async () => {
    const harness = createKeylessHarness(servingGateway(), createClock());

    harness.identity.failWith(new Error(EXCHANGE_DOWN));
    await harness.serve(startRequest());
    harness.identity.failWith(undefined);
    harness.clock.advance(DEFAULTS.manifestRetryMs);

    const response = await harness.serve(startRequest());

    expect(await response.text()).toBe(MARKDOWN);
  });

  it('keeps a token that is still valid when its renewal fails, and never sends an expired one', async () => {
    const gateway = servingGateway();
    const harness = createKeylessHarness(gateway, createClock());

    await harness.serve(startRequest());
    harness.identity.failWith(new Error(EXCHANGE_DOWN));

    harness.clock.advance(TOKEN_LIFETIME_MS - MINUTE_MS / 2);
    await harness.serve(siteRequest(PROBE));
    const whileValid = gateway.receivedRequests().length;

    harness.clock.advance(MINUTE_MS);
    await harness.serve(siteRequest(PROBE));

    expect(credentialsAt(gateway).at(-1)).toContain(FIRST_BEARER);
    expect(gateway.receivedRequests()).toHaveLength(whileValid);
  });
});

describe('connecting the installation', () => {
  it('answers the probe while the manifest is refused, then asks for the manifest again', async () => {
    const gateway = servingGateway();

    gateway.answerWithStatus(MANIFEST_PATH, NOT_CONNECTED);
    const harness = createKeylessHarness(gateway, createClock());

    await expectOriginAnswer(await harness.serve(startRequest()));

    connect(gateway);
    const probe = await harness.serve(siteRequest(PROBE));
    const page = await harness.serve(startRequest());

    await settle(harness);

    expect(await probe.text()).toBe('ok');
    expect(await page.text()).toBe(MARKDOWN);
    expect(gateway.callsTo(MANIFEST_PATH)).toBe(2);
  });

  it('keeps waiting to ask for the manifest when the probe is refused', async () => {
    const gateway = servingGateway();

    gateway.answerWithStatus(MANIFEST_PATH, NOT_CONNECTED);
    gateway.answerWithStatus(PROBE.replace('_axgrade', 'v1/edge'), 404);
    const harness = createKeylessHarness(gateway, createClock());

    await harness.serve(startRequest());
    await harness.serve(siteRequest(PROBE));
    await expectOriginAnswer(await harness.serve(startRequest()));

    expect(gateway.callsTo(MANIFEST_PATH)).toBe(1);
  });

  it('does not forward the probe of a revoked key', async () => {
    const gateway = servingGateway();

    gateway.answerWithStatus(MANIFEST_PATH, NOT_CONNECTED);
    gateway.serveProbe('nonce_123', 'ok');
    const harness = createHarness(gateway);

    await harness.serve(startRequest());

    await expectOriginAnswer(await harness.serve(siteRequest(PROBE)));
  });
});
