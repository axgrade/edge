import { describe, expect, it } from 'vitest';
import { MANIFEST_PATH } from './support/fake-gateway.js';
import {
  createHarness,
  manifestFixture,
  MARKDOWN,
  markdownRequest,
  servingGateway,
  UNKNOWN_MAJOR_MANIFEST,
  ORIGIN_HTML,
} from './support/fixtures.js';

describe('manifest validation', () => {
  it('accepts a manifest of the supported contract with extra fields', async () => {
    const gateway = servingGateway();

    gateway.answerGarbage(
      MANIFEST_PATH,
      JSON.stringify({ ...manifestFixture(), extra: true }),
    );

    const harness = createHarness(gateway);

    const response = await harness.serve(markdownRequest('/docs/a'));

    expect(await response.text()).toBe(MARKDOWN);
  });

  it.each([
    ['null', null],
    ['a string', 'manifest'],
    ['a missing generation', { ...manifestFixture(), generationId: undefined }],
    ['a negative ttl', manifestFixture({ ttlSeconds: -1 })],
    ['a ttl given as text', { ...manifestFixture(), ttlSeconds: '300' }],
    ['non-string prefixes', { ...manifestFixture(), approvedPrefixes: [1] }],
    ['an unknown major', UNKNOWN_MAJOR_MANIFEST],
  ])('passes everything through for %s', async (_name, candidate) => {
    const gateway = servingGateway();

    gateway.answerGarbage(MANIFEST_PATH, JSON.stringify(candidate));
    const harness = createHarness(gateway);

    const response = await harness.serve(markdownRequest('/docs/a'));

    expect(await response.text()).toBe(ORIGIN_HTML);
  });
});
