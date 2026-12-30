import { describe, expect, it } from 'vitest';
import { domainProofResponse, type IssuedToken } from '../src/index.js';
import { type DomainProofInput } from '../src/web/domain-proof.js';
import { parseIssuedToken } from '../src/web/issued-token.js';

const HOST = 'shop.example';
const PATH = '/.well-known/axgrade-domain-verification.txt';
const PROOF = 'axgrade-domain=abc123';

function answerTo(
  address: string,
  changes: Partial<DomainProofInput> = {},
): Response | undefined {
  return domainProofResponse({
    method: 'GET',
    url: new URL(address),
    domainProof: PROOF,
    hosts: [HOST],
    ...changes,
  });
}

describe('the domain proof', () => {
  it('is the exact text, as plain text that no cache keeps', async () => {
    const response = answerTo(`https://${HOST}${PATH}`);

    expect(response?.status).toBe(200);
    expect(await response?.text()).toBe(PROOF);

    expect([...(response?.headers ?? [])]).toEqual([
      ['cache-control', 'no-store'],
      ['content-type', 'text/plain; charset=utf-8'],
      ['x-content-type-options', 'nosniff'],
    ]);
  });

  it('answers HEAD without a body', async () => {
    const response = answerTo(`https://${HOST}${PATH}`, { method: 'HEAD' });

    expect(response?.status).toBe(200);
    expect(await response?.text()).toBe('');
  });

  it.each<Partial<DomainProofInput>>([
    { url: new URL(`https://preview.example${PATH}`) },
    { url: new URL(`https://${HOST}${PATH}/x`) },
    { method: 'POST' },
    { hosts: [] },
  ])('leaves any other request to the site: %o', (changes) => {
    expect(answerTo(`https://${HOST}${PATH}`, changes)).toBeUndefined();
  });
});

describe('the answer of a token exchange', () => {
  it('gives the token and its expiry in milliseconds', () => {
    expect(parseIssuedToken('{"token":"t","expiry":2}')).toEqual({
      token: 't',
      expiresAt: 2000,
    } satisfies IssuedToken);
  });

  it.each([
    '',
    '[]',
    '{"token":"t"}',
    '{"expiry":2}',
    '{"token":1,"expiry":2}',
  ])('refuses %j', (text) => {
    expect(parseIssuedToken(text)).toBeUndefined();
  });
});
