import { describe, expect, it } from 'vitest';
import { ConformanceProfile } from '../enums/conformance-profile.enum.js';
import { HeadDocument, HeadTag } from '../enums/head-document.enum.js';
import { originDocument, twinTagOf } from '../fixture-text.js';
import { htmlRequest } from '../visitor-requests.js';
import { type ConformanceSuite } from './suite.js';

export function describeHeadLinks({
  adapter,
  profile,
}: ConformanceSuite): void {
  const htmlOf = async (path: string): Promise<string> => {
    await adapter.prepareManifest();

    const response = await adapter.send(htmlRequest(path));

    return response.text();
  };

  describe('<head> links of an html page', () => {
    if (profile !== ConformanceProfile.HtmlRewriter) {
      it('leaves the html of a listed page byte for byte; the Link header announces it', async () => {
        expect(await htmlOf(HeadDocument.Listed)).toBe(
          originDocument(HeadDocument.Listed),
        );
      });

      return;
    }

    it('adds the markdown twin, llms.txt and the MCP server card at the end of the <head> of a listed page', async () => {
      expect(await htmlOf(HeadDocument.Listed)).toBe(
        originDocument(
          HeadDocument.Listed,
          twinTagOf(HeadDocument.Listed) + HeadTag.SiteLinks,
        ),
      );
    });

    it('adds nothing to a page approved only by its prefix', async () => {
      expect(await htmlOf(HeadDocument.Unlisted)).toBe(
        originDocument(HeadDocument.Unlisted),
      );
    });

    it('never adds a link the page already has', async () => {
      expect(await htmlOf(HeadDocument.Tagged)).toBe(
        originDocument(
          HeadDocument.Tagged,
          HeadTag.OriginTags + HeadTag.McpServerCard,
        ),
      );
    });

    it('leaves a page the origin marks no-transform byte for byte', async () => {
      expect(await htmlOf(HeadDocument.NoTransform)).toBe(
        originDocument(HeadDocument.NoTransform),
      );
    });
  });
}
