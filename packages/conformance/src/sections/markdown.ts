import { beforeEach, describe, expect, it } from 'vitest';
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
  EMPTY_TEXT,
  KEY,
  GUIDE_PATH,
  HASH_APPROVED_PATH,
  INSTALLATION,
  ORIGIN_LINK,
  ORIGIN_PATH,
  PAGE,
  PROBE_NONCE,
} from '../defaults.js';
import { ConformanceProfile } from '../enums/conformance-profile.enum.js';
import { manifestFor } from '../fixture-text.js';
import { manifestEtag } from '../gateway-answers.js';
import { waitForManifestExpiry } from '../manifest-expiry.js';
import {
  headRequest,
  htmlRequest,
  markdownRequest,
} from '../visitor-requests.js';
import { type ConformanceSuite } from './suite.js';

export function describeMarkdown(suite: ConformanceSuite): void {
  const { gatewayServer, adapter, checks, siteUrl } = suite;

  describe('markdown representation of an approved path', () => {
    beforeEach(() => adapter.prepareManifest());

    it('serves the representation to GET with Accept: text/markdown', async () => {
      await checks.servesMarkdownAt(GUIDE_PATH);
    });

    it('answers HEAD with the representation headers and no body', async () => {
      const path = PAGE.head;

      await checks.servesMarkdown(headRequest(path), { path });
    });

    it('answers 304 with no body when If-None-Match carries the ETag', async () => {
      const first = await adapter.send(markdownRequest(PAGE.head));
      const etag = first.headers.get(HEADER.etag) ?? '';

      expect(etag).toMatch(/^"/);

      const request = markdownRequest(PAGE.head);

      const second = await adapter.send({
        ...request,
        headers: { ...request.headers, [HEADER.ifNoneMatch]: etag },
      });

      expect(second.status).toBe(304);
      expect(await second.text()).toBe(EMPTY_TEXT);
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
    beforeEach(() => adapter.prepareManifest());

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

    describeOriginLink(suite);
  });

  describe('installation probe', () => {
    it('forwards /_axgrade/probe/<nonce> to the gateway with the edge key and answers no-store', async () => {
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

      expect(probe?.headers.authorization).toBe(authorizationFor(KEY));

      expect(probe?.url.searchParams.get(GATEWAY_QUERY.host)).toBe(
        new URL(siteUrl).host,
      );
    });
  });

  describe('manifest revalidation', () => {
    it('sends If-None-Match with the last ETag once the manifest expires and keeps it on 304', async () => {
      await adapter.prepareManifest();
      await checks.servesMarkdownAt(GUIDE_PATH);
      await waitForManifestExpiry();
      await adapter.prepareManifest();

      await checks.servesMarkdownAt(PAGE.revalidated);

      const [first, second] = gatewayServer.callsTo(GATEWAY_PATH.manifest);

      expect(first?.headers[HEADER.ifNoneMatch]).toBeUndefined();

      expect(second?.headers[HEADER.ifNoneMatch]).toBe(
        manifestEtag(manifestFor(INSTALLATION.own, gatewayServer.url())),
      );
    });
  });

  describe('gateway calls', () => {
    it('carry the edge key and X-AxGrade-Edge on every keyed call, and no key on the public routes', async () => {
      await adapter.prepareManifest();
      await adapter.send(markdownRequest(PAGE.calls));

      checks.gatewayCallsAreClean();
    });
  });
}

function describeOriginLink({ checks, profile }: ConformanceSuite): void {
  const linked = (): Promise<string | null> =>
    checks
      .passesThrough([htmlRequest(ORIGIN_PATH.linked)], ADDED_LINK)
      .then(
        ([exchange]) => exchange?.response.headers.get(HEADER.link) ?? null,
      );

  if (profile === ConformanceProfile.Middleware) {
    // Constraint: documented middleware behaviour; the origin's configured Link is replaced, not kept.
    it("replaces the origin's own Link header with the Link alternate (middleware profile)", async () => {
      expect(await linked()).toBe(alternateLink(ORIGIN_PATH.linked));
    });

    return;
  }

  if (profile === ConformanceProfile.MiddlewareOriginLink) {
    // Constraint: the origin's own Link wins over the middleware's; a page without one still gets the
    // alternate ('adds only the Link alternate' above).
    it("keeps the origin's own Link header and leaves the Link alternate out (middleware origin-link profile)", async () => {
      expect(await linked()).toBe(ORIGIN_LINK);
    });

    return;
  }

  it("appends the Link alternate after the origin's own Link header", async () => {
    expect(await linked()).toBe(
      `${ORIGIN_LINK}, ${alternateLink(ORIGIN_PATH.linked)}`,
    );
  });
}
