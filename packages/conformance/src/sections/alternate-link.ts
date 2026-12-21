import { beforeEach, describe, expect, it } from 'vitest';
import { ADDED_LINK } from '../contract-checks.js';
import { alternateLink, HEADER } from '../contract.js';
import { ORIGIN_LINK, ORIGIN_PATH, PAGE } from '../defaults.js';
import { ConformanceProfile } from '../enums/conformance-profile.enum.js';
import { htmlRequest } from '../visitor-requests.js';
import { type ConformanceSuite } from './suite.js';

export function describeAlternateLink(suite: ConformanceSuite): void {
  const { adapter, checks } = suite;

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

    it('announces no Link alternate for a page approved only by its prefix, which still serves markdown', async () => {
      const [exchange] = await checks.passesThrough(
        [htmlRequest(PAGE.unlisted)],
        ADDED_LINK,
      );

      expect(exchange?.response.headers.get(HEADER.link)).toBeNull();

      await checks.servesMarkdownAt(PAGE.unlisted);
    });

    describeOriginLink(suite);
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
