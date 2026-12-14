import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GATEWAY_URL,
  type DiscoveryFileEntry,
} from '../src/contract.js';
import { createEdgeHandler } from '../src/index.js';
import { parseManifest, trustedUrlOf } from '../src/web/gateway-input.js';
import { KEY, manifestFixture, siteRequest } from './support/fixtures.js';

const TEXT_TYPE = 'text/plain; charset=utf-8';

function manifestText(overrides: Record<string, unknown>): string {
  return JSON.stringify({ ...manifestFixture(), ...overrides });
}

describe('gateway URLs', () => {
  it.each([
    'https://public.axgrade.test/v1/agent-surface/acme/llms.txt',
    'http://localhost:4802/llms.txt',
    'http://127.0.0.1:4802/llms.txt',
    'http://127.12.0.9/llms.txt',
    'http://[::1]:4802/llms.txt',
  ])('trusts %s', (url) => {
    expect(trustedUrlOf(url)).toBe(url);
  });

  it.each([
    'http://public.axgrade.test/llms.txt',
    'http://128.0.0.1/llms.txt',
    'http://localhost.evil.test/llms.txt',
    'ftp://public.axgrade.test/llms.txt',
    '/v1/agent-surface/acme/llms.txt',
    'not a url',
    42,
    null,
  ])('rejects %s', (url) => {
    expect(trustedUrlOf(url)).toBeUndefined();
  });

  it('drops a discovery file whose url is not https, keeps the others and the manifest', () => {
    const manifest = parseManifest(
      manifestText({
        files: [
          {
            path: '/llms.txt',
            url: 'http://public.axgrade.test/llms.txt',
            contentType: TEXT_TYPE,
          },
          {
            path: '/agents.md',
            url: 'https://public.axgrade.test/agents.md',
            contentType: TEXT_TYPE,
          },
          { path: '/broken' },
        ],
      }),
    );

    expect(manifest?.files).toEqual([
      {
        path: '/agents.md',
        url: 'https://public.axgrade.test/agents.md',
        contentType: TEXT_TYPE,
      },
    ] satisfies DiscoveryFileEntry[]);
  });

  it('drops an mcpUrl that is not https and keeps the manifest', () => {
    const manifest = parseManifest(
      manifestText({ mcpUrl: 'http://mcp.axgrade.test/mcp/acme' }),
    );

    expect(manifest).toBeDefined();
    expect(manifest?.mcpUrl).toBeUndefined();
  });

  it('keeps an https mcpUrl', () => {
    expect(parseManifest(manifestText({}))?.mcpUrl).toBe(
      manifestFixture().mcpUrl,
    );
  });

  it('rejects a manifest whose files is not a list', () => {
    expect(parseManifest(manifestText({ files: 'llms.txt' }))).toBeUndefined();
  });

  it('ignores a gatewayUrl that is neither https nor loopback and asks the default gateway', async () => {
    const asked: string[] = [];

    const handler = createEdgeHandler({
      key: KEY,
      gatewayUrl: 'http://edge.axgrade.test',
      runtime: 'test',
      version: '0.0.0',
      build: '0'.repeat(64),
      fetch: (input) => {
        asked.push(new Request(input).url);

        return Promise.resolve(new Response(null, { status: 503 }));
      },
    });

    await handler.handle(siteRequest('/docs/a'), {
      next: () => Promise.resolve(new Response('origin')),
    });

    expect(asked.length).toBeGreaterThan(0);

    expect(asked.every((url) => url.startsWith(DEFAULT_GATEWAY_URL))).toBe(
      true,
    );
  });
});
