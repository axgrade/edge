import { beforeEach, describe, expect, it } from 'vitest';
import { HEADER, MARKDOWN_CACHE_CONTROL } from '../contract.js';
import { ORIGIN_PATH, WARM_UP_PATH } from '../defaults.js';
import { ConformanceProfile } from '../enums/conformance-profile.enum.js';
import { HomeFile } from '../enums/home-file.enum.js';
import { HomeLink, UnservedHomeRelation } from '../enums/home-link.enum.js';
import { discoveryFileBody } from '../fixture-text.js';
import { htmlRequest, markdownRequest } from '../visitor-requests.js';
import { type ConformanceSuite } from './suite.js';

export interface HomeAnswer {
  status: number;
  contentType: string | null;
  body: string;
}

export function describeHome(suite: ConformanceSuite): void {
  const { adapter, checks } = suite;

  describe('the home page', () => {
    beforeEach(async () => {
      await adapter.prepareManifest();
      await checks.servesMarkdownAt(WARM_UP_PATH);
    });

    it('answers an agent asking for markdown with the /index.md file, private and varying on Accept', async () => {
      const response = await adapter.send(
        markdownRequest(ORIGIN_PATH.redirectTarget),
      );

      expect({
        status: response.status,
        contentType: response.headers.get(HEADER.contentType),
        body: await response.text(),
      }).toEqual({
        status: 200,
        contentType: HomeFile.ContentType,
        body: discoveryFileBody(HomeFile.FileName),
      } satisfies HomeAnswer);

      expect(response.headers.get(HEADER.vary)).toContain(HomeLink.VaryAccept);

      expect(response.headers.get(HEADER.cacheControl)).toBe(
        MARKDOWN_CACHE_CONTROL,
      );
    });

    it('keeps the html home for a browser, with Link headers only for the files the manifest serves', async () => {
      const response = await adapter.send(
        htmlRequest(ORIGIN_PATH.redirectTarget),
      );

      const link = response.headers.get(HEADER.link) ?? '';

      expect(response.headers.get(HEADER.contentType)).not.toContain(
        HomeFile.ContentType,
      );

      expect(link).toContain(HomeLink.Alternate);
      expect(link).toContain(HomeLink.Sitemap);

      for (const unserved of Object.values(UnservedHomeRelation)) {
        expect(link).not.toContain(unserved);
      }
    });

    describeHtmlHomeVary(suite);
  });
}

function describeHtmlHomeVary({ adapter, profile }: ConformanceSuite): void {
  // Constraint: Next.js sets the Vary of every App Router page itself after the middleware's headers, so a
  // middleware cannot add Accept; the worst case is a shared cache handing an agent the html, never a human markdown.
  if (profile === ConformanceProfile.Middleware) {
    return;
  }

  it('adds Accept to the Vary of the html home', async () => {
    const response = await adapter.send(
      htmlRequest(ORIGIN_PATH.redirectTarget),
    );

    expect(response.headers.get(HEADER.vary)).toContain(HomeLink.VaryAccept);
  });
}
