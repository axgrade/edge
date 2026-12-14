import { describe, expect, it } from 'vitest';
import { ADDED_LINK } from '../contract-checks.js';
import {
  alternateLink,
  authorizationFor,
  GATEWAY_PATH,
  GATEWAY_QUERY,
  HEADER,
  markdownTwinOf,
  PROBE_CACHE_CONTROL,
  SITE_PROBE_PREFIX,
} from '../contract.js';
import {
  CREDENTIAL,
  GUIDE_PATH,
  HASH_APPROVED_PATH,
  ORIGIN_LINK,
  ORIGIN_PATH,
  PAGE,
  PROBE_NONCE,
} from '../defaults.js';
import {
  headRequest,
  htmlRequest,
  markdownRequest,
} from '../visitor-requests.js';
import { type ConformanceSuite } from './suite.js';

export function describeMarkdown({
  gatewayServer,
  adapter,
  checks,
  siteUrl,
}: ConformanceSuite): void {
  describe('markdown representation of an approved path', () => {
    it('serves the representation to GET with Accept: text/markdown', async () => {
      await checks.servesMarkdownAt(GUIDE_PATH);
    });

    it('answers HEAD with the representation headers and no body', async () => {
      const path = PAGE.head;

      await checks.servesMarkdown(headRequest(path), { path });
    });

    it('serves the .md twin of an approved path', async () => {
      const path = PAGE.twin;

      await checks.servesMarkdown(htmlRequest(markdownTwinOf(path)), { path });
    });

    it('serves a path approved by its hash, by Accept and by its .md twin', async () => {
      await checks.servesMarkdownAt(HASH_APPROVED_PATH);

      await checks.servesMarkdown(
        htmlRequest(markdownTwinOf(HASH_APPROVED_PATH)),
        { path: HASH_APPROVED_PATH },
      );
    });
  });

  describe('HTML of an approved path', () => {
    it('adds only the Link alternate and leaves the rest as the origin sent it', async () => {
      const path = PAGE.html;

      const [exchange] = await checks.passesThrough(
        [htmlRequest(path)],
        ADDED_LINK,
      );

      expect(exchange?.response.headers.get(HEADER.link)).toBe(
        alternateLink(path),
      );
    });

    it("appends the Link alternate after the origin's own Link header", async () => {
      const [exchange] = await checks.passesThrough(
        [htmlRequest(ORIGIN_PATH.linked)],
        ADDED_LINK,
      );

      expect(exchange?.response.headers.get(HEADER.link)).toBe(
        `${ORIGIN_LINK}, ${alternateLink(ORIGIN_PATH.linked)}`,
      );
    });
  });

  describe('installation probe', () => {
    it('forwards /_axgrade/probe/<nonce> to the gateway with the installation credential and answers no-store', async () => {
      const response = await adapter.send(
        htmlRequest(`${SITE_PROBE_PREFIX}${PROBE_NONCE}`),
      );

      const [probe] = gatewayServer.callsTo(
        `${GATEWAY_PATH.probe}${PROBE_NONCE}`,
      );

      expect(response.status).toBe(200);

      expect(response.headers.get(HEADER.cacheControl)).toBe(
        PROBE_CACHE_CONTROL,
      );

      expect(probe?.headers.authorization).toBe(authorizationFor(CREDENTIAL));

      expect(probe?.url.searchParams.get(GATEWAY_QUERY.host)).toBe(
        new URL(siteUrl).host,
      );
    });
  });

  describe('gateway calls', () => {
    it('carry the installation credential and X-AxGrade-Edge on every call', async () => {
      await adapter.send(markdownRequest(PAGE.calls));

      checks.gatewayCallsAreClean();
    });
  });
}
